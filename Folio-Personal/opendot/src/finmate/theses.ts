import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import { quote, symbolOf } from './finance.js';
import { personal } from './kernel.js';
import { db, get, list, put, settings, type Row } from './store.js';

const change = z.number().min(0.01).max(99);
const terms = z.object({
  direction: z.enum(['up', 'down']),
  target: change,
  stop: change,
});
const price = z.number().positive().max(1e12);
const debate = terms.extend({
  symbol: z.string().max(40),
  hypothesis: z.string().trim().min(1).max(3000),
  model: z.boolean().default(false),
  demo: z.boolean(),
  initial: price.optional(),
});
export function parseThesis(value: unknown) {
  return terms.parse(value);
}

type Thesis = z.infer<typeof debate> & {
  id: string;
  planId?: string;
  version?: number;
  inferred?: boolean;
  created: number;
  until?: number;
  hold?: 'paused' | 'expired' | 'archived' | 'superseded';
  status: 'pending' | 'hit' | 'invalid';
  baselineAt?: number;
  targetPrice?: number;
  stopPrice?: number;
  latest?: number;
  latestAt?: number;
  resolved?: number;
  gap?: boolean;
};
const pending = (r: Thesis) =>
  r.status === 'pending' && !r.hold && (!r.until || r.until > Date.now());

function save(owner: string, row: Thesis) {
  put(owner, 'thesis', row, row.id);
}
function records(owner: string) {
  return list(owner, 'thesis', -1) as Thesis[];
}

function planTerms(v: Row): z.infer<typeof terms> {
  const bearish =
    (v.metric === 'price' || v.metric === 'move') &&
    (['lt', 'lte'].includes(v.operator) || v.threshold < 0);
  return { direction: bearish ? 'down' : 'up', target: 10, stop: 5 };
}

// A revision is a new forecast. Never rewrite a closed result or silently
// evaluate a superseded plan using its replacement's thresholds.
function syncPlan(owner: string, item: Row, params?: unknown) {
  const v = item.versions.at(-1);
  const id = 'plan:' + item.id + ':' + v.number;
  const hold = item.status === 'active' ? undefined : item.status;
  const current = get<Thesis>(owner, 'thesis', id);
  if (current) {
    if (current.status === 'pending' && current.hold !== 'superseded') {
      const explicit = current.inferred && params !== undefined;
      if (current.hold !== hold || explicit) {
        const next = { ...current, hold };
        if (explicit) {
          Object.assign(next, parseThesis(params), { inferred: false });
          if (next.initial) setBaseline(next, next.initial, next.baselineAt!);
        }
        save(owner, next);
      }
    }
    return id;
  }
  for (const prior of item.versions.slice(0, -1)) {
    const prev = get<Thesis>(
      owner,
      'thesis',
      'plan:' + item.id + ':' + prior.number,
    );
    if (prev?.status === 'pending' && prev.hold !== 'superseded') {
      save(owner, { ...prev, hold: 'superseded' });
    }
  }
  save(owner, {
    id,
    planId: item.id,
    version: v.number,
    symbol: v.symbol,
    hypothesis: v.hypothesis,
    created: v.savedAt,
    until: v.until,
    status: 'pending',
    hold,
    demo: false,
    model: false,
    inferred: params === undefined,
    ...(params === undefined ? planTerms(v) : parseThesis(params)),
  });
  return id;
}

export function syncThesisPlans(owner: string, rules: Row[]) {
  db().transaction(() => {
    for (const item of rules) syncPlan(owner, item);
  })();
}

function setBaseline(row: Thesis, value: number, at: number) {
  const sign = row.direction === 'up' ? 1 : -1;
  row.initial = value;
  row.baselineAt = at;
  row.targetPrice = Number(
    (value * (1 + (sign * row.target) / 100)).toPrecision(13),
  );
  row.stopPrice = Number(
    (value * (1 - (sign * row.stop) / 100)).toPrecision(13),
  );
}

// Only a later sample can settle a thesis. No high/low data from before
// registration, no look-ahead on backfilled plans or stale market snapshots.
function observe(row: Thesis, value: number, at: number) {
  if (!row.initial) {
    setBaseline(row, value, at);
  } else {
    if (at <= Math.max(row.created, row.latestAt ?? 0)) return;
    const up = row.direction === 'up';
    if (up ? value >= row.targetPrice! : value <= row.targetPrice!) {
      row.status = 'hit';
    } else if (up ? value <= row.stopPrice! : value >= row.stopPrice!) {
      row.status = 'invalid';
    }
    if (row.status !== 'pending') row.resolved = Date.now();
  }
  row.latest = value;
  row.latestAt = at;
}

async function sample(owner: string, symbol: string, ids: string[]) {
  const q = await quote(owner, symbol).catch(() => undefined);
  for (const id of ids) {
    // A simultaneous edit or scheduled run may have closed this row.
    const row = get<Thesis>(owner, 'thesis', id);
    if (!row || row.demo || !pending(row)) continue;
    if (
      !q ||
      q.stale ||
      q.at > Date.now() ||
      !price.safeParse(q.price).success
    ) {
      if (!row.gap) save(owner, { ...row, gap: true });
      continue;
    }
    if (!row.gap && row.latestAt && row.latestAt >= q.at) continue;
    row.gap = false;
    observe(row, q.price, q.at);
    save(owner, row);
  }
}

// Registration is durable before looking up the quote. A slow provider can
// finish in the background without blocking plan creation or daily delivery.
const boundedWait = (capture: Promise<void>) =>
  Promise.race([capture, delay(4000, undefined, { ref: false })]);

export async function recordPlan(owner: string, item: Row, params?: unknown) {
  const id = db().transaction(() => syncPlan(owner, item, params))();
  const row = get<Thesis>(owner, 'thesis', id)!;
  if (pending(row) && !row.initial)
    await boundedWait(sample(owner, row.symbol, [id]));
}

export async function recordDebate(owner: string, raw: unknown) {
  // Never accept a client-provided baseline for live scoring.
  const { initial, ...input } = debate.parse(raw);
  const row: Thesis = {
    ...input,
    symbol: symbolOf(input.symbol),
    id: randomUUID(),
    created: Date.now(),
    status: 'pending',
  };
  if (row.demo) {
    if (!initial) throw Error('需要演示初始价才能记录此判断');
    observe(row, initial, row.created);
  }
  save(owner, row);
  if (!row.demo) await boundedWait(sample(owner, row.symbol, [row.id]));
  return { id: row.id };
}

const refreshing = new Map<string, Promise<void>>();
async function refreshPrices(owner: string) {
  const groups = new Map<string, string[]>();
  for (const row of pendingTheses(owner)) {
    const ids = groups.get(row.symbol) ?? [];
    ids.push(row.id);
    groups.set(row.symbol, ids);
  }
  const jobs = [...groups];
  for (let i = 0; i < jobs.length; i += 4) {
    await Promise.all(
      jobs.slice(i, i + 4).map(([symbol, ids]) => sample(owner, symbol, ids)),
    );
  }
}

export async function refreshTheses(
  owner: string,
  args: Row = {},
  rules?: Row[],
) {
  if (args.id !== undefined || args.price !== undefined) {
    const input = z.object({ id: z.string().uuid(), price }).parse(args);
    const row = get<Thesis>(owner, 'thesis', input.id);
    if (!row?.demo || !pending(row)) throw Error('仅可推演待观察的演示记录');
    observe(row, input.price, Date.now());
    save(owner, row);
    return true;
  }
  syncThesisPlans(owner, rules ?? (await personal(owner)).rules);
  let task = refreshing.get(owner);
  if (!task) {
    task = refreshPrices(owner).finally(() => refreshing.delete(owner));
    refreshing.set(owner, task);
  }
  await (rules ? boundedWait(task) : task);
  return true;
}

export function pendingTheses(owner: string) {
  return records(owner)
    .filter((r) => !r.demo && pending(r))
    .sort((a, b) => b.created - a.created);
}

function summary(rows: Thesis[]) {
  const since = Date.now() - 90 * 86400000;
  const recent = rows
    .filter((r) => r.resolved && r.resolved >= since)
    .sort((a, b) => b.resolved! - a.resolved!);
  const hits = recent.filter((r) => r.status === 'hit').length;
  const firstHit = recent.findIndex((r) => r.status === 'hit');
  return {
    hits,
    verified: recent.length,
    streak: firstHit < 0 ? recent.length : firstHit,
    pending: rows.filter(pending).length,
    rows,
  };
}
export function reviewTheses(owner: string) {
  const all = records(owner).sort((a, b) => b.created - a.created);
  for (const row of all) {
    if (
      !row.hold &&
      row.status === 'pending' &&
      row.until &&
      row.until <= Date.now()
    )
      row.hold = 'expired';
  }
  return {
    threshold: settings(owner).lossThreshold ?? 3,
    live: summary(all.filter((r) => !r.demo)),
    demo: summary(all.filter((r) => r.demo)),
  };
}
