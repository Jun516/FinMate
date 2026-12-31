import { kernel } from './kernel.js';
import { db, get, put, list, settings, type Row } from './store.js';

export const aliases: Record<string, string> = {
  英伟达: 'NVDA.US',
  苹果: 'AAPL.US',
  微软: 'MSFT.US',
  特斯拉: 'TSLA.US',
  谷歌: 'GOOGL.US',
  亚马逊: 'AMZN.US',
  腾讯: '00700.HK',
  贵州茅台: '600519.SH',
  纳指: 'QQQ.US',
  标普: 'VOO.US',
};
export function symbolOf(raw: unknown) {
  const text = String(raw ?? '')
    .trim()
    .toUpperCase();
  const v = aliases[text] || (/^[A-Z]{1,10}$/.test(text) ? text + '.US' : text);
  if (!/^[A-Z0-9][A-Z0-9_-]{0,18}\.(US|HK|SH|SZ|SG|JP)$/.test(v))
    throw Error('请输入包含市场后缀的证券代码，如 AAPL.US');
  return v;
}
// Only infer a US listing from a bare word when the ticker is known.
const knownUS = new Set([
  ...Object.values(aliases).filter((s) => s.endsWith('.US')),
  'AMD.US',
  'GOOG.US',
  'META.US',
  'SPY.US',
]);
export function symbolsIn(text: string) {
  const codes: string[] = [];
  for (const [name, s] of Object.entries(aliases))
    if (text.includes(name)) codes.push(s);
  for (const [token] of text.matchAll(
    /(?<![\w.$@])\$?(?:[A-Z0-9][A-Z0-9_-]{0,18}\.(?:US|HK|SH|SZ)|[A-Z]{1,10})(?!\w|\.[A-Z0-9])/gi,
  )) {
    const code = token.replace(/^\$/, '').toUpperCase();
    if (
      token.startsWith('$') ||
      code.includes('.') ||
      knownUS.has(code + '.US')
    )
      codes.push(symbolOf(code));
  }
  return [...new Set(codes)].slice(0, 5);
}
export const timeMs = (v: number) => (v < 1e11 ? v * 1000 : v);
export async function quote(owner: string, symbol: string) {
  const q = await kernel(owner, 'quote', { symbol: symbolOf(symbol) });
  if (
    !q ||
    String(q.symbol).toUpperCase() !== symbol ||
    !Number.isFinite(q.lastPrice) ||
    q.lastPrice <= 0 ||
    !Number.isFinite(q.timestamp)
  )
    throw Error('没有可用报价，请检查行情权限');
  const at = timeMs(q.timestamp);
  return {
    symbol,
    at,
    price: q.lastPrice,
    move: q.prevClose > 0 ? (q.lastPrice / q.prevClose - 1) * 100 : null,
    open: q.open,
    high: q.high,
    low: q.low,
    volume: q.volume,
    provider: q.source?.providerName || q.source?.providerId || 'Folio',
    stale:
      !!q.source?.stale ||
      Date.now() - at > 86400000 * 4 ||
      at > Date.now() + 60000,
  };
}
export async function bars(owner: string, symbol: string, period = '1d') {
  const data = await kernel(owner, 'bars', {
    symbol: symbolOf(symbol),
    period,
    limit: period === '1w' ? 260 : 500,
  });
  const valid = new Map<number, Row>();
  for (const b of data || []) {
    if (b.symbol && b.symbol.toUpperCase() !== symbol) continue;
    if (
      ![b.timestamp, b.open, b.high, b.low, b.close, b.volume].every(
        Number.isFinite,
      ) ||
      b.low <= 0 ||
      b.volume < 0 ||
      b.high < Math.max(b.open, b.close) ||
      b.low > Math.min(b.open, b.close)
    )
      continue;
    const t = timeMs(b.timestamp);
    valid.set(t, {
      t,
      o: b.open,
      h: b.high,
      l: b.low,
      c: b.close,
      v: b.volume,
    });
  }
  const values = [...valid.values()].sort((a, b) => a.t - b.t);
  if (!values.length)
    throw Error('行情源未返回可用 K 线，请在设置中连接数据源');
  return values;
}
export async function finances(owner: string, symbol: string) {
  const report = await kernel(owner, 'statement', { symbol: symbolOf(symbol) });
  const items: Record<string, Row> = {};
  for (const block of report?.statements?.IS?.indicators || []) {
    for (const acct of block.accounts || []) {
      if (
        acct.field !== 'OperatingRevenue' &&
        !(acct.field === 'GrossMgn' && acct.percent === true)
      )
        continue;
      for (const v of acct.values || []) {
        if (
          !Number.isFinite(v.value) ||
          !Number.isFinite(v.fpEnd) ||
          !v.fpEnd ||
          timeMs(v.fpEnd) > Date.now() ||
          (v.filedAt && timeMs(v.filedAt) > Date.now())
        )
          continue;
        const row = (items[v.fpEnd] ??= {
          t: timeMs(v.fpEnd),
          period: v.period,
        });
        if (acct.field === 'GrossMgn') row.margin = v.value;
        else {
          row.revenue = v.value;
          row.currency = block.currency;
        }
      }
    }
  }
  const rows = Object.values(items)
    .sort((a, b) => a.t - b.t)
    .slice(-8);
  if (!rows.length) throw Error('数据源没有可核对的营收或毛利率');
  return rows;
}
async function manualSnapshot(owner: string, id: string) {
  const portfolios: Row[] = await kernel(owner, 'manual');
  const selected = portfolios.find((p) => p.id === id);
  if (!selected) throw Error('找不到所选手动组合，请在组合来源中切换');
  const items: Row[] = selected.holdings;
  if (
    !items.length ||
    items.length > 20 ||
    items.some(
      (h) =>
        !h.symbol.endsWith('.US') ||
        !Number.isFinite(h.quantity) ||
        h.quantity <= 0 ||
        (h.currency && h.currency !== 'USD'),
    )
  )
    throw Error('手动估值仅适用于 1 至 20 个美元美股持仓');
  const holdings: Row[] = [];
  const cash = get(owner, 'cash', id)?.amount;
  for (let i = 0; i < items.length; i += 4) {
    const batch = items.slice(i, i + 4);
    const responses = await Promise.allSettled(
      batch.map((h) => quote(owner, h.symbol)),
    );
    for (const [j, h] of batch.entries()) {
      const q = responses[j],
        value =
          q.status === 'fulfilled' && !q.value.stale ? q.value : undefined;
      holdings.push({
        ...h,
        currency: 'USD',
        marketPrice: value?.price,
        marketValue: value ? value.price * h.quantity : null,
        asOf: value?.at,
      });
    }
  }
  const missing = holdings
    .filter((h) => h.marketValue == null)
    .map((h) => h.symbol);
  const totalAssets =
    missing.length || cash == null
      ? null
      : holdings.reduce((sum, h) => sum + h.marketValue, cash);
  return {
    name: selected.name,
    holdings,
    totalAssets,
    baseCurrency: 'USD',
    cash,
    missing,
    marketTime: missing.length
      ? undefined
      : Math.min(...holdings.map((h) => h.asOf)),
  };
}
export async function portfolio(owner: string) {
  const id = settings(owner).analysisId as string | undefined;
  const raw: Row = id
    ? await manualSnapshot(owner, id)
    : await kernel(owner, 'portfolio');
  const scope = id ? 'assets:' + id : 'assets';
  if (!raw || !Array.isArray(raw.holdings)) throw Error('尚未连接只读持仓');
  const base = raw.baseCurrency;
  const total = Number.isFinite(raw.totalAssets) ? raw.totalAssets : null;
  const byCode = new Map<string, Row>();
  for (const h of raw.holdings) {
    const value =
      h.marketValueBase ??
      (base && h.currency === base ? h.marketValue : undefined);
    const s = String(h.symbol).toUpperCase();
    const prev = byCode.get(s);
    const v =
      Number.isFinite(value) && (!prev || prev.value != null)
        ? (prev?.value ?? 0) + value
        : null;
    byCode.set(s, {
      symbol: s,
      name: h.name,
      sector: h.sector || h.industry,
      value: v,
      weight: total > 0 && v != null ? (100 * v) / total : null,
      quantity:
        Number.isFinite(h.quantity) && (!prev || prev.quantity != null)
          ? (prev?.quantity ?? 0) + h.quantity
          : null,
      currency: h.currency,
      last: h.marketPrice,
    });
  }
  const rows = [...byCode.values()].sort(
    (a, b) => (b.value || 0) - (a.value || 0),
  );
  const at = raw.marketTime || raw.fetchedAt;
  if (total > 0 && base && at) {
    const stamp = new Date(timeMs(at)).toISOString().slice(0, 10);
    const v = get<Row>(owner, scope, stamp);
    if (!v || v.at < timeMs(at) || (v.at === timeMs(at) && v.total !== total))
      put(owner, scope, { at: timeMs(at), total, base }, stamp);
  }
  return {
    manual: !!id,
    name: id ? raw.name : '只读账户',
    missing: raw.missing || [],
    total,
    base,
    rows,
    at,
    cash: raw.cash,
    pnl: raw.totalPnL,
    today: raw.todayPnL,
    history: list(owner, scope, 366)
      .filter((x) => x.base === base)
      .sort((a, b) => a.at - b.at),
  };
}
export async function market(owner: string, args: Row) {
  const symbol = symbolOf(args.symbol),
    period = args.period === '1w' ? '1w' : '1d';
  const [q, b] = await Promise.allSettled([
    quote(owner, symbol),
    bars(owner, symbol, period),
  ]);
  return {
    symbol,
    quote: q.status === 'fulfilled' ? q.value : null,
    bars: b.status === 'fulfilled' ? b.value : [],
    error: b.status === 'rejected' ? b.reason.message : '',
    quoteIssue: q.status === 'rejected' ? q.reason.message : '',
  };
}
export async function library(owner: string, symbol: string) {
  const [runs, reports, theses, statement, news] = await Promise.allSettled([
    kernel(owner, 'runs'),
    kernel(owner, 'reports', { symbol }),
    kernel(owner, 'theses', { symbol }),
    finances(owner, symbol),
    kernel(owner, 'news', { symbol }),
  ]);
  const pick = (x: PromiseSettledResult<any>) =>
    x.status === 'fulfilled' ? x.value : [];
  return {
    symbol,
    runs: pick(runs)
      .filter((r: Row) => r.symbol === symbol)
      .slice(0, 12),
    reports: pick(reports).slice(0, 10),
    theses: pick(theses),
    statement: pick(statement),
    news: pick(news).slice(0, 12),
    issues: [runs, reports, theses, statement, news].flatMap((v, i) =>
      v.status === 'rejected'
        ? [
            ['研究任务', '报告', '投资逻辑', '财报', '新闻'][i] +
              ' · ' +
              v.reason.message,
          ]
        : [],
    ),
  };
}
export function storeThread(owner: string, thread: Row) {
  db().transaction(() => {
    put(owner, 'thread', thread, thread.id);
  })();
}
