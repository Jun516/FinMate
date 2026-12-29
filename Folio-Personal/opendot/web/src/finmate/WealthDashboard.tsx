import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Database, Landmark, Wallet, Trash2 } from 'lucide-react';
import { Allocation } from './Allocation';
import {
  Empty,
  Tabs,
  pct,
  price,
  tone,
  useMate,
  useRead,
  type Data,
} from './client';
import { demoMarket } from './demoMarket';
import { ReturnsChart } from './ReturnsChart';
import { TradeCsv } from './TradeCsv';
import { useTradeBook } from './useTradeBook';
import {
  csvBook,
  demoBook,
  paperBook,
  performance,
  snapshotBook,
  type WealthBook,
} from './wealth';

const sources = {
  paper: '模拟账户',
  replay: '历史回放',
  account: '持仓账户',
  csv: 'CSV 组合',
  demo: '演示组合',
};
type Source = keyof typeof sources;
const benchmarks = [
  { symbol: 'VOO.US', label: '标普 500 · VOO' },
  { symbol: 'QQQ.US', label: '纳斯达克 100 · QQQ' },
];
const ranges = [31, 93, 183, 366, 0];

function Plan({ book, storageKey }: { book: WealthBook; storageKey: string }) {
  const { notice } = useMate();
  type Targets = Record<string, number> | null;
  const [targets, setTargets] = useState<Targets>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey) || 'null');
      return raw &&
        typeof raw === 'object' &&
        !Array.isArray(raw) &&
        Object.values(raw).every(
          (x) => typeof x === 'number' && x >= 0 && x <= 100,
        )
        ? raw
        : null;
    } catch {
      return null;
    }
  });
  const onSave = (value: Targets) => {
    setTargets(value);
    try {
      if (value) localStorage.setItem(storageKey, JSON.stringify(value));
      else localStorage.removeItem(storageKey);
      notice(value ? '目标权重已保存到本机' : '已清除当前目标');
    } catch {
      notice('浏览器存储不可用，目标调整仅在当前页面有效');
    }
  };
  if (book.issue)
    return (
      <section className="block pad">
        <Empty>{book.issue}</Empty>
      </section>
    );
  return (
    <Allocation
      rows={book.holdings}
      base={book.base}
      targets={targets}
      onSave={onSave}
    />
  );
}

function Stat({
  label,
  value,
  sub,
  change,
}: {
  label: string;
  value: string;
  sub: string;
  change?: number;
}) {
  return (
    <div className="wmStat block">
      <span>{label}</span>
      <strong className={'num ' + (change == null ? '' : tone(change))}>
        {value}
      </strong>
      <small>{sub}</small>
    </div>
  );
}

function Overview({ book, source }: { book: WealthBook; source: Source }) {
  const { zen, dark, go } = useMate();
  const [benchmark, select] = useState(0);
  const [range, setRange] = useState(3);
  const { symbol, label } = benchmarks[benchmark];
  const canCompare =
    source !== 'csv' && book.history.length > 1 && book.base === 'USD';
  const index = useRead(
    'benchmark',
    { symbol, replay: source === 'replay' },
    canCompare && source !== 'demo',
  );
  const series = canCompare
    ? source === 'demo'
      ? demoMarket(symbol).bars
      : index.data
    : undefined;
  const result = performance(book.history, series ?? [], ranges[range]);
  const money = (v: unknown) => (zen ? '••••' : price(v));
  const activity = book.activity;
  const account = source === 'account';
  const relative = result?.relative;
  const hasIndex = relative != null;
  const assetLabel = account ? '资产变动率' : '累计收益率';
  const note =
    book.base !== 'USD'
      ? '暂仅对美元组合比较美元基准。'
      : !series && !index.error
        ? '正在读取基准行情…'
        : !hasIndex
          ? '缺少同期基准价格，暂只显示组合曲线。'
          : '基准使用跟踪指数的 ETF 收盘价，不含分红。' +
            (result?.aligned ? '已按共同交易日截取起止日期。' : '');
  return (
    <>
      <section className="wmStats" aria-label="收益与风险摘要">
        <Stat
          label={(activity ? '持仓参考市值' : '总资产') + ' · ' + book.base}
          value={money(book.total)}
          sub={
            sources[source] +
            ' · ' +
            book.holdings.filter((x) => x.symbol !== 'CASH' && x.value > 0)
              .length +
            ' 只持仓'
          }
        />
        {activity ? (
          <>
            <Stat
              label="参考净盈亏"
              value={money(activity.net)}
              sub="按最近成交价，含费用与分配"
            />
            <Stat
              label="股息与利息"
              value={money(activity.income)}
              sub="按单价 × 数量统计"
            />
            <Stat
              label="交易费用"
              value={money(activity.fees)}
              sub={activity.count + ' 笔本币流水'}
            />
          </>
        ) : (
          <>
            <Stat
              label={assetLabel}
              value={pct(result?.gain)}
              change={result?.gain}
              sub={account ? '含出入金影响' : '相对区间首个快照'}
            />
            <Stat
              label="相对基准"
              value={
                relative == null
                  ? '—'
                  : (relative > 0 ? '+' : '') + price(relative) + ' pp'
              }
              change={relative}
              sub={label + ' · 百分点'}
            />
            <Stat
              label="最大回撤"
              value={pct(result?.drawdown)}
              change={result?.drawdown}
              sub="区间内从峰值到谷底"
            />
          </>
        )}
      </section>
      {!activity && (
        <section className="block wmReturn">
          <div className="wmFlex">
            <h2 className="title">{account ? '资产变动' : '收益走势'}</h2>
            <label className="wmSelect">
              基准
              <select
                value={benchmark}
                onChange={(e) => select(+e.target.value)}
                aria-label="基准指数"
              >
                {benchmarks.map((b, i) => (
                  <option key={b.symbol} value={i}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
            <Tabs
              options={['1M', '3M', '6M', '1Y', '全部']}
              value={range}
              on={setRange}
            />
          </div>
          {result ? (
            <>
              <ReturnsChart
                portfolio={result.portfolio}
                comparison={result.comparison}
                label={sources[source]}
                benchmark={label}
                dark={dark}
              />
              <p className="wmNote">{note}</p>
            </>
          ) : (
            <div className="wmNoHistory">
              <Landmark size={24} />
              <b>需要两个不同日期的有效资产快照</b>
              <span>可扩大时间范围，或选择「演示组合」体验完整曲线。</span>
              {source === 'paper' && (
                <button onClick={() => go('market')}>前往模拟交易 →</button>
              )}
            </div>
          )}
        </section>
      )}
    </>
  );
}

export function WealthDashboard({
  portfolio,
  issue,
}: {
  portfolio?: Data;
  issue?: string;
}) {
  const { state, open, notice } = useMate();
  const csv = useTradeBook(state.ownerId);
  const [params, setParams] = useSearchParams();
  const id = params.get('book');
  const choice = id && Object.hasOwn(sources, id) ? (id as Source) : undefined;
  const choose = (book: Source) => setParams({ book }, { replace: true });
  const [currency, setCurrency] = useState('');
  const currencies = useMemo(
    () => [...new Set(csv.trades.map((x) => x.Currency))],
    [csv.trades],
  );
  const base = currencies.includes(currency) ? currency : currencies[0];
  const replay = !!state.replay?.symbols.length;
  const activePaper =
    state.paper?.orders.length || state.paper?.ledger.length > 1;
  const source: Source =
    choice ??
    (activePaper
      ? 'paper'
      : csv.trades.length
        ? 'csv'
        : portfolio?.total > 0 && portfolio?.rows.length
          ? 'account'
          : replay
            ? 'replay'
            : 'demo');
  const book = useMemo(() => {
    switch (source) {
      case 'demo':
        return demoBook();
      case 'paper':
        return paperBook(state.paper);
      case 'replay':
        return replay ? paperBook(state.replay) : null;
      case 'account':
        return portfolio ? snapshotBook(portfolio) : null;
      case 'csv':
        return base ? csvBook(csv.trades, base) : null;
    }
  }, [source, state.paper, state.replay, replay, portfolio, csv.trades, base]);
  const key = JSON.stringify([
    'finmate.targets.v1',
    state.ownerId,
    source,
    source === 'account' ? state.settings.analysisId : null,
    book?.base,
  ]);
  const reset = async () => {
    if (
      !window.confirm(
        '清空本机当前账号全部币种的 CSV 流水？此操作无法撤销，建议先导出备份。',
      )
    )
      return;
    try {
      await csv.clear();
      notice('本地 CSV 组合已清空');
    } catch (e) {
      notice((e as Error).message);
    }
  };
  return (
    <div className="wmBoard">
      <section className="wmPanel">
        <div className="wmFlex">
          <label className="wmSelect wmSource">
            {source === 'demo' ? <Database size={17} /> : <Wallet size={17} />}
            <select
              aria-label="财富看板组合来源"
              value={source}
              onChange={(e) => choose(e.target.value as Source)}
            >
              {(Object.keys(sources) as Source[]).map((k) => (
                <option value={k} key={k} disabled={k === 'replay' && !replay}>
                  {sources[k]}
                </option>
              ))}
            </select>
          </label>
          {source === 'csv' && base && (
            <>
              <label className="wmSelect">
                币种
                <select
                  aria-label="CSV 核算币种"
                  value={base}
                  onChange={(e) => setCurrency(e.target.value)}
                >
                  {currencies.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="wmClear"
                type="button"
                onClick={() => void reset()}
              >
                <Trash2 size={14} />
                清空流水
              </button>
            </>
          )}
          <TradeCsv
            label={sources[source]}
            trades={book?.trades ?? []}
            existing={csv.trades}
            onImport={async (rows) => {
              await csv.append(rows);
              setCurrency(rows[0].Currency);
              choose('csv');
            }}
          />
        </div>
        {book && <p className="wmNote">{book.note}</p>}
        {csv.error && <p className="wmNote neg">{csv.error}</p>}
      </section>
      {book ? (
        <>
          <Overview book={book} source={source} />
          <Plan book={book} storageKey={key} key={key} />
        </>
      ) : (
        <section className="block pad">
          <Empty>
            {source === 'csv'
              ? csv.error ||
                (csv.ready
                  ? '尚无交易流水，请选择「导入 CSV」预览文件。'
                  : '正在读取本地交易流水…')
              : source === 'replay'
                ? '请在行情交易中开启历史回放。'
                : issue || '正在读取持仓…'}
            {source === 'account' && (
              <button
                type="button"
                className="linebtn"
                onClick={() => open('accounts')}
              >
                选择持仓账户
              </button>
            )}
          </Empty>
        </section>
      )}
    </div>
  );
}
