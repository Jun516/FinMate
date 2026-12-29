import { company, short, type Data } from './client';
import { demoMarket, demoPositions } from './demoMarket';
import type { Trade } from './trade-csv';
import type { WealthHolding } from './Allocation';

export type Balance = { t: number; c: number };
export type WealthBook = {
  base: string;
  total: number | null;
  holdings: WealthHolding[];
  history: Balance[];
  trades: Trade[];
  note: string;
  issue?: string;
  activity?: {
    fees: number;
    income: number;
    net: number | null;
    count: number;
  };
};
const sectors: Record<string, string> = {
  NVDA: '半导体',
  AMD: '半导体',
  AAPL: '消费电子',
  MSFT: '软件',
  VOO: '宽基 ETF',
  QQQ: '宽基 ETF',
  TSLA: '汽车',
  '00700.HK': '互联网',
  '600519.SH': '食品饮料',
  CASH: '现金',
};

function holding(
  symbol: string,
  value: number,
  qty?: number,
  currency = 'USD',
): WealthHolding {
  const name =
    symbol === 'CASH'
      ? '现金'
      : company(symbol.includes('.') ? symbol : symbol + '.US');
  return {
    symbol,
    value,
    currency,
    qty,
    name,
    sector: sectors[short(symbol)] || '未分类',
  };
}
export function demoBook(): WealthBook {
  const total = 128640;
  const assets = demoPositions.map((p) => {
    const bars = demoMarket(p.symbol).bars.slice(-262);
    const value = (total * p.weight) / 100;
    const qty = value / p.close;
    return { bars, row: holding(p.symbol, value, qty) };
  });
  const cash = total * 0.152;
  return {
    base: 'USD',
    total,
    holdings: [...assets.map((a) => a.row), holding('CASH', cash)],
    history: assets[0].bars.map(({ t }, i) => ({
      t,
      c: assets.reduce((sum, a) => sum + a.row.qty! * a.bars[i].c, cash),
    })),
    trades: assets.map(({ bars, row }) => ({
      Date: new Date(bars[0].t).toISOString().slice(0, 10),
      Code: short(row.symbol),
      DataSource: 'MANUAL',
      Currency: 'USD',
      Price: bars[0].c,
      Quantity: row.qty!,
      Action: 'BUY',
      Fee: 0,
      Note: 'FinMate 演示组合期初建仓',
    })),
    note: '演示数据 · 5 只标的与现金，按期初买入后持有计算。基准同为模拟行情，不计分红及税费。',
  };
}

export function paperBook(account: Data): WealthBook {
  const trades = account.orders
    .filter((o: Data) => o.status === 'filled')
    .reverse()
    .map(
      (o: Data): Trade => ({
        Date: new Date(o.filledAt).toISOString(),
        Code: short(o.symbol),
        DataSource: 'MANUAL',
        Currency: 'USD',
        Price: o.price,
        Quantity: o.qty,
        Action: o.side === 'buy' ? 'BUY' : 'SELL',
        Fee: 0,
        Note: o.reason || '',
      }),
    );
  return {
    base: 'USD',
    total: account.equity,
    trades,
    holdings: [
      ...account.positions.map((p: Data) => holding(p.symbol, p.value, p.qty)),
      holding('CASH', account.cash),
    ],
    history: account.ledger.map((p: Data) => ({ t: p.at, c: p.equity })),
    note:
      (account.mode === 'replay' ? '历史回放' : '模拟账户') +
      ' · 按已记录的每日权益快照计算，含冻结现金。导出仅含成交记录。',
  };
}

export function snapshotBook(p: Data): WealthBook {
  const holdings = p.rows.map((r: Data) => {
    const row = holding(r.symbol, r.value, r.quantity, r.currency || p.base);
    return { ...row, name: r.name || row.name, sector: r.sector || row.sector };
  });
  const missing = holdings.some(
    (r: WealthHolding) => !Number.isFinite(r.value),
  );
  const remainder =
    p.total -
    holdings.reduce((sum: number, r: WealthHolding) => sum + r.value, 0);
  const issue =
    missing || !Number.isFinite(p.total) || !p.base
      ? '持仓报价、汇率或总资产不完整，暂不计算配置比例。'
      : remainder < -0.01 || holdings.some((r: WealthHolding) => r.value < 0)
        ? '持仓含负余额或杠杆，暂不计算再平衡。'
        : undefined;
  if (!issue && remainder > 0.005)
    holdings.push(holding('CASH', remainder, undefined, p.base));
  return {
    base: p.base,
    total: p.total,
    holdings,
    issue,
    trades: [],
    history: p.history.map((v: Data) => ({ t: v.at, c: v.total })),
    note:
      p.name +
      ' · 账户快照含出入金，反映资产变动。现金按总额减去已折算持仓估算，快照不含交易流水。',
  };
}

export function csvBook(trades: Trade[], base: string): WealthBook {
  const rows = trades
    .filter((x) => x.Currency === base)
    .sort((a, b) => Date.parse(a.Date) - Date.parse(b.Date));
  const lots = new Map<string, { qty: number; last: number }>();
  let income = 0,
    fees = 0,
    flows = 0,
    shortSale = false;
  for (const trade of rows) {
    const { Action, Fee, Price, Quantity, Code } = trade;
    fees += Fee;
    if (Action === 'FEE') continue;
    if (Action === 'DIVIDEND' || Action === 'INTEREST') {
      income += Price * Quantity;
      continue;
    }
    const lot = lots.get(Code) || { qty: 0, last: Price };
    const qty = Action === 'BUY' ? Quantity : -Quantity;
    flows += qty * Price;
    const remaining = lot.qty + qty;
    lot.qty =
      Math.abs(remaining) < Number.EPSILON * 8 * Math.max(lot.qty, Quantity)
        ? 0
        : remaining;
    if (lot.qty < 0) shortSale = true;
    lot.last = Price;
    lots.set(Code, lot);
  }
  const holdings = [...lots]
    .filter(([, v]) => v.qty > 0)
    .map(([s, v]) => holding(s, v.qty * v.last, v.qty, base));
  const total = holdings.reduce((sum, r) => sum + r.value, 0);
  const issue = shortSale
    ? '存在卖出数量超过已有持仓的记录，请补全期初买入流水后再分析。'
    : lots.has('CASH')
      ? 'CASH 是现金保留代码，暂不支持同名证券的配置分析。'
      : !total
        ? '当前币种暂无可估值的持仓。'
        : undefined;
  return {
    base,
    holdings,
    trades,
    history: [],
    issue,
    total: shortSale ? null : total,
    activity: {
      fees,
      income,
      net: shortSale ? null : total - flows + income - fees,
      count: rows.length,
    },
    note: '仅保存在本浏览器。按币种独立核算，以各标的最近成交价估值，不含现金。缺少每日净值，暂不计算收益曲线与回撤。导出包含所有币种。',
  };
}

const day = 86400000;
function daily(series: Balance[]) {
  const values = new Map<number, number>();
  for (const { t, c } of series) {
    if (Number.isFinite(t) && Number.isFinite(c) && c >= 0)
      values.set(Math.floor(t / day) * day, c);
  }
  return [...values].sort((a, b) => a[0] - b[0]).map(([t, c]) => ({ t, c }));
}

export function performance(
  history: Balance[],
  benchmark: Balance[],
  days: number,
) {
  const all = daily(history);
  const end = all.at(-1)?.t ?? 0;
  const period = all.filter((x) => !days || x.t >= end - days * day);
  const index = new Map(
    daily(benchmark)
      .filter((x) => x.c > 0)
      .map((x) => [x.t, x.c]),
  );
  const common = period.filter((x) => index.has(x.t));
  // Compare like for like, without extrapolating either curve. Preserve intermediate
  // portfolio observations when the benchmark exchange was closed.
  const same = common.length >= 2;
  const samples = same
    ? period.filter((x) => x.t >= common[0].t && x.t <= common.at(-1)!.t)
    : period;
  const initial = samples[0]?.c;
  if (samples.length < 2 || !initial) return null;
  let peak = initial,
    drawdown = 0;
  const portfolio = samples.map(({ t, c }) => {
    peak = Math.max(peak, c);
    drawdown = Math.min(drawdown, 100 * (c / peak - 1));
    return { t, c: 100 * (c / initial - 1) };
  });
  const comparison = same
    ? common.map(({ t }) => ({
        t,
        c: 100 * (index.get(t)! / index.get(common[0].t)! - 1),
      }))
    : [];
  const gain = portfolio.at(-1)!.c;
  const relative = comparison.length ? gain - comparison.at(-1)!.c : undefined;
  return {
    portfolio,
    comparison,
    gain,
    relative,
    drawdown,
    aligned: samples.length !== period.length,
  };
}
