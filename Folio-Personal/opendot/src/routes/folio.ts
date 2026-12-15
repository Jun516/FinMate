import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import type { Variables } from '../web-context.js';
import { authMiddleware } from '../middleware/auth.js';
import { connectionFromHono, isLoopbackAddress, isDemoOpenEnabled } from '../demo-open.js';
import { activeOwner, authorized, choices, target, workspace } from '../folio/access.js';
import {
  getLink, byToken, redeem, newCode, inbox, unlink, exchange, snapshot,
  requestAction, configureRoute, setMcp, suspend, cancelCode,
} from '../folio/store.js';
import { exchangeSchema, requestSchema, querySchema, queryProjection } from '../folio/protocol.js';

type Env = { Variables:Variables };
const app = new Hono<Env>();
const payload = async (c: Context<Env>):Promise<unknown> => c.req.json().catch(() => null);
app.use('*',async (c,next) => {
  c.header('Cache-Control','private, no-store');
  c.header('X-Content-Type-Options','nosniff');
  if (isDemoOpenEnabled()) return c.json({ error:'演示模式下无法访问个人投研' },403);
  if (c.req.method === 'POST' && !/^application\/json(?:\s*;|$)/i.test(c.req.header('content-type') ?? '')) {
    return c.json({error:'仅接受 JSON 请求'},415);
  }
  await next();
});
app.use('*',bodyLimit({ maxSize: 3 * 1024 * 1024 }));

// The machine endpoints neither accept browser sessions nor follow a proxy.
const local = (c:Context<Env>) => {
  const conn = connectionFromHono(c);
  return isLoopbackAddress(conn.remoteAddress) && !conn.forwardedFor && !conn.realIp &&
    !c.req.header('forwarded') && !c.req.header('x-forwarded-host') &&
    !c.req.header('origin') && !c.req.header('sec-fetch-site') && !c.req.header('cookie') &&
    /^127\.0\.0\.1(:\d{1,5})?$/.test(c.req.header('host') ?? '');
};
function authenticate(c:Context<Env>,scope:'desktop'|'mcp'='desktop') {
  if (!local(c)) return;
  const token = /^Bearer ([a-f0-9]{64})$/.exec(c.req.header('authorization') ?? '')?.[1];
  const link = token ? byToken(token,scope) : undefined;
  if (link && authorized(link)) return link;
}
app.post('/pair', async c => {
  if (!local(c)) return c.json({error:'需要本机配对'},403);
  const code = z.strictObject({code:z.string().regex(/^[A-F0-9]{16}$/)}).safeParse(await payload(c));
  const result = code.success && redeem(code.data.code,authorized);
  if (!result) return c.json({error:'配对码已使用、失效或工作区不可用'},401);
  const { owner,workspace:jid } = result.pair;
  return c.json({ token:result.token, name:workspace(owner,jid)!.name });
});
app.post('/exchange', async c => {
  const raw = await payload(c);
  const link = authenticate(c);
  if (!link) return c.json({error:'配对已失效'},401);
  const packet = exchangeSchema.safeParse(raw);
  if (!packet.success) return c.json({error:'快照格式有误'},400);
  return c.json(exchange(link,packet.data));
});
app.post('/disconnect',c => {
  const link = authenticate(c);
  if (!link) return c.json({error:'未配对'},401);
  unlink(link.owner);
  return c.json({ok:true});
});
app.post('/pause',c => {
  const link = authenticate(c);
  if (!link) return c.json({error:'未配对'},401);
  suspend(link.owner);
  return c.json({ok:true});
});
app.post('/mcp', async c => {
  const query = querySchema.safeParse(await payload(c));
  const link = authenticate(c,'mcp');
  if (!link) return c.json({error:'授权已失效'},401);
  const view = snapshot(link);
  if (!query.success || !view?.analysis) return c.json({error:'未授权的查询或缺少数据'},403);
  return c.json({ asOf:link.synced_at, source:'FinMate', data:queryProjection(view,query.data) });
});

app.use('*',authMiddleware,async (c,next) => {
  if (!activeOwner(c.get('user').id)) return c.json({error:'个人工作区不可用'},403);
  const origin = c.req.header('origin');
  if (origin) {
    try {
      if (new URL(origin).host !== c.req.header('host')) return c.json({error:'需要同源访问'},403);
    } catch { return c.json({error:'访问来源无效'},403); }
  }
  if (c.req.header('sec-fetch-site') === 'cross-site') return c.json({error:'需要同源访问'},403);
  await next();
});
app.get('/', c => {
  const id = c.get('user').id;
  const link = getLink(id);
  const options = choices(id);
  if (!link || !authorized(link)) return c.json({ ...options, paired:false, bindingLost:!!link });
  const view = snapshot(link);
  const route = link.route ? target(id,link.route) : undefined;
  return c.json({
    ...options, paired:true, workspace:link.workspace, pairedAt:link.paired_at, syncedAt:link.synced_at,
    route:route && route.binding === link.route_binding ? link.route : null,
    routeLost:!!link.route && route?.binding !== link.route_binding,
    mcp:!!link.mcp_hash, canQuery:!!view?.analysis,
    reviews:view?.reviews ?? [], weekly:view?.weekly ?? [], symbols:view?.symbols ?? [], ...inbox(id),
  });
});
app.post('/code',async c => {
  const input = z.strictObject({workspace:z.string().max(500)}).safeParse(await payload(c));
  const id = c.get('user').id;
  const space = input.success && workspace(id,input.data.workspace);
  if (!space || getLink(id)) return c.json({error:'请先撤销旧配对，并选择本人工作区'},409);
  return c.json(newCode(id,space.jid,space.binding));
});
app.post('/cancel-code',c => { cancelCode(c.get('user').id); return c.json({ok:true}); });
app.post('/revoke',c => { unlink(c.get('user').id); return c.json({ok:true}); });
app.post('/action',async c => {
  const input = requestSchema.safeParse(await payload(c));
  const link = getLink(c.get('user').id);
  if (!link || !authorized(link)) return c.json({error:'配对已失效'},403);
  if (!input.success || !requestAction(link,input.data)) {
    return c.json({error:'该项有待同步操作，或版本已更新。请刷新后重试。'},409);
  }
  return c.json({ok:true});
});
app.post('/route',async c => {
  const data = z.strictObject({jid:z.string().min(1).max(600).nullable()}).safeParse(await payload(c));
  const owner = c.get('user').id;
  const link = getLink(owner);
  if (!data.success || !link || !authorized(link)) return c.json({error:'无法更改提醒渠道'},403);
  const { jid } = data.data;
  const dest = jid ? target(owner,jid) : undefined;
  if (jid && !dest) return c.json({error:'只能选择本账号已确认的私聊渠道'},403);
  configureRoute(owner,jid,dest?.binding ?? null);
  return c.json({ok:true});
});
app.post('/query',async c => {
  const input = querySchema.safeParse(await payload(c));
  const link = getLink(c.get('user').id);
  if (!input.success || !link || !authorized(link)) return c.json({error:'查询不可用'},403);
  const view = snapshot(link);
  if (!view?.analysis) return c.json({error:'请先在桌面端允许结构化查询'},403);
  return c.json({ asOf:link.synced_at, data:queryProjection(view,input.data) });
});
app.post('/access',async c => {
  const data = z.strictObject({enabled:z.boolean()}).safeParse(await payload(c));
  const link = getLink(c.get('user').id);
  if (!data.success || !link || !authorized(link) || (data.data.enabled && !snapshot(link)?.analysis)) {
    return c.json({error:'当前无法授权只读服务'},403);
  }
  return c.json({ token:setMcp(link.owner,data.data.enabled) });
});
export default app;
