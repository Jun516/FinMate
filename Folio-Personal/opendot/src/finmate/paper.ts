import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db, get, put, remove, enqueue, type Row } from './store.js';
import { quote, bars, symbolOf } from './finance.js';

type Mode = 'paper' | 'replay';
type Order = {
  id: string;
  symbol: string;
  side: 'buy' | 'sell';
  qty: number;
  limit: number;
  reason: string;
  status: 'pending' | 'cancelled' | 'filled' | 'expired';
  at: number;
  filledAt?: number;
  price?: number;
  pnl?: number;
};
type Position = { qty: number; cost: number };
type ReplayAlert = {
  id: string;
  symbol: string;
  threshold: number;
  at: number;
  hitAt?: number;
  move?: number;
};
type Book = {
  alerts?: ReplayAlert[];
  cash: number;
  positions: Record<string, Position>;
  orders: Order[];
  marks: Record<string, { price: number; at: number }>;
  version: number;
  index?: number;
  timeline?: number[];
  series?: Record<string, Row[]>;
  ledger: { at: number; equity: number }[];
};
const empty = (): Book => ({
  cash: 10000000,
  positions: {},
  orders: [],
  marks: {},
  version: 0,
  ledger: [],
});
const load = (owner: string, mode: Mode) => get<Book>(owner, mode) || empty();
const cents = (p: number) => Math.round(p * 100);
const asUsd = (v: number) => v / 100;
const hold = (b: Book, symbol?: string) =>
  b.orders.reduce(
    (z, o) =>
      o.status !== 'pending'
        ? z
        : z +
          (symbol
            ? o.side === 'sell' && o.symbol === symbol
              ? o.qty
              : 0
            : o.side === 'buy'
              ? o.qty * o.limit
              : 0),
    0,
  );
const nav = (b: Book) =>
  b.cash +
  Object.entries(b.positions).reduce(
    (n, [s, p]) => n + p.qty * b.marks[s].price,
    0,
  );
const dateKey = (t: number) => new Date(t).toISOString().slice(0, 10);
const stamp = (b: Book) => b.timeline?.[b.index || 0] || Date.now();
function save(owner: string, b: Book, mode: Mode) {
  const at = stamp(b),
    equity = asUsd(nav(b)),
    last = b.ledger.at(-1);
  if (last && dateKey(last.at) === dateKey(at)) last.equity = equity;
  else b.ledger.push({ at, equity });
  b.version++;
  put(owner, mode, b);
}
export function accountView(owner: string, mode: Mode = 'paper') {
  const b = load(owner, mode);
  const locked = hold(b),
    equity = nav(b);
  return {
    mode,
    alerts: b.alerts || [],
    version: b.version,
    cash: asUsd(b.cash),
    available: asUsd(b.cash - locked),
    locked: asUsd(locked),
    equity: asUsd(equity),
    value: asUsd(equity - b.cash),
    positions: Object.entries(b.positions).map(([symbol, p]) => ({
      symbol,
      qty: p.qty,
      available: p.qty - hold(b, symbol),
      cost: asUsd(p.cost) / p.qty,
      price: asUsd(b.marks[symbol].price),
      at: b.marks[symbol].at,
      value: asUsd(b.marks[symbol].price * p.qty),
      pnl: asUsd(b.marks[symbol].price * p.qty - p.cost),
    })),
    orders: b.orders.map((o) => ({
      ...o,
      limit: asUsd(o.limit),
      price: o.price ? asUsd(o.price) : undefined,
      pnl: o.pnl != null ? asUsd(o.pnl) : undefined,
    })),
    pending: b.orders.filter((o) => o.status === 'pending').length,
    ledger: b.ledger.slice(-180),
    symbols: Object.keys(b.series || {}),
    asOf: stamp(b),
    remaining: b.timeline ? b.timeline.length - 1 - (b.index || 0) : undefined,
  };
}
function fill(
  owner: string,
  b: Book,
  o: Order,
  p: number,
  at: number,
  mode: Mode,
) {
  const pos = (b.positions[o.symbol] ??= { qty: 0, cost: 0 }),
    total = o.qty * p;
  if (o.side === 'buy') {
    if (total > b.cash) throw Error('可用资金不足');
    pos.qty += o.qty;
    pos.cost += total;
    b.cash -= total;
  } else {
    if (o.qty > pos.qty) throw Error('可卖数量不足');
    const cost = Math.round((pos.cost * o.qty) / pos.qty);
    o.pnl = total - cost;
    pos.qty -= o.qty;
    pos.cost -= cost;
    b.cash += total;
    if (!pos.qty) delete b.positions[o.symbol];
  }
  o.status = 'filled';
  o.price = p;
  o.filledAt = at;
  enqueue(
    owner,
    'trade:' + o.id,
    'trade',
    `${mode === 'replay' ? '历史回放' : '模拟盘'} · ${o.side === 'buy' ? '买入' : '卖出'} ${o.symbol} ${o.qty} 股，模拟成交价 $${asUsd(p).toFixed(2)}。`,
  );
}
function matches(o: Order, p: number) {
  return !o.limit || (o.side === 'buy' ? p <= o.limit : p >= o.limit);
}
function mark(
  owner: string,
  b: Book,
  s: string,
  price: number,
  at: number,
  mode: Mode,
  bar?: Row,
) {
  if (
    !Number.isSafeInteger(price) ||
    price < 1 ||
    price > 1e8 ||
    !(at > 0) ||
    b.marks[s]?.at >= at
  )
    return;
  b.marks[s] = { price, at };
  for (const o of b.orders)
    if (o.status === 'pending' && o.symbol === s) {
      if (bar) {
        if (matches(o, cents(bar.o))) fill(owner, b, o, cents(bar.o), at, mode);
        else if (matches(o, cents(o.side === 'buy' ? bar.l : bar.h)))
          fill(owner, b, o, o.limit, at, mode);
      } else if (matches(o, price)) fill(owner, b, o, price, at, mode);
    }
}
export async function refreshMarks(owner: string) {
  const b = load(owner, 'paper');
  const names = [
    ...new Set([
      ...Object.keys(b.positions),
      ...b.orders.filter((o) => o.status === 'pending').map((o) => o.symbol),
    ]),
  ];
  if (!names.length) return;
  for (let i = 0; i < names.length; i += 4) {
    const result = await Promise.allSettled(
      names.slice(i, i + 4).map((s) => quote(owner, s)),
    );
    db().transaction(() => {
      const current = load(owner, 'paper');
      for (const v of result)
        if (v.status === 'fulfilled' && !v.value.stale) {
          const q = v.value;
          if (
            current.positions[q.symbol] ||
            current.orders.some(
              (o) => o.status === 'pending' && o.symbol === q.symbol,
            )
          )
            mark(owner, current, q.symbol, cents(q.price), q.at, 'paper');
        }
      save(owner, current, 'paper');
    })();
  }
}
const request = z.object({
  mode: z.enum(['paper', 'replay']),
  side: z.enum(['buy', 'sell']),
  symbol: z.string(),
  qty: z.number().int().min(1).max(100000),
  limit: z.number().nonnegative().max(1000000),
  reason: z.string().trim().max(500),
});
function verify(b: Book, o: Order, p: number) {
  if (!Number.isSafeInteger(p) || p < 1 || p > 1e8)
    throw Error('价格超出模拟范围');
  if (o.side === 'buy' && o.qty * (o.limit || p) > b.cash - hold(b))
    throw Error('可用资金不足，请检查挂单');
  if (
    o.side === 'sell' &&
    o.qty > (b.positions[o.symbol]?.qty || 0) - hold(b, o.symbol)
  )
    throw Error('可卖数量不足');
  if (b.timeline && b.index === b.timeline.length - 1 && !matches(o, p))
    throw Error('回放结束，无法新增挂单');
}
export async function preview(owner: string, args: Row) {
  const v = request.parse(args),
    symbol = symbolOf(v.symbol);
  if (!symbol.endsWith('.US')) throw Error('美元模拟盘仅支持美股代码 .US');
  if (v.limit !== asUsd(cents(v.limit))) throw Error('限价最多两位小数');
  const q = v.mode === 'paper' ? await quote(owner, symbol) : null;
  if (q?.stale) throw Error('报价过期，暂停模拟委托');
  const b = load(owner, v.mode),
    o: Order = {
      id: randomUUID(),
      symbol,
      qty: v.qty,
      side: v.side,
      limit: cents(v.limit),
      reason: v.reason,
      status: 'pending',
      at: stamp(b),
    };
  const price = q ? cents(q.price) : b.marks[symbol]?.price;
  const at = q ? q.at : b.marks[symbol]?.at;
  verify(b, o, price);
  put(owner, 'preview', {
    mode: v.mode,
    o,
    price,
    at,
    issued: Date.now(),
    index: b.index,
  });
  return {
    id: o.id,
    at,
    price: asUsd(price),
    mode: v.mode,
    matched: matches(o, price),
    amount: asUsd(o.qty * (matches(o, price) ? price : o.limit)),
  };
}
export function submit(owner: string, id: string) {
  return db().transaction(() => {
    const draft = get<{
      mode: Mode;
      o: Order;
      price: number;
      at: number;
      issued: number;
      index?: number;
    }>(owner, 'preview');
    if (!draft || draft.o.id !== id || Date.now() - draft.issued > 60000)
      throw Error('确认已失效，请重新预览');
    const { mode, o, price, at } = draft,
      b = load(owner, mode);
    if (
      b.index !== draft.index ||
      b.marks[o.symbol]?.at > at ||
      b.orders.some((x) => x.id === id)
    )
      throw Error('行情已变动，请重新确认');
    mark(owner, b, o.symbol, price, at, mode);
    verify(b, o, price);
    b.orders.unshift(o);
    if (matches(o, price)) fill(owner, b, o, price, stamp(b), mode);
    save(owner, b, mode);
    remove(owner, 'preview', 'main');
    return { status: o.status };
  })();
}
export function cancel(owner: string, id: string, mode: Mode) {
  return db().transaction(() => {
    const b = load(owner, mode),
      o = b.orders.find((x) => x.id === id);
    if (!o || o.status !== 'pending') throw Error('委托状态已更新');
    o.status = 'cancelled';
    save(owner, b, mode);
    return true;
  })();
}
export function reset(owner: string, mode: Mode) {
  db().transaction(() => {
    const b = get<Book>(owner, mode);
    if (b) put(owner, 'archive', b, randomUUID());
    remove(owner, mode, 'main');
    remove(owner, 'preview', 'main');
  })();
}
export async function startReplay(owner: string, raw: string[]) {
  const names = [...new Set(raw.map(symbolOf))].slice(0, 5);
  if (names.some((s) => !s.endsWith('.US')) || !names.length)
    throw Error('请选择 1 至 5 个美股代码');
  const series: Record<string, Row[]> = {};
  for (const s of names) series[s] = await bars(owner, s);
  const timeline = series[names[0]]
    .map((r) => r.t)
    .filter((t) =>
      names.every((s) => series[s].some((r) => dateKey(r.t) === dateKey(t))),
    )
    .slice(-61);
  if (timeline.length < 2) throw Error('这些标的没有足够的共同交易日');
  const book = { ...empty(), series, timeline, index: 0 };
  db().transaction(() => {
    if (get(owner, 'replay')) throw Error('已有回放，请先重置回放账户');
    step(owner, book);
  })();
  return names;
}
export function replayAlert(owner: string, input: Row) {
  const { symbol, threshold, version } = z
    .object({
      symbol: z.string(),
      threshold: z.number().min(0).max(100),
      version: z.number().int(),
    })
    .parse(input);
  const sym = symbolOf(symbol);
  const b = load(owner, 'replay');
  if (!b.timeline || !b.series?.[sym] || !b.marks[sym] || b.version !== version)
    throw Error('回放进度已变化，请刷新');
  if (threshold && b.index === b.timeline.length - 1) throw Error('回放已结束');
  b.alerts = (b.alerts || []).filter((x) => x.hitAt || x.symbol !== sym);
  if (threshold)
    b.alerts.unshift({
      id: randomUUID(),
      symbol: sym,
      threshold,
      at: stamp(b),
    });
  save(owner, b, 'replay');
  return true;
}
function step(owner: string, b: Book) {
  const t = stamp(b);
  for (const [s, series] of Object.entries(b.series!)) {
    const bar = series.find((d) => dateKey(d.t) === dateKey(t))!;
    const previous = b.marks[s];
    mark(owner, b, s, cents(bar.c), t, 'replay', bar);
    if (previous && b.marks[s].at === t) {
      const move = (b.marks[s].price / previous.price - 1) * 100;
      for (const a of b.alerts || [])
        if (
          a.symbol === s &&
          !a.hitAt &&
          Math.abs(move) + 1e-9 >= a.threshold
        ) {
          a.hitAt = t;
          a.move = move;
          enqueue(
            owner,
            'replay:' + a.id,
            'trade',
            '历史回放 · ' +
              dateKey(t) +
              ' ' +
              s +
              ' 模拟涨跌幅 ' +
              move.toFixed(2) +
              '%，已达到 ' +
              a.threshold +
              '% 的波动提醒线。',
          );
        }
    }
  }
  if (b.index === b.timeline!.length - 1)
    for (const o of b.orders) if (o.status === 'pending') o.status = 'expired';
  save(owner, b, 'replay');
  return b.alerts?.filter((a) => a.hitAt === t) || [];
}
export function advance(owner: string, version: number) {
  return db().transaction(() => {
    const b = load(owner, 'replay');
    if (
      b.version !== version ||
      !b.timeline ||
      b.index == null ||
      b.index >= b.timeline.length - 1
    )
      throw Error('回放已结束或进度已更新');
    b.index++;
    return { hits: step(owner, b) };
  })();
}
export function replayMarket(owner: string, symbol: string) {
  const b = load(owner, 'replay');
  if (!b.series?.[symbol]) throw Error('请选择本轮回放标的');
  const rows = b.series[symbol].filter(
    (d) => dateKey(d.t) <= dateKey(stamp(b)),
  );
  const last = rows.at(-1)!,
    prev = rows.at(-2);
  return {
    symbol,
    bars: rows,
    quote: {
      symbol,
      price: last.c,
      at: last.t,
      move: prev ? (last.c / prev.c - 1) * 100 : null,
      provider: 'Folio 历史回放',
    },
  };
}
