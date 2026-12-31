import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  accountView,
  advance,
  replayAlert,
  startReplay,
} from '../src/finmate/paper.js';
import { enqueue } from '../src/finmate/store.js';

// Keep the real symbol parser, bar processing and replay engine. Simulate only
// the price feed and the persistence/notification boundary.
const records = vi.hoisted(() => new Map<string, unknown>());
vi.mock('../src/finmate/store.js', () => ({
  db: () => ({ transaction: (fn: () => unknown) => fn }),
  get: (owner: string, kind: string) =>
    structuredClone(records.get(owner + ':' + kind)),
  put: (owner: string, kind: string, value: unknown) =>
    records.set(owner + ':' + kind, structuredClone(value)),
  enqueue: vi.fn(),
}));
vi.mock('../src/finmate/kernel.js', () => ({
  kernel: async () =>
    [100, 102, 106].map((close, i) => ({
      timestamp: Date.UTC(2026, 5, 15 + i),
      open: close,
      high: close,
      low: close,
      close,
      volume: 1000,
    })),
}));

const owner = 'replay-user';
const view = () => accountView(owner, 'replay');
const setAlert = (
  symbol: string,
  threshold: number,
  version = view().version,
) => replayAlert(owner, { symbol, threshold, version });

describe('FinMate replay alerts', () => {
  beforeEach(async () => {
    records.clear();
    vi.clearAllMocks();
    await startReplay(owner, ['AAPL.US', 'NVDA.US']);
  });

  it('uses one key for aliases, bare codes and case-insensitive market suffixes', () => {
    setAlert('苹果', 1);
    setAlert('nvda', 5);
    setAlert(' aapl.us ', 2);
    expect(view().alerts).toMatchObject([
      { symbol: 'AAPL.US', threshold: 2 },
      { symbol: 'NVDA.US', threshold: 5 },
    ]);
    setAlert('aapl', 0);
    expect(view().alerts).toMatchObject([{ symbol: 'NVDA.US', threshold: 5 }]);
  });

  it('fires once at the exact threshold and retains hit history after cancellation', () => {
    setAlert('aapl', 2);
    const { hits } = advance(owner, view().version);
    expect(hits).toMatchObject([{ symbol: 'AAPL.US', hitAt: view().asOf }]);
    setAlert('苹果', 3);
    setAlert('AAPL.US', 0);
    expect(view().alerts).toEqual(hits);
    expect(advance(owner, view().version).hits).toEqual([]);
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(() => setAlert('苹果', 1)).toThrow('回放已结束');
  });

  it('rejects stale versions, untracked codes and invalid thresholds without writes', () => {
    const version = view().version;
    setAlert('AAPL', 100);
    const snapshot = view();
    expect(() => setAlert('苹果', 0, version)).toThrow('回放进度已变化');
    expect(() => setAlert('msft', 1)).toThrow('回放进度已变化');
    expect(() => setAlert('aapl', -1)).toThrow();
    expect(() => setAlert('aapl', 101)).toThrow();
    expect(view()).toEqual(snapshot);
  });
});
