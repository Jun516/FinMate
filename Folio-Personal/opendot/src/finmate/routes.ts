import { Hono } from 'hono';
import { randomUUID } from 'node:crypto';
import { callbackPage } from './mcp-oauth.js';
import { mcpAction } from './financial-mcp.js';
import { reportFacts } from './report-facts.js';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import type { Variables } from '../web-context.js';
import { authMiddleware } from '../middleware/auth.js';
import {
  connectionFromHono,
  isLoopbackAddress,
  isDemoOpenEnabled,
} from '../demo-open.js';
import { getEarliestActiveAdmin } from '../db.js';
import { getPersonalGoal } from '../personal-agent/goal-store.js';
import { kernel, online, personal, registerEngine } from './kernel.js';
import {
  put,
  get,
  list,
  remove,
  threadList,
  settings,
  channelLog,
  history,
  enabledOwner,
  type Row,
} from './store.js';
import { bars, market, quote, symbolOf, portfolio, library } from './finance.js';
import {
  allowed,
  channelState,
  configure,
  share,
  pumpFinMate,
} from './channels.js';
import { savePlan, syncGoal, ask } from './agent.js';
import { buildBrief } from './briefs.js';
import { eventCalendar } from './calendar.js';
import { debateRound } from './model-debate.js';
import {
  reviewTheses,
  refreshTheses,
  recordDebate,
  syncThesisPlans,
} from './theses.js';
import { resolveTaskTimezone } from '../personal-agent/routines/task-timezone.js';
import {
  accountView,
  preview,
  submit,
  cancel,
  reset,
  replayMarket,
  startReplay,
  advance,
  replayAlert,
} from './paper.js';

const api = new Hono<{ Variables: Variables }>();
api.use('*', bodyLimit({ maxSize: 512000 }));
api.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  const h = (name: string) => c.req.header(name);
  const client = connectionFromHono(c);
  if (
    isDemoOpenEnabled() ||
    !isLoopbackAddress(client.remoteAddress) ||
    client.forwardedFor ||
    client.realIp ||
    h('forwarded') ||
    h('x-forwarded-host') ||
    !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(h('host') || '')
  )
    return c.json({ error: '仅支持本机访问' }, 403);
  if (
    c.req.method !== 'GET' &&
    !/^application\/json(?:;|$)/i.test(h('content-type') || '')
  )
    return c.json({ error: '请使用 JSON' }, 415);
  await next();
});
api.get('/oauth/callback', (c) => {
  const nonce = randomUUID();
  c.header('Referrer-Policy', 'no-referrer');
  c.header(
    'Content-Security-Policy',
    `default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'`,
  );
  return c.html(callbackPage(nonce));
});
api.post('/engine', async (c) => {
  if (
    c.req.header('cookie') ||
    c.req.header('origin') ||
    c.req.header('sec-fetch-site')
  )
    return c.text('', 403);
  return registerEngine(c);
});
const idField = z.string().min(1).max(500);
const symbolField = z.string().min(1).max(40);
const modeField = z.enum(['paper', 'replay']);
const zoneField = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .refine((zone) => {
    try {
      resolveTaskTimezone(zone, 'UTC');
      return true;
    } catch {
      return false;
    }
  });
const config = z.object({
  limit: z.number().min(0).max(100),
  dailyHour: z.number().int().min(0).max(23),
  dailyMinute: z.number().int().min(0).max(59),
  timezone: zoneField.optional(),
  closeEnabled: z.boolean().optional(),
  closeHour: z.number().int().min(0).max(23).optional(),
  closeMinute: z.number().int().min(0).max(59).optional(),
  lossThreshold: z.number().int().min(1).max(20).optional(),
});
const prefs = z.object({
  horizon: z.string().max(100),
  focus: z.string().max(500),
  constraints: z.string().max(800),
  quietFrom: z.number().int(),
  quietTo: z.number().int(),
  dailyLimit: z.number().int(),
  researchLimit: z.number().int().min(0).max(10),
  weeklyDay: z.number().int().min(0).max(6),
  modelTeam: z.boolean(),
  weeklyEnabled: z.boolean(),
  weeklyHour: z.number().int(),
  desktop: z.boolean(),
});
async function state(owner: string) {
  const snap = await personal(owner),
    records = history(owner);
  const goals: Row = {};
  const terms: Row = {};
  for (const m of snap.rules) {
    const saved = get(
      owner,
      'thesis',
      'plan:' + m.id + ':' + m.versions.at(-1).number,
    );
    if (saved)
      terms[m.id] = {
        direction: saved.direction,
        target: saved.target,
        stop: saved.stop,
      };
    const ref = get(owner, 'goal', m.id);
    if (ref) {
      const goal = getPersonalGoal(owner, ref.id);
      if (goal)
        goals[m.id] = {
          id: goal.id,
          status: goal.status,
          next: goal.next_action,
        };
    }
  }
  return {
    bound: true,
    snap,
    goals,
    terms,
    settings: settings(owner),
    paper: accountView(owner),
    replay: accountView(owner, 'replay'),
    pending: snap.reviews.filter((r: Row) => r.state === 'open').length,
    failed: records.filter((r) => r.status === 'unknown').length,
    threads: threadList(owner),
    channels: channelState(owner),
    chat: list(owner, 'chat', 100).reverse(),
    records,
  };
}
const cashField = z.number().min(0).max(1e12);
async function parseHoldings(owner: string, a: Row) {
  const draft = await kernel(owner, 'importParse', {
    text: z.string().trim().min(1).max(12000).parse(a.text),
    source: z.enum(['csv', 'paste']).parse(a.source),
  });
  const rows: Row[] = draft.rows;
  if (!rows.length || rows.length > 20) throw Error('请输入 1 至 20 行持仓');
  for (const h of rows) {
    if (!h.symbol?.endsWith('.US') || (h.currency && h.currency !== 'USD'))
      h.issues.push('仅支持美元美股，请使用 .US 后缀');
    if (!(h.quantity > 0 && Number.isFinite(h.quantity)))
      h.issues.push('数量应大于零');
  }
  return draft;
}
const busy = new Set<string>();
async function request(owner: string, op: string, a: Row, origin: string) {
  switch (op) {
    case 'mcpList':
    case 'mcpAdd':
    case 'mcpToggle':
    case 'mcpRemove':
    case 'mcpRefresh':
    case 'mcpAuthorize':
    case 'mcpFinish':
    case 'mcpCall':
      return mcpAction(owner, op, a, origin);
    case 'reportFacts': {
      const input = z
        .strictObject({ symbol: symbolField, serverId: z.uuid().optional() })
        .parse(a);
      return reportFacts(owner, symbolOf(input.symbol), input.serverId);
    }
    case 'state':
      return state(owner);
    case 'thread': {
      const thread = get(owner, 'thread', idField.parse(a.id));
      if (!thread) throw Error('未找到该对话');
      return thread;
    }
    case 'intraday':
      return bars(owner, symbolOf(a.symbol), '5m');
    case 'benchmark': {
      const symbol = z.enum(['VOO.US', 'QQQ.US']).parse(a.symbol);
      const series = await bars(owner, symbol);
      const cutoff = a.replay === true ? accountView(owner, 'replay').asOf : Date.now();
      return series.filter(({ t }) => t <= cutoff).map(({ t, c }) => ({ t, c }));
    }
    case 'market': {
      const s = symbolOf(a.symbol);
      return modeField.parse(a.mode) === 'replay'
        ? replayMarket(owner, s)
        : market(owner, { symbol: s });
    }
    case 'quotes': {
      const ss = z.array(symbolField).max(21).parse(a.symbols).map(symbolOf);
      const quotes: Row = {};
      for (let i = 0; i < ss.length; i += 4)
        await Promise.allSettled(
          ss.slice(i, i + 4).map(async (s) => {
            quotes[s] =
              a.mode === 'replay'
                ? replayMarket(owner, s).quote
                : await quote(owner, s);
          }),
        );
      return quotes;
    }
    case 'library':
      return library(owner, symbolOf(a.symbol));
    case 'portfolio':
      return portfolio(owner);
    case 'accounts': {
      const items: Row[] = await kernel(owner, 'manual');
      return items.map((v) => ({
        name: v.name,
        id: v.id,
        count: v.holdings.length,
        cash: get(owner, 'cash', v.id)?.amount,
      }));
    }
    case 'importPreview':
      return parseHoldings(owner, a);
    case 'import':
    case 'selectAccount': {
      let id = '';
      const amount = cashField.parse(a.cash);
      if (op === 'import') {
        const name = z.string().trim().min(1).max(60).parse(a.name);
        const draft = await parseHoldings(owner, a);
        if (draft.rows.some((h: Row) => h.issues.length))
          throw Error('请修正无效持仓后再导入');
        id = (await kernel(owner, 'importConfirm', { draft, name })).id;
      } else if (a.id) {
        id = idField.parse(a.id);
        if (!(await kernel(owner, 'manual')).some((p: Row) => p.id === id))
          throw Error('组合已变更');
      }
      if (id) put(owner, 'cash', { amount }, id);
      put(owner, 'settings', { ...settings(owner), analysisId: id });
      return true;
    }
    case 'research':
      return kernel(owner, 'research', { symbol: symbolOf(a.symbol) });
    case 'brief': {
      const mode = z
        .enum(['morning', 'close'])
        .default('morning')
        .parse(a.mode);
      const { text, quotes } = await buildBrief(
        owner,
        mode,
        zoneField.optional().parse(a.timezone),
      );
      return { text, quotes };
    }
    case 'eventCalendar': {
      const timezone = settings(owner).timezone;
      return {
        ...(await eventCalendar(owner, timezone, a.demo === true)),
        timezone,
      };
    }
    case 'modelDebate':
      return debateRound(owner, a);
    case 'thesisReview':
      return reviewTheses(owner);
    case 'thesisRefresh':
      return refreshTheses(owner, a);
    case 'recordDebate':
      return recordDebate(owner, a);
    case 'ask':
      return ask(
        owner,
        z.string().trim().min(1).max(1800).parse(a.text),
        idField.optional().parse(a.thread),
        a.model === true,
      );
    case 'answer': {
      const sessionId = idField.parse(a.sessionId),
        runId = idField.parse(a.runId);
      const thread = get(owner, 'thread', idField.parse(a.thread));
      const match =
        thread &&
        thread.sessionId === sessionId &&
        thread.turns.some((v: Row) => v.model?.runId === runId);
      if (!match) throw Error('当前会话中没有该研究任务');
      const runs = await kernel(owner, 'modelRuns', { sessionId }),
        r = runs.find((v: Row) => v.id === runId);
      return {
        content: r?.answer || '',
        done: !!(r?.completedAt || r?.stopReason || r?.error || !r),
      };
    }
    case 'pin': {
      const id = idField.parse(a.id),
        t = get(owner, 'thread', id);
      if (!t) throw Error('未找到会话');
      put(owner, 'thread', { ...t, pinned: !t.pinned }, id);
      return true;
    }
    case 'watch': {
      const s = symbolOf(a.symbol),
        cfg = settings(owner);
      const watch = cfg.watch.includes(s)
        ? cfg.watch.filter((v: string) => v !== s)
        : [s, ...cfg.watch];
      if (watch.length > 20) throw Error('可同时跟踪 20 个自选代码');
      put(owner, 'settings', { ...cfg, watch });
      return true;
    }
    case 'preferences': {
      const custom = config.parse({ ...settings(owner), ...a }),
        s = await personal(owner);
      if (
        custom.closeEnabled &&
        custom.closeHour === custom.dailyHour &&
        custom.closeMinute === custom.dailyMinute
      )
        throw Error('晨报与盘后复盘请设置不同的时间');
      await personal(owner, 'preferences', {
        value: { ...s.preferences, ...prefs.parse(a) },
      });
      put(owner, 'settings', { ...settings(owner), ...custom });
      return true;
    }
    case 'rule':
      return savePlan(owner, a);
    case 'action': {
      const type = z
        .enum([
          'status',
          'check',
          'checkAll',
          'manual',
          'digest',
          'decide',
          'read',
          'feedback',
          'defer',
          'remember',
          'forget',
          'research',
          'cancelResearch',
          'resumeResearch',
          'resolveEvidence',
        ])
        .parse(a.type);
      const result = await personal(owner, type, a);
      syncThesisPlans(owner, result.rules);
      const m = result.rules.find((r: Row) => r.id === a.id);
      if (m && get(owner, 'goalRequest', m.id)) syncGoal(owner, m);
      return true;
    }
    case 'preview':
      return preview(owner, a);
    case 'submit':
      return submit(owner, idField.parse(a.id));
    case 'cancel':
      return cancel(owner, idField.parse(a.id), modeField.parse(a.mode));
    case 'reset':
      reset(owner, modeField.parse(a.mode));
      return true;
    case 'startReplay':
      return startReplay(
        owner,
        z.array(symbolField).min(1).max(5).parse(a.symbols),
      );
    case 'advance':
      return advance(owner, z.number().int().parse(a.version));
    case 'replayAlert':
      return replayAlert(owner, a);
    case 'route':
      return configure(owner, a);
    case 'share': {
      const t = get(owner, 'thread', idField.parse(a.id));
      if (!t?.turns.some((r: Row) => r.id === a.turnId))
        throw Error('未找到分析');
      share(
        owner,
        idField.parse(a.jid),
        z.string().trim().min(1).max(1800).parse(a.summary),
      );
      void pumpFinMate().catch(() => undefined);
      return true;
    }
    case 'channelAsk': {
      const jid = idField.parse(a.jid);
      if (!channelState(owner).some((c) => c.jid === jid && c.route?.reply))
        throw Error('请先开启私聊问答');
      const text = z.string().trim().min(1).max(1400).parse(a.text);
      const t = await ask(
        owner,
        text,
        get(owner, 'context', jid)?.id,
        false,
        '本机',
      );
      put(owner, 'context', { id: t.id }, jid);
      channelLog(owner, jid, text, false, '本机提问');
      const last = t.turns.at(-1);
      channelLog(
        owner,
        jid,
        last.title + '\n' + last.summary,
        true,
        '本机回复',
        t.id,
      );
      return true;
    }
    case 'connections':
      return kernel(owner, 'connections');
    case 'connect':
    case 'disconnect':
      return kernel(owner, op, {
        providerId: z
          .enum(['yahoo', 'longbridge', 'massive'])
          .parse(a.providerId),
      });
    case 'dataKey':
      return kernel(owner, 'configure', {
        providerId: 'massive',
        config: {
          enabled: true,
          apiKey: z.string().trim().min(1).max(1024).parse(a.key),
        },
      });
    case 'models':
      return kernel(owner, 'models');
    case 'credential': {
      const provider = z
        .string()
        .regex(/^[a-zA-Z0-9._-]{1,80}$/)
        .parse(a.provider);
      if (
        !(await kernel(owner, 'providers')).some(
          (x: Row) => x.id === provider || x.provider === provider,
        )
      )
        throw Error('模型提供方不可用');
      return kernel(owner, 'credential', {
        provider,
        apiKey: z.string().trim().min(1).max(4000).parse(a.key),
      });
    }
    case 'providers':
      return kernel(owner, 'providers');
    case 'selectModel':
      return kernel(owner, 'selectModel', {
        provider: idField.parse(a.provider),
        modelId: idField.parse(a.modelId),
      });
    default:
      throw Error('未知操作');
  }
}
const writes = new Set([
  'mcpAdd',
  'mcpToggle',
  'mcpRemove',
  'mcpAuthorize',
  'mcpFinish',
  'mcpRefresh',
  'import',
  'selectAccount',
  'rule',
  'recordDebate',
  'thesisRefresh',
  'action',
  'preview',
  'submit',
  'advance',
  'replayAlert',
  'reset',
  'watch',
  'preferences',
  'route',
  'startReplay',
  'research',
  'share',
  'connect',
  'disconnect',
  'dataKey',
  'credential',
  'selectModel',
]);
api.post('/call', authMiddleware, async (c) => {
  if (
    c.req.header('origin') !== 'http://' + c.req.header('host') ||
    c.req.header('sec-fetch-site') === 'cross-site'
  )
    return c.json({ error: '仅支持同源请求' }, 403);
  if (!online())
    return c.json({ error: '正在等待 Folio 投研引擎就绪，请稍后刷新。' }, 503);
  const owner = c.get('user').id;
  if (!allowed(owner))
    return c.json({ error: '请使用本机初始管理员账号登录' }, 403);
  const payload = await c.req.json().catch(() => null);
  const input = z
    .object({ op: z.string().max(32), args: z.record(z.string(), z.unknown()) })
    .safeParse(payload);
  if (!input.success) return c.json({ error: '无效的操作' }, 400);
  const { op, args } = input.data;
  if (writes.has(op) && busy.has(owner))
    return c.json({ error: '正在处理上一项更改' }, 409);
  if (writes.has(op)) busy.add(owner);
  try {
    const status = await kernel(owner, 'status');
    if (!status.bound && op === 'state')
      return c.json({ data: { bound: false } });
    if (!status.bound && op !== 'grant')
      return c.json({ error: '请先确认本机身份' }, 403);
    if (op === 'grant')
      await kernel(owner, 'grant', {
        name: getEarliestActiveAdmin()?.username,
      });
    if (enabledOwner() !== owner) {
      const old = enabledOwner();
      if (old) remove(old, 'owner', 'main');
      put(owner, 'owner', { at: Date.now() });
    }
    const data =
      op === 'grant'
        ? true
        : await request(owner, op, args, c.req.header('origin')!);
    return c.json({ data: data ?? true });
  } catch (e) {
    const error =
      e instanceof z.ZodError
        ? '请输入有效参数'
        : e instanceof Error && /^[\u4e00-\u9fff]/.test(e.message)
          ? e.message.slice(0, 200)
          : '服务暂时不可用，请核对设置';
    return c.json({ error }, 400);
  } finally {
    if (writes.has(op)) busy.delete(owner);
  }
});
export default api;
