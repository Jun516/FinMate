import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildBrief } from '../src/finmate/briefs.js';
import { eventCalendar } from '../src/finmate/calendar.js';
import { pumpFinMate } from '../src/finmate/channels.js';
import { enqueue, get, history, put } from '../src/finmate/store.js';
import { imManager } from '../src/im-manager.js';

// Keep the actual day markers and notification queue, isolated from user data.
let memory: DatabaseSync;
vi.mock('../src/folio/store.js', () => ({
  finmateDatabase: () => memory,
}));
vi.mock('../src/db.js', () => ({
  getEarliestActiveAdmin: () => ({ id: 'owner' }),
}));
vi.mock('../src/folio/access.js', () => ({
  activeOwner: () => ({ role: 'admin' }),
  target: () => ({ available: true, binding: 'paired' }),
}));
vi.mock('../src/demo-open.js', () => ({ isDemoOpenEnabled: () => false }));
vi.mock('../src/im-manager.js', () => ({
  imManager: {
    sendMessage: vi
      .fn<typeof imManager.sendMessage>()
      .mockResolvedValue(undefined),
  },
}));
vi.mock('../src/finmate/agent.js', () => ({ syncGoal: vi.fn() }));
const preferences = { quietFrom: 22, quietTo: 7, dailyLimit: 10 };
vi.mock('../src/finmate/kernel.js', () => ({
  online: () => true,
  personal: async () => ({
    preferences,
    rules: [],
    reviews: [],
    deliveries: [],
  }),
}));
vi.mock('../src/finmate/finance.js', () => ({
  quote: async (_owner: string, symbol: string) => ({
    symbol,
    price: 100,
    move: 1,
  }),
}));
vi.mock('../src/finmate/calendar.js', () => ({
  eventCalendar: vi.fn<typeof eventCalendar>().mockResolvedValue({
    demo: false,
    today: '2026-03-04',
    end: '2026-03-31',
    held: ['MSFT.US'],
    watch: ['AAPL.US'],
    events: [
      {
        date: '2026-03-04',
        symbol: 'AAPL.US',
        kind: 'earnings',
        detail: '业绩披露',
      },
      {
        date: '2026-03-05',
        symbol: 'MSFT.US',
        kind: 'exDividend',
        detail: '现金分红除息',
      },
    ],
    issues: [],
  }),
}));
vi.mock('../src/finmate/theses.js', () => ({
  refreshTheses: vi.fn(),
  pendingTheses: () => [{ symbol: 'NVDA.US', direction: 'up', initial: 150 }],
}));
vi.mock('../src/finmate/paper.js', () => ({
  refreshMarks: vi.fn(),
  accountView: () => ({
    positions: [],
    orders: [
      { filledAt: Date.parse('2026-03-04T15:30Z'), pnl: 2 },
      { filledAt: Date.parse('2026-03-04T16:15Z'), pnl: 3 },
    ],
  }),
}));

const jid = 'qq:private';
const route = { jid, binding: 'paired', risk: true, brief: true };
const cfg = {
  timezone: 'Asia/Shanghai',
  watch: ['AAPL.US'],
  closeEnabled: true,
};
const send = imManager.sendMessage;

async function tick(utc: string) {
  vi.setSystemTime(new Date(utc));
  await pumpFinMate();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-03-04T00:00Z'));
  memory = Object.assign(new DatabaseSync(':memory:'), {
    transaction: (fn: () => void) => fn,
  });
  memory.exec(
    "CREATE TABLE users(id TEXT PRIMARY KEY); INSERT INTO users VALUES ('owner')",
  );
  preferences.quietTo = 7;
  put('owner', 'owner', {});
  put('owner', 'route', route, jid);
  put('owner', 'settings', cfg);
});

afterEach(() => {
  memory.close();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('FinMate timezone-aware briefs', () => {
  it('uses the same local date for the heading, fills and upcoming events', async () => {
    vi.setSystemTime(new Date('2026-03-04T16:30Z'));
    const sh = await buildBrief('owner', 'close');
    expect(sh.text).toContain('盘后复盘 · 2026-03-05 · Asia/Shanghai');
    expect(sh.text).toContain('今日成交 1 笔 · 今日已实现 +3.00 USD');
    expect(sh.text).not.toContain('AAPL.US 财报');
    expect(sh.text).toContain('MSFT.US 除息');
    expect(sh.text).toContain('NVDA.US 看多');
    expect(sh.publicText).not.toMatch(/MSFT|NVDA|盈亏|USD/);

    const ny = await buildBrief('owner', 'close', 'America/New_York');
    expect(eventCalendar).toHaveBeenLastCalledWith('owner', 'America/New_York');
    expect(ny.text).toContain('盘后复盘 · 2026-03-04 · America/New_York');
    expect(ny.text).toContain('今日成交 2 笔 · 今日已实现 +5.00 USD');
    expect(ny.publicText).toContain('2026-03-04 AAPL.US 财报');
  });

  it('sends each edition once at its local minute, with private details off by default', async () => {
    await tick('2026-03-04T00:29Z');
    expect(send).not.toHaveBeenCalled();
    await tick('2026-03-04T00:30Z');
    expect(send).toHaveBeenCalledWith(jid, expect.stringContaining('每日晨报'));
    await tick('2026-03-04T08:59Z');
    expect(send).toHaveBeenCalledTimes(1);
    await tick('2026-03-04T09:00Z');
    await tick('2026-03-04T09:01Z');
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith(
      jid,
      expect.stringContaining('盘后复盘'),
    );
    for (const [, text] of vi.mocked(send).mock.calls)
      expect(text).not.toMatch(/MSFT|NVDA|盈亏|USD/);
  });

  it('defers both queued alerts and a new brief during [22:00, 07:00) across midnight', async () => {
    put('owner', 'settings', { ...cfg, dailyHour: 0, dailyMinute: 0 });
    vi.setSystemTime(new Date('2026-03-04T14:00Z'));
    enqueue('owner', 'alert', 'risk', '到价提醒', jid);
    await tick('2026-03-04T14:00Z'); // 22:00
    await tick('2026-03-04T16:00Z'); // 00:00 next day
    await tick('2026-03-04T22:59Z'); // 06:59
    expect(send).not.toHaveBeenCalled();
    expect(history('owner')).toEqual([
      expect.objectContaining({ status: 'queued' }),
    ]);
    await tick('2026-03-04T23:00Z'); // 07:00
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith(jid, 'FinMate · 到价提醒');
    expect(send).toHaveBeenCalledWith(
      jid,
      expect.stringContaining('每日晨报 · 2026-03-05'),
    );
    expect(get('owner', 'brief')).toEqual({ day: '2026-03-05' });
  });

  it('catches up only the latest edition with explicitly authorized details', async () => {
    put('owner', 'route', { ...route, briefDetails: true }, jid);
    await tick('2026-03-04T10:00Z');
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      jid,
      expect.stringMatching(/盘后复盘[\s\S]*累计盈亏/),
    );
    expect(get('owner', 'brief')).toBeUndefined();
    expect(get('owner', 'closeBrief')).toEqual({ day: '2026-03-04' });
  });

  it('does not regenerate the repeated local minute on DST fallback with quiet hours disabled', async () => {
    preferences.quietTo = preferences.quietFrom;
    put('owner', 'settings', {
      ...cfg,
      timezone: 'America/New_York',
      dailyHour: 1,
    });
    await tick('2026-11-01T05:30Z'); // 01:30 EDT
    await tick('2026-11-01T06:30Z'); // 01:30 EST
    expect(send).toHaveBeenCalledTimes(1);
    expect(eventCalendar).toHaveBeenCalledTimes(1);
  });
});
