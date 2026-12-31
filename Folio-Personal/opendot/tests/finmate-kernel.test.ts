import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const now = Date.UTC(2026, 5, 17);
const key = randomBytes(32).toString('hex');
const sign = (s: string) => createHmac('sha256', key).update(s).digest('hex');
const registration = () => ({ port: 43210, ts: now, nonce: randomUUID() });
let app: Hono;
function post(body: string, signature = sign('engine:' + body)) {
  return app.request('/engine', {
    method: 'POST',
    headers: { 'x-finmate': signature },
    body,
  });
}

describe('FinMate engine registration', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    vi.resetModules();
    vi.stubEnv('FINMATE_SESSION', key);
    const { registerEngine } = await import('../src/finmate/kernel.js');
    app = new Hono();
    app.post('/engine', registerEngine);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it('returns a signed acknowledgement once and permits a fresh Electron retry', async () => {
    const req = registration();
    const body = JSON.stringify(req);
    const results = await Promise.all([post(body), post(body)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 403]);
    expect(await results.find((r) => r.ok)!.text()).toBe(sign('ready:' + body));
    expect((await post(JSON.stringify({ ...req, port: 43211 }))).status).toBe(
      403,
    );
    expect((await post(JSON.stringify(registration()))).status).toBe(200);
  });

  it('does not consume a nonce on bad authentication or invalid fields', async () => {
    const req = registration();
    const body = JSON.stringify(req);
    expect((await post(body, sign('call:' + body))).status).toBe(403);
    for (const invalid of [
      { port: 0 },
      { port: 65536 },
      { port: 80.5 },
      { ts: undefined },
      { ts: String(now) },
      { ts: now - 30_001 },
      { ts: now + 30_001 },
      { nonce: undefined },
      { nonce: '' },
      { nonce: ' ' },
      { nonce: 42 },
      { nonce: 'x'.repeat(129) },
    ]) {
      expect((await post(JSON.stringify({ ...req, ...invalid }))).status).toBe(
        403,
      );
    }
    expect((await post('{')).status).toBe(403);
    expect((await post('null')).status).toBe(403);
    expect((await post(body)).status).toBe(200);
  });

  it('retains a future-dated nonce across both inclusive edges, then prunes it', async () => {
    const req = { ...registration(), ts: now + 30_000 };
    const body = JSON.stringify(req);
    expect((await post(body)).status).toBe(200);
    vi.setSystemTime(now + 60_000);
    expect((await post(body)).status).toBe(403);
    expect(
      (await post(JSON.stringify({ ...registration(), ts: req.ts }))).status,
    ).toBe(200);
    vi.setSystemTime(now + 60_001);
    expect((await post(body)).status).toBe(403);
    expect(
      (await post(JSON.stringify({ ...req, ts: Date.now() }))).status,
    ).toBe(200);
  });
});
