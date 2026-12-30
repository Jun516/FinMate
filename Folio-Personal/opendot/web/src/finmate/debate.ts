import { asTime, company, pct, price } from './client';
import { demoMarket, demoPositions } from './demoMarket';

type Statement = {
  t: number;
  period?: string;
  revenue?: number;
  margin?: number;
  currency?: string;
};
export type ResearchFacts = {
  symbol: string;
  quote?: {
    price: number;
    move?: number | null;
    at?: number;
    provider?: string;
    stale?: boolean;
  };
  bars: { t: number; c: number }[];
  statement: Statement[];
  pe?: number;
  pb?: number;
  sources: string[];
  issues: string[];
};

export type DebateReport = {
  symbol: string;
  evidence: {
    symbol: string;
    demo: boolean;
    quote?: {
      price: number;
      move?: number | null;
      at?: number;
      stale: boolean;
    };
    pe?: number;
    pb?: number;
    closes: [string, number][];
    financials: Statement[];
  };
  judge?: {
    stance: 'up' | 'down' | 'observe';
    summary: string;
    risk: string;
    check: string;
  };
  name: string;
  generatedAt: number;
  demo: boolean;
  summary: string;
  bull: string[];
  bear: string[];
  challenge: string[];
  facts: { label: string; value: string; detail: string }[];
  indicators: {
    label: string;
    reason: string;
    draft: {
      symbol: string;
      metric: string;
      operator: string;
      threshold: number;
      hypothesis: string;
    };
  }[];
  sources: string[];
  issues: string[];
};

const DAY = 86_400_000;
const finite = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n);
const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);
const signed = (v: number) => (v > 0 ? '+' : '') + price(v);
const amount = (v: number, currency?: string) =>
  (Math.abs(v) >= 1e8 ? price(v / 1e8) + ' 亿' : price(v)) +
  ' ' +
  (currency || '原报表单位');
const isETF = (symbol: string) =>
  ['VOO.US', 'QQQ.US', 'SPY.US'].includes(symbol);

// Only this path may read the offline fixtures. An explicitly supplied but empty
// snapshot must never acquire a demo quote, valuation or holding.
function sample(symbol: string): ResearchFacts {
  const { quote, bars } = demoMarket(symbol);
  const seed = Math.round(quote.price * 100);
  const nvda = symbol === 'NVDA.US',
    etf = isETF(symbol);
  const currency: Record<string, string> = {
    US: 'USD',
    HK: 'HKD',
    SH: 'CNY',
    SZ: 'CNY',
    SG: 'SGD',
    JP: 'JPY',
  };
  const prior = nvda ? 350 : 50 + (seed % 860);
  const margin = nvda ? 74.5 : 25 + (seed % 380) / 10;
  const statement = etf
    ? []
    : [2025, 2026].map((year) => ({
        t: Date.UTC(year, 0, 31),
        period: 'Q4 ' + year,
        currency: currency[symbol.split('.').at(-1)!],
        revenue:
          (year === 2025
            ? prior
            : nvda
              ? 480
              : Math.round(prior * (0.86 + (seed % 50) / 100))) * 1e8,
        margin:
          year === 2025
            ? margin
            : nvda
              ? 72.4
              : margin + ((seed % 73) - 36) / 10,
      }));
  return {
    symbol,
    quote,
    bars,
    statement,
    pe: 12 + (seed % 365) / 10,
    pb: 1 + (seed % 130) / 10,
    sources: [
      'FinMate 离线演示行情 · 模拟收盘序列与报价',
      nvda
        ? 'FinMate-Web-Demo · studio/demo.js 的 FY25、FY26 第四季模拟财报'
        : '',
      etf
        ? '基金估值为模拟组合倍数。'
        : (nvda ? '估值' : '财务与估值') + '为按标的生成的模拟样例。',
    ],
    issues: ['全部数字均为演示样例，不能当作该证券的实际披露或行情。'],
  };
}

function comparable(latest: Statement, statements: Statement[]) {
  const quarter = /^Q([1-4])\s+(\d{4})$/i.exec(latest.period?.trim() || '');
  if (!quarter) return;
  const prior = 'Q' + quarter[1] + ' ' + (Number(quarter[2]) - 1);
  const matches = statements.filter(
    (row) =>
      row.period?.trim().toUpperCase() === prior &&
      Math.abs((latest.t - row.t) / DAY - 365) <= 22,
  );
  return matches.length === 1 ? matches[0] : undefined;
}

export function buildDebate(
  symbol: string,
  input?: ResearchFacts,
): DebateReport {
  const generatedAt = Date.now();
  const demo = input === undefined;
  const name = company(symbol);
  const etf = isETF(symbol);
  const snapshot: ResearchFacts = demo
    ? sample(symbol)
    : input.symbol === symbol
      ? input
      : {
          symbol,
          bars: [],
          statement: [],
          sources: [],
          issues: ['快照证券代码与研究标的不一致，已排除整份快照。'],
        };
  const { pe, pb } = snapshot;
  const sources = [...snapshot.sources];
  const issues = [...snapshot.issues];
  const bull: string[] = [],
    bear: string[] = [],
    challenge: string[] = [];
  const facts: DebateReport['facts'] = [],
    indicators: DebateReport['indicators'] = [];
  const fact = (label: string, value: string, detail: string) =>
    facts.push({ label, value, detail });
  const track = (
    metric: string,
    operator: string,
    threshold: number,
    label: string,
    reason: string,
    hypothesis: string,
  ) =>
    indicators.push({
      label,
      reason,
      draft: { symbol, metric, operator, threshold, hypothesis },
    });
  const validTime = (t: number) =>
    finite(t) && t > 0 && asTime(t) <= (demo ? 8.64e15 : generatedAt);
  const quote =
    snapshot.quote && finite(snapshot.quote.price) && snapshot.quote.price > 0
      ? snapshot.quote
      : undefined;
  const quoteTime =
    quote?.at && validTime(quote.at) ? asTime(quote.at) : undefined;
  const stale =
    !demo &&
    !!quote &&
    (quote.stale || (!!quoteTime && generatedAt - quoteTime > 4 * DAY));
  if (quote) {
    const when = quoteTime
      ? new Date(quoteTime).toISOString().replace('T', ' ').slice(0, 16) +
        ' UTC'
      : '时间未提供';
    fact(
      stale ? '过期报价' : '报价快照',
      price(quote.price),
      when + ' · 较前收 ' + pct(quote.move),
    );
    if (quote.provider) sources.push(quote.provider + ' · 报价 ' + when);
    if (stale) issues.push('报价已过期，仅作历史参考。');
    if (!quoteTime) issues.push('缺少有效报价时间，无法判断时效。');
  } else issues.push('没有有效报价，本报告未推断当前价格。');

  // The comparison uses only closes from one source, never a live intraday
  // quote as a substitute for the last close.
  const days = new Map<string, number>();
  for (const { t, c } of snapshot.bars)
    if (validTime(t) && finite(c) && c > 0) days.set(ymd(asTime(t)), c);
  const series = [...days].sort(([a], [b]) => a.localeCompare(b)).slice(-21);
  const n = series.length - 1;
  let movement = 2;
  let technical = '';
  if (n > 0) {
    const closes = series.map((row) => row[1]);
    const last = closes[n];
    const change = (last / closes[0] - 1) * 100;
    let peak = closes[0],
      drawdown = 0,
      abs = 0;
    for (let i = 1; i <= n; i++) {
      const v = closes[i];
      peak = Math.max(peak, v);
      drawdown = Math.min(drawdown, (v / peak - 1) * 100);
      abs += Math.abs(v / closes[i - 1] - 1) * 100;
    }
    if (n >= 5)
      movement = Math.min(99, Math.max(1, Math.ceil((20 * abs) / n) / 10));
    const start = series[0][0],
      end = series[n][0];
    fact('区间涨跌', pct(change), `${start} 至 ${end} · ${n + 1} 个收盘价`);
    fact(
      '收盘最大回撤',
      pct(drawdown),
      '收盘价相对区间内此前最高收盘价的最大跌幅',
    );
    sources.push(
      `日线收盘 · ${start} 至 ${end}，按原始序列计算，未另计分红及交易费用`,
    );
    technical = `${n} 个交易日涨跌 ${pct(change)}，最大回撤 ${pct(drawdown)}。`;
    const low = Math.min(...closes);
    bull.push(
      change > 0
        ? `收盘价从 ${price(closes[0])} 升至 ${price(last)}，区间上涨 ${price(change)}%。若后续盈利同步改善，涨幅才有基本面支撑。`
        : last > low
          ? `期末收盘较区间低点 ${price(low)} 回升 ${price((last / low - 1) * 100)}%，可继续检查反弹能否延续。`
          : `收盘仍在区间低点 ${price(low)}。看多假设需等待价格离开低点，当前尚无反弹证据。`,
    );
    bear.push(
      drawdown < 0
        ? `区间最大回撤为 ${pct(drawdown)}。从同样的跌幅回到前高需要上涨 ${price((-100 * drawdown) / (100 + drawdown))}%，只看首尾涨跌会漏掉这段风险。`
        : `这组收盘价没有出现回撤，但 ${n + 1} 个收盘价无法反映日内下探或更长周期的风险。`,
    );
    if (closes.length >= 20) {
      const ma = closes.slice(-20).reduce((s, c) => s + c, 0) / 20;
      const distance = (last / ma - 1) * 100;
      fact(
        '20 日均价',
        price(ma),
        `末日收盘 ${price(last)} · 与均线偏离 ${pct(distance)}`,
      );
      challenge.push(
        distance >= 0
          ? `空方问多方：收盘已到均线上方或附近，偏离 ${pct(distance)}。若重新跌到 ${price(ma)} 以下，支撑趋势的证据还剩什么？`
          : `多方问空方：收盘低于 20 日均线 ${price(-distance)}%。若随后收复 ${price(ma)}，还会把这段回撤视为趋势走弱吗？`,
      );
    }
  } else {
    issues.push('收盘数据不足两期，无法估计区间涨跌与最大回撤。');
    if (quote && !stale && finite(quote.move) && quote.move > -100) {
      technical = '快照较前收 ' + pct(quote.move) + '，单次报价不能确认趋势。';
      const prev = price(quote.price / (1 + quote.move / 100));
      fact('推算前收价', prev, '报价 ÷（1 + 涨跌幅），可能存在舍入误差。');
      bull.push(
        quote.move > 0
          ? '现价高于推算前收 ' +
              prev +
              '。若收盘仍高于该水平，日内强势将得到进一步验证。'
          : '当前未高于推算前收 ' +
              prev +
              '。若收盘能站上该水平，再检查买盘是否持续。',
      );
      bear.push(
        quote.move < 0
          ? '现价已低于推算前收 ' + prev + '。需核对下跌是否伴随盈利预期下调。'
          : '现有报价无法区分短期反弹与趋势改善。若收盘回落到 ' +
              prev +
              ' 以下，日内强势假设将减弱。',
      );
      challenge.push(
        '只有单次报价，缺少行业同期涨跌和成交量。双方如何排除整体市场波动的影响？',
      );
    }
  }
  if (n >= 1 && n < 19) issues.push('不足 20 个收盘价，均线未计算。');
  track(
    'move',
    'abs',
    movement,
    `单日绝对涨跌 ≥ ${movement}%`,
    n >= 5
      ? `参考 ${n} 个交易日绝对涨跌的均值，取两倍并向上取整至 0.1 个百分点，范围 1% 至 99%。`
      : '历史序列过短，暂用可调整的 2% 示例阈值。',
    '大幅波动时对照公司公告和市场表现，区分个股事件与市场共振。',
  );

  const statements = snapshot.statement
    .filter((r) => validTime(r.t))
    .map((r) => ({ ...r, t: asTime(r.t) }))
    .sort((a, b) => a.t - b.t);
  const latest = statements.at(-1);
  const prior = latest && comparable(latest, statements);
  let financial = '';
  if (latest && !etf) {
    const period = latest.period || ymd(latest.t);
    const rev = latest.revenue,
      margin = latest.margin;
    const growth =
      finite(rev) &&
      finite(prior?.revenue) &&
      prior.revenue > 0 &&
      latest.currency &&
      latest.currency === prior.currency
        ? (rev / prior.revenue - 1) * 100
        : undefined;
    const delta =
      finite(margin) &&
      margin <= 100 &&
      finite(prior?.margin) &&
      prior.margin <= 100
        ? margin - prior.margin
        : undefined;
    sources.push(
      `季度财务 · ${period}（${ymd(latest.t)}）` +
        (prior ? '，对照 ' + prior.period + '（' + ymd(prior.t) + '）' : ''),
    );
    if (!demo && generatedAt - latest.t > 190 * DAY)
      issues.push('最近财期结束已超过 190 天，需核实是否有更新财报。');
    fact(
      '季度营收',
      finite(rev) ? amount(rev, latest.currency) : '未提供',
      period +
        (finite(growth) && finite(prior?.revenue)
          ? ' · 同比 ' +
            pct(growth) +
            '，上年同期 ' +
            amount(prior.revenue, latest.currency)
          : ' · 同比待核'),
    );
    fact(
      '毛利率',
      finite(margin) && margin <= 100 ? price(margin) + '%' : '未提供',
      period +
        (finite(delta)
          ? ' · 同比 ' + signed(delta) + ' 个百分点'
          : ' · 同比待核'),
    );
    if (finite(growth)) {
      financial = '营收同比 ' + pct(growth) + '。';
      if (growth > 0)
        bull.push(
          `${period} 营收同比增长 ${price(growth)}%。若下一季仍保持增长，收入扩张的假设将得到进一步支持。`,
        );
      else
        bear.push(
          `${period} 营收同比 ${pct(growth)}，尚未形成增长。需核对销量变化和价格调整各自的影响。`,
        );
      track(
        'revenue',
        growth > 0 ? 'lte' : 'gt',
        0,
        growth > 0 ? '季度营收同比 ≤ 0%' : '季度营收同比 > 0%',
        '本期同比 ' + pct(growth) + '，以零增长作为复核线。',
        '检查收入扩张是否持续，核对上年同期基数及财报币种。',
      );
    } else
      issues.push('营收同比缺少可比数据，请核对同一财季、币种和正的同期基数。');
    if (finite(delta)) {
      financial += '毛利率同比 ' + signed(delta) + ' 个百分点。';
      if (delta >= 0)
        bull.push(
          `毛利率由 ${price(prior?.margin)}% 变为 ${price(margin)}%，同比未下降。每单位营收留存的毛利润至少保持稳定。`,
        );
      else
        bear.push(
          `毛利率由 ${price(prior?.margin)}% 降到 ${price(margin)}%。每 100 单位营收留下的毛利润较同期减少 ${price(-delta)} 单位。`,
        );
      const recovery = delta <= -2;
      track(
        'margin',
        recovery ? 'gte' : 'lte',
        recovery ? 0 : -2,
        recovery ? '毛利率同比 ≥ 0 个百分点' : '毛利率同比 ≤ −2 个百分点',
        '本期同比 ' +
          signed(delta) +
          ' 个百分点，' +
          (recovery ? '检查下期是否止跌。' : '观察盈利空间是否受压。'),
        '按上年同一财季复核毛利率，区分成本变化与产品结构变化。',
      );
    } else issues.push('缺少可比的季度毛利率，未计算同比百分点变化。');
    if (
      finite(growth) &&
      finite(delta) &&
      finite(margin) &&
      finite(prior?.margin) &&
      prior.margin > 0
    ) {
      const grossGrowth =
        (((1 + growth / 100) * margin) / prior.margin - 1) * 100;
      challenge.push(
        `${grossGrowth > 0 ? '多方问空方' : '空方问多方'}：以营收乘毛利率估算，毛利润同比 ${pct(grossGrowth)}。若将费用和现金回款纳入，盈利判断还能成立吗？`,
      );
    }
  } else if (!etf) {
    fact('季度财务', '未提供', '缺少可核实的营收与毛利率');
    issues.push('缺少可用季度财报，不能判断收入和盈利质量。');
  } else {
    fact('基金口径', 'ETF', '不以单家公司的营收或毛利率评价基金。');
    challenge.push(
      '空方问多方：若基金涨幅主要来自少数重仓股，分散风险的判断还能成立吗？需补充成分权重和跟踪误差。',
    );
  }
  fact(
    '市盈率 PE',
    finite(pe) ? price(pe) + ' 倍' : '未提供',
    finite(pe) && pe <= 0
      ? '倍数非正，不采用盈利敏感性推算。'
      : '需核对盈利口径及可比样本。',
  );
  fact(
    '市净率 PB',
    finite(pb) ? price(pb) + ' 倍' : '未提供',
    finite(pb) && pb <= 0
      ? '倍数非正，不做净资产敏感性推算。'
      : '需核对每股净资产及披露日期。',
  );
  const ratio =
    finite(pe) && pe > 0
      ? { metric: 'PE', value: pe, base: '每股盈利' }
      : finite(pb) && pb > 0
        ? { metric: 'PB', value: pb, base: '每股净资产' }
        : undefined;
  if (ratio) {
    const { metric, value, base } = ratio;
    bull.push(
      `保持价格不变，若${base}提高 10%，${metric} 将由 ${price(value)} 倍降至 ${price(value / 1.1)} 倍。这个情景依赖${base}改善。`,
    );
    bear.push(
      `同样保持价格不变，若${base}下降 10%，${metric} 会升至 ${price(value / 0.9)} 倍。盈利或账面价值走弱会推高估值倍数。`,
    );
    challenge.push(
      challenge.some((text) => text.startsWith('多方问空方'))
        ? '空方问多方：哪项历史记录支持 10% 的改善假设？还需比较同行和自身历史估值，不能单凭倍数下降认定价格偏低。'
        : '多方问空方：什么证据支持 10% 的下行情景？若经营数据并未恶化，单凭估值倍数就能断言价格偏高吗？',
    );
  } else issues.push('缺少可用的正 PE 或 PB，未估算估值敏感性。');
  if (demo) {
    const position = demoPositions.find((row) => row.symbol === symbol);
    if (position)
      fact(
        '演示仓位',
        price(position.weight) + '%',
        `仅此标的下跌 10% 时，样例组合净值变化 ${pct(-position.weight / 10)}。`,
      );
  }
  if (!bull.length)
    bull.push(
      '暂缺足够的正面证据。需要后续收盘回升或可比财季的盈利改善来验证。',
    );
  if (!bear.length)
    bear.push(
      '下行风险尚无法量化。补齐历史价格与可比财务数据后再判断，缺失不代表没有风险。',
    );
  if (!challenge.length)
    challenge.push(
      '双方都需要验证数据覆盖和时间范围。当前证据能否排除单日异动或财报基数效应？',
    );
  if (indicators.length < 2)
    track(
      'news',
      'gte',
      1,
      '新增相关新闻 ≥ 1 条',
      '先核对原始公告，再评估价格变化。',
      '补充事件证据，核对公告时间与行情变化是否吻合。',
    );
  const summary =
    (demo ? '模拟样例 · ' : '') +
    name +
    ' · ' +
    (financial + technical ||
      (ratio
        ? '仅可进行估值情景测算，缺少趋势与盈利验证。'
        : '信息不足，暂无法判断趋势和财务变化。'));
  return {
    symbol,
    name,
    generatedAt,
    demo,
    evidence: {
      symbol,
      demo,
      quote: quote && {
        price: quote.price,
        move: quote.move,
        at: quoteTime,
        stale: !!stale,
      },
      pe: finite(pe) ? pe : undefined,
      pb: finite(pb) ? pb : undefined,
      closes: series,
      financials: etf
        ? []
        : statements
            .slice(-8)
            .map(({ t, period, margin, revenue, currency }) => ({
              t,
              period:
                period && /^Q[1-4] \d{4}$/.test(period) ? period : undefined,
              currency:
                currency && /^[A-Z]{3}$/.test(currency) ? currency : undefined,
              margin: finite(margin) ? margin : undefined,
              revenue: finite(revenue) ? revenue : undefined,
            })),
    },
    summary,
    bull,
    bear,
    challenge,
    facts,
    indicators,
    sources: [...new Set(sources.filter(Boolean))],
    issues: [...new Set(issues.filter(Boolean))],
  };
}

export const stanceLabels = { up: '偏多', down: '偏空', observe: '继续观察' };
export const analysisSource = (report: DebateReport) =>
  report.judge ? '真实模型 · 三轮辩论' : '本地规则';
