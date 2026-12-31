import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  pendingTheses,
  recordDebate,
  refreshTheses,
  reviewTheses,
} from '../src/finmate/theses.js';

const owner = 'researcher';
const { rows, quote } = vi.hoisted(() => ({
  rows: new Map<string, unknown>(),
  quote: vi.fn(),
}));
vi.mock('../src/finmate/kernel.js', () => ({ kernel: quote }));
vi.mock('../src/finmate/store.js', () => ({
  db: () => ({ transaction: (fn: () => unknown) => fn }),
  settings: () => ({ lossThreshold: 2 }),
  list: () => structuredClone([...rows.values()]),
  get: (_owner: string, _kind: string, id: string) =>
    structuredClone(rows.get(id)),
  put: (_owner: string, _kind: string, row: unknown, id: string) =>
    rows.set(id, structuredClone(row)),
}));

const thesis = {
  symbol: 'AAPL.US',
  hypothesis: 'Margin recovery',
  demo: true,
  direction: 'up',
  target: 10,
  stop: 5,
  initial: 100,
};
const day = 86_400_000;
const advance = (ms = 1000) => vi.setSystemTime(Date.now() + ms);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-06-17T20:00:00Z'));
  rows.clear();
  quote.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

test('consecutive stops reach the configured threshold and a later hit resets the streak', async () => {
  const { id: waiting } = await recordDebate(owner, thesis);
  await refreshTheses(owner, { id: waiting, price: 110 });
  expect(reviewTheses(owner).demo.pending).toBe(1); // same timestamp as creation
  for (let i = 1; i <= 2; i++) {
    advance();
    const { id } = await recordDebate(owner, thesis);
    advance();
    await refreshTheses(owner, { id, price: 95 });
    const review = reviewTheses(owner);
    expect(review.threshold).toBe(2);
    expect(review.demo).toMatchObject({
      verified: i,
      streak: i,
      hits: 0,
      pending: 1,
    });
  }

  // The oldest thesis resolves last. The streak must use resolution order.
  advance();
  await refreshTheses(owner, { id: waiting, price: 110 });
  expect(reviewTheses(owner).demo).toMatchObject({
    verified: 3,
    hits: 1,
    pending: 0,
    streak: 0,
  });
  await expect(
    refreshTheses(owner, { id: waiting, price: 95 }),
  ).rejects.toThrow('仅可推演待观察的演示记录');
  expect(quote).not.toHaveBeenCalled();
});

test('the 90-day window is inclusive and excludes older results from the streak', async () => {
  const { id } = await recordDebate(owner, { ...thesis, direction: 'down' });
  advance();
  await refreshTheses(owner, { id, price: 105 });
  advance(90 * day);
  expect(reviewTheses(owner).demo).toMatchObject({ verified: 1, streak: 1 });
  advance(1);
  expect(reviewTheses(owner).demo).toMatchObject({ verified: 0, streak: 0 });
});

test('live scoring ignores client prices and keeps demo results separate', async () => {
  const market = (lastPrice: number) => ({
    symbol: thesis.symbol,
    lastPrice,
    timestamp: Date.now(),
  });
  quote.mockResolvedValueOnce(market(200));
  const { id } = await recordDebate(owner, {
    ...thesis,
    demo: false,
    direction: 'down',
  });
  await recordDebate(owner, thesis);
  expect(pendingTheses(owner)).toMatchObject([
    { id, initial: 200, targetPrice: 180, stopPrice: 210 },
  ]);
  advance();
  await expect(refreshTheses(owner, { id, price: 210 })).rejects.toThrow(
    '仅可推演待观察的演示记录',
  );
  quote.mockResolvedValueOnce(market(180));
  await refreshTheses(owner, {}, []);
  expect(reviewTheses(owner)).toMatchObject({
    live: { pending: 0, hits: 1, verified: 1 },
    demo: { pending: 1, hits: 0, verified: 0 },
  });
  expect(quote).toHaveBeenCalledTimes(2);
});
