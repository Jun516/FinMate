import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Context } from 'hono';
const key = process.env.FINMATE_SESSION || '';
delete process.env.FINMATE_SESSION;
const sign = (s: string) => createHmac('sha256', key).update(s).digest('hex');
const equal = (s: string, b: string) =>
  /^[a-f0-9]{64}$/.test(s) && timingSafeEqual(Buffer.from(s), Buffer.from(b));
let port = 0;
export const unifiedLaunch = /^[a-f0-9]{64}$/.test(key);
export const online = () => !!port;
export async function registerEngine(c: Context) {
  const data = await c.req.text();
  if (
    key.length !== 64 ||
    !equal(c.req.header('x-finmate') || '', sign('engine:' + data))
  )
    return c.text('', 403);
  const req = JSON.parse(data);
  if (
    !Number.isInteger(req.port) ||
    req.port < 1 ||
    req.port > 65535 ||
    Math.abs(Date.now() - req.ts) > 30000
  )
    return c.text('', 403);
  port = req.port;
  return c.text(sign('ready:' + data));
}
export async function kernel<T = any>(
  owner: string,
  op: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  if (!port) throw Error('正在等待 Folio 投研引擎，请稍后刷新');
  const id = randomUUID(),
    body = JSON.stringify({ id, owner, op, args, ts: Date.now() });
  const r = await fetch('http://127.0.0.1:' + port + '/', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-finmate': sign('call:' + body),
    },
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(
      op === 'grant' || op === 'debateRole' ? 120000 : 65000,
    ),
  }).catch(() => {
    throw Error('投研服务未响应，写入前请先刷新确认结果');
  });
  const text = await r.text();
  if (!r.ok || !equal(r.headers.get('x-finmate') || '', sign(id + ':' + text)))
    throw Error('投研服务响应无效');
  const payload = JSON.parse(text);
  if (payload.error) throw Error(payload.error);
  return payload.data;
}
export const personal = (
  id: string,
  type = 'snapshot',
  args: Record<string, unknown> = {},
) => kernel(id, 'personal', { ...args, type });
