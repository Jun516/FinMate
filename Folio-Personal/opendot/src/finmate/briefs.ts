import { eventCalendar } from './calendar.js';
import { quote } from './finance.js';
import { personal } from './kernel.js';
import { accountView } from './paper.js';
import { settings, type Row } from './store.js';
import { pendingTheses } from './theses.js';

export type BriefMode = 'morning' | 'close';

const signed = new Intl.NumberFormat('zh-CN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
});

function paperSummary(
  owner: string,
  timeZone: string,
  mode: BriefMode,
  date: string,
) {
  const { positions, orders } = accountView(owner);
  const realized = orders.reduce((sum, o) => sum + (o.pnl ?? 0), 0);
  const floating = positions.reduce((sum, p) => sum + p.pnl, 0);
  const mark = positions.length
    ? new Intl.DateTimeFormat('sv-SE', {
        timeZone,
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(Math.min(...positions.map((p) => p.at)))
    : null;
  const dates = new Intl.DateTimeFormat('sv-SE', { timeZone });
  const fills = orders.filter(
    (o) => o.filledAt && dates.format(o.filledAt) === date,
  );
  const realizedToday = fills.reduce((sum, o) => sum + (o.pnl ?? 0), 0);
  return [
    '模拟盘 · 累计盈亏 ' + signed.format(realized + floating) + ' USD',
    mode === 'close'
      ? '今日成交 ' +
        fills.length +
        ' 笔 · 今日已实现 ' +
        signed.format(realizedToday) +
        ' USD'
      : '当前持仓 ' +
        positions.length +
        ' 只 · 待成交 ' +
        orders.filter((o) => o.status === 'pending').length +
        ' 笔',
    '已实现 ' + signed.format(realized) + ' · 浮动 ' + signed.format(floating),
    mark ? '最早持仓报价 ' + mark : '当前空仓',
  ].join('\n');
}

export async function buildBrief(
  owner: string,
  mode: BriefMode,
  timezone?: string,
  snapshot?: Row,
) {
  const cfg = settings(owner),
    timeZone = timezone ?? cfg.timezone,
    watch: string[] = cfg.watch;
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone }).format(
    Date.now(),
  );
  const [s, values, calendar] = await Promise.all([
    snapshot ?? personal(owner),
    Promise.allSettled(watch.map((symbol) => quote(owner, symbol))),
    eventCalendar(owner, timeZone).catch(() => null),
  ]);
  const quotes: Row[] = values.map((v, i) =>
    v.status === 'fulfilled'
      ? v.value
      : { symbol: watch[i], price: null, move: null },
  );
  const active = s.rules.filter((r: Row) => r.status === 'active').length;
  const review = s.reviews.filter((r: Row) => r.state === 'open').length;
  const heading =
    (mode === 'morning' ? '每日晨报' : '盘后复盘') +
    ' · ' +
    date +
    ' · ' +
    timeZone;
  const moves = quotes.map((q) => {
    if (q.price == null) return q.symbol + ' 暂无报价';
    const change = Number.isFinite(q.move)
      ? signed.format(q.move) + '%'
      : '涨跌待补';
    return (
      q.symbol +
      ' ' +
      q.price.toFixed(2) +
      '  ' +
      change +
      (q.stale ? '（过期）' : '')
    );
  });
  const watchBlock = ['自选涨跌 · ' + watch.length + ' 项', ...moves].join(
    '\n',
  );
  const pending = pendingTheses(owner);
  const progress =
    '跟踪中 ' +
    active +
    ' 项计划 · 待验证判断 ' +
    pending.length +
    ' 条 · 待复核 ' +
    review +
    ' 项';
  const tracking = [
    progress,
    ...pending
      .slice(0, 3)
      .map(
        (row) =>
          row.symbol +
          (row.direction === 'up' ? ' 看多' : ' 看空') +
          (row.initial ? '' : ' · 等待初始报价'),
      ),
  ].join('\n');
  const events = calendar?.events.filter((e) => e.date >= date) ?? [];
  function focus(onlyWatch: boolean) {
    if (mode === 'morning') {
      const first = events.find((e) => !onlyWatch || watch.includes(e.symbol));
      const next = first
        ? (calendar?.demo ? '演示事件 ' : '最近事件 ') +
          first.date +
          ' ' +
          first.symbol +
          (first.kind === 'earnings' ? ' 财报' : ' 除息')
        : '暂未获取到近期事件';
      return '晨间待办 · ' + review + ' 项待复核 · ' + next;
    }
    const available = quotes.filter((q) => Number.isFinite(q.move) && !q.stale);
    const rising = available.filter((q) => q.move > 0).length;
    const falling = available.filter((q) => q.move < 0).length;
    return available.length
      ? '自选回顾 · 上涨 ' +
          rising +
          ' · 下跌 ' +
          falling +
          ' · 持平 ' +
          (available.length - rising - falling) +
          ' · 缺数或过期 ' +
          (watch.length - available.length)
      : '自选回顾 · 暂无可用涨跌数据';
  }
  function upcoming(onlyWatch: boolean) {
    const rows = events
      .filter((e) => !onlyWatch || watch.includes(e.symbol))
      .slice(0, 5);
    const source = calendar?.demo
      ? ' · 演示日期，仅供体验'
      : calendar?.issues.length
        ? ' · 数据不全'
        : '';
    return [
      (onlyWatch ? '自选事件' : '近期事件') + source,
      ...rows.map(
        (e) =>
          e.date + ' ' + e.symbol + (e.kind === 'earnings' ? ' 财报' : ' 除息'),
      ),
      ...(rows.length
        ? []
        : [
            !calendar || calendar.issues.length
              ? '日历数据暂缺'
              : '近期暂无事件',
          ]),
    ].join('\n');
  }
  const paper = paperSummary(owner, timeZone, mode, date);
  const blocks =
    mode === 'morning'
      ? [watchBlock, upcoming(false), tracking, paper]
      : [paper, tracking, watchBlock, upcoming(false)];
  return {
    quotes,
    text: [heading, focus(false), ...blocks].join('\n\n'),
    // Existing subscriptions do not authorize sending held symbols or P&L.
    publicText: [
      heading,
      focus(true),
      watchBlock,
      upcoming(true),
      progress,
    ].join('\n\n'),
  };
}
