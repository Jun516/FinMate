// Same snapshot, seed and OHLCV generator as FinMate-Web-Demo/studio/market.js.
// Keep it offline and stop at the snapshot, before the demo's future replay.
export const demoPositions = [
  {
    symbol: 'VOO.US',
    id: 0,
    weight: 29,
    close: 548.7,
    move: 0.94,
    volatility: 0.017,
    volume: 5,
  },
  {
    symbol: 'NVDA.US',
    id: 1,
    weight: 18.6,
    close: 142.68,
    move: 2.34,
    volatility: 0.048,
    volume: 123,
  },
  {
    symbol: 'AAPL.US',
    id: 3,
    weight: 14.2,
    close: 213.45,
    move: -0.86,
    volatility: 0.033,
    volume: 58,
  },
  {
    symbol: 'MSFT.US',
    id: 4,
    weight: 12,
    close: 469.72,
    move: 1.28,
    volatility: 0.031,
    volume: 21,
  },
  {
    symbol: 'QQQ.US',
    id: 5,
    weight: 11,
    close: 517.39,
    move: 1.99,
    volatility: 0.024,
    volume: 39,
  },
];
export type Candle = {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
};
const round = (v: number) => Math.round(100 * v) / 100;
const dates: number[] = [];
for (let t = Date.UTC(2026, 5, 17); dates.length <= 1370; t -= 86400000) {
  if (![0, 6].includes(new Date(t).getUTCDay())) dates.push(t);
}
dates.reverse();

function generate(symbol: string) {
  const id =
    Array.from(symbol).reduce((n, c) => (31 * n + c.charCodeAt(0)) % 32749, 0) +
    6;
  const spec = demoPositions.find((x) => x.symbol === symbol) ?? {
    id,
    move: ((id % 633) - 316) / 100,
    close: 28 + (id % 370),
    volatility: 0.035,
    volume: 12,
  };
  let seed = 313 + spec.id * 321,
    previous = 100;
  const rand = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const vol = spec.volatility;
  const bars = dates.map((t, i) => {
    const o = previous * (1 + vol * (rand() - 0.5) * 0.32);
    const c =
      i === dates.length - 1
        ? previous * (1 + spec.move / 100)
        : o *
          (1 + vol * (rand() - 0.477 + 0.123 * Math.sin(i * 0.26 + spec.id)));
    const h = Math.max(o, c) * (1 + rand() * vol * 0.29);
    const l = Math.min(o, c) * (1 - rand() * vol * 0.29);
    const v = Math.round(
      (0.31 + rand() * 0.95 + Math.abs(c / o - 1) * 22) * spec.volume * 1e6,
    );
    previous = c;
    return { t, o, c, h, l, v };
  });
  const scale = spec.close / previous;
  for (const bar of bars)
    for (const key of ['o', 'h', 'l', 'c'] as const)
      bar[key] = round(scale * bar[key]);

  // Interpolate between the four known prices so 5-minute bars aggregate
  // exactly to the last daily bar, including the final volume remainder.
  const last = bars.at(-1)!;
  const path =
    last.c >= last.o
      ? [last.o, last.l, last.h, last.c]
      : [last.o, last.h, last.l, last.c];
  const intraday: Candle[] = [];
  // Each tuple is the UTC open (minutes) and number of five-minute candles.
  const sessions: Record<string, number[][]> = {
    US: [[810, 78]],
    HK: [
      [90, 30],
      [300, 36],
    ],
    SH: [
      [90, 24],
      [300, 24],
    ],
    SZ: [
      [90, 24],
      [300, 24],
    ],
    JP: [
      [0, 30],
      [210, 36],
    ],
    SG: [
      [60, 36],
      [300, 48],
    ],
  };
  const minutes = (sessions[symbol.split('.').at(-1)!] || sessions.US).flatMap(
    ([start, count]) => Array.from({ length: count }, (_, i) => start + 5 * i),
  );
  const count = minutes.length;
  let open = last.o,
    volume = last.v;
  for (let i = 0; i < count; i++) {
    const part = Math.floor(i / (count / 3)),
      k = ((i % (count / 3)) + 1) / (count / 3);
    const p = path[part] + k * (path[part + 1] - path[part]);
    const jitter = (last.h - last.l) * 0.15;
    const clip = (x: number) => round(Math.min(last.h, Math.max(last.l, x)));
    const c = clip(p + (k === 1 ? 0 : jitter * (rand() - 0.5)));
    const h = clip(Math.max(open, c) + rand() * jitter * 0.34);
    const l = clip(Math.min(open, c) - rand() * jitter * 0.34);
    const v =
      i === count - 1
        ? volume
        : Math.min(
            volume,
            Math.round((volume / (count - i)) * (0.65 + rand() * 0.7)),
          );
    intraday.push({ t: last.t + minutes[i] * 60000, o: open, h, l, c, v });
    open = c;
    volume -= v;
  }
  return {
    bars,
    intraday,
    quote: {
      symbol,
      price: last.c,
      at: intraday.at(-1)!.t + 300000,
      move: spec.move,
      open: last.o,
      high: last.h,
      low: last.l,
      volume: last.v,
      provider: '本地演示',
      stale: true,
    },
  };
}

const cache = new Map<string, ReturnType<typeof generate>>();
export function demoMarket(symbol: string) {
  const saved = cache.get(symbol);
  if (saved) return saved;
  const data = generate(symbol);
  if (cache.size >= 32) cache.delete(cache.keys().next().value!);
  cache.set(symbol, data);
  return data;
}
