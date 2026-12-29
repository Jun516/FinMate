import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Btn,
  Tabs,
  Title,
  Field,
  Empty,
  Logo,
  price,
  pct,
  tone,
  date,
  company,
  short,
  useMate,
  useRead,
  type Data,
} from './client';
import { SymbolPicker } from './Workspace';
import { Candles } from './Charts';
import { ReturnsChart } from './ReturnsChart';
import { demoMarket } from './demoMarket';

const masked = '••••';
function Ticket({
  quote,
  book,
  symbol,
  mode,
}: {
  quote?: Data;
  book: Data;
  symbol: string;
  mode: string;
}) {
  const { state, open, run, busy, zen } = useMate(),
    draft =
      state.order?.symbol === symbol && mode === 'paper' ? state.order : null;
  const [side, dir] = useState(draft?.side === 'sell' ? 1 : 0),
    [kind, type] = useState(0),
    [qty, size] = useState(String(draft?.qty || 10)),
    [limit, change] = useState(''),
    [reason, note] = useState('');
  const available =
    book.positions.find((v: Data) => v.symbol === symbol)?.available || 0;
  const p = kind ? Number(limit) : quote?.price,
    amount = p * Number(qty);
  const problem = !symbol.endsWith('.US')
    ? '美元模拟账户仅支持美股'
    : !quote || quote.stale
      ? '需要有效报价'
      : !(p > 0) || (kind && Math.round(p * 100) / 100 !== p)
        ? '请填写有效限价'
        : !Number.isInteger(+qty) || Number(qty) < 1
          ? '请填写正整数股数'
          : side
            ? Number(qty) > available
              ? '可卖数量不足'
              : ''
            : Math.round(amount * 100) > Math.round(book.available * 100)
              ? '可用资金不足'
              : '';
  const preview = async () => {
    if (problem) return;
    const args = {
      side: side ? 'sell' : 'buy',
      qty: +qty,
      mode,
      symbol,
      limit: kind ? p : 0,
      reason,
    };
    const result = await run('preview', args);
    if (result) open('confirmTrade', { ...args, ...result });
  };
  if (zen)
    return (
      <section className="block ticket">
        <Title>模拟委托</Title>
        <p className="muted s14">
          隐私模式已隐藏账户资金、价格和数量。关闭顶栏隐私模式后可继续填写委托。
        </p>
      </section>
    );
  return (
    <section className="block ticket stack">
      <Title extra={<span className="badge gray">{short(symbol)}</span>}>
        模拟委托
      </Title>
      <div className="sp s14 muted">
        可用资金<b className="num">{'$' + price(book.available)}</b>
      </div>
      <div className="sp s14 muted">
        可卖数量<b>{available} 股</b>
      </div>
      <div className={'side' + side}>
        <Tabs options={['买入', '卖出']} value={side} on={dir} />
      </div>
      <div className="sp s14">
        委托方式
        <Tabs
          options={['市价', '限价']}
          value={kind}
          on={(v) => {
            type(v);
            change(String(quote?.price ?? ''));
          }}
        />
      </div>
      <label className="fieldK">
        委托价格
        <span>
          <input
            type="number"
            min=".01"
            step=".01"
            disabled={!kind}
            value={kind ? limit : (quote?.price ?? '')}
            onChange={(e) => change(e.target.value)}
          />
          USD
        </span>
      </label>
      <label className="fieldK">
        委托数量
        <span>
          <input
            type="number"
            min="1"
            value={qty}
            onChange={(e) => size(e.target.value)}
          />
          股
        </span>
      </label>
      <div className="quickLots row">
        {[25, 50, 75, 100].map((i) => (
          <button
            key={i}
            onClick={() =>
              size(
                String(
                  Math.floor(
                    ((side
                      ? available
                      : p > 0
                        ? Math.min(100000, Math.floor(book.available / p))
                        : 0) *
                      i) /
                      100,
                  ),
                ),
              )
            }
          >
            {i}%
          </button>
        ))}
      </div>
      <input
        className="fieldK"
        maxLength={500}
        placeholder="记录本次交易理由（选填）"
        value={reason}
        onChange={(e) => note(e.target.value)}
      />
      <div className="sp">
        预计金额<b className="num s18">{'$' + price(amount)}</b>
      </div>
      <Btn
        kind={'action submitK ' + (side ? 'sell' : '')}
        disabled={!!problem || busy}
        on={preview}
      >
        模拟{side ? '卖出' : '买入'} {short(symbol)}
      </Btn>
      <small className={'center ' + (problem ? 'neg' : 'muted')}>
        {problem || '仅使用虚拟资金 · 不会真实下单'}
      </small>
    </section>
  );
}
const status: Data = {
  pending: '挂单中',
  filled: '已成交',
  expired: '已到期',
  cancelled: '已撤单',
};
function Ledger({
  book,
  mode,
  onPick,
}: {
  book: Data;
  mode: string;
  onPick: (s: string) => void;
}) {
  const { go, question, open, run, zen, dark } = useMate(),
    [tab, set] = useState(0);
  const orders = book.orders.filter(
    (o: Data) => tab === 2 || o.status === 'pending',
  );
  const values = [
    ['总资产', book.equity],
    ['现金余额', book.cash],
    ['持仓市值', book.value],
    ['累计盈亏', book.equity - 100000],
    ['累计收益率', book.equity / 1000 - 100],
  ];
  return (
    <section className="block ledger">
      <div className="row ledgerTop">
        <h2 className="title">{mode === 'paper' ? '模拟账户' : '回放账户'}</h2>
        <span className="badge gray">独立资金 · USD</span>
        <Link className="plain sm" to={'/finmate/portfolio?book=' + mode}>
          财富看板 ↗
        </Link>
        <div className="row push">
          <Btn
            icon="Sparkles"
            on={() =>
              question(mode === 'paper' ? '模拟账户复盘' : '历史回放账户复盘')
            }
          >
            复盘模拟账户
          </Btn>
          <Btn
            icon="RefreshCw"
            title="重置账户"
            on={() => open('reset', { mode })}
          />
        </div>
      </div>
      <div className="accountVals">
        {values.map(([k, v], i) => (
          <div key={k}>
            <small>{k}</small>
            <b className={'num ' + (i > 2 ? tone(v) : '')}>
              {i === 4 ? pct(v) : zen ? masked : '$' + price(v)}
            </b>
          </div>
        ))}
      </div>
      <div className="sp">
        <Tabs
          options={[
            '持仓 ' + book.positions.length,
            '挂单 ' + book.pending,
            '委托',
            '复盘',
          ]}
          value={tab}
          on={set}
        />
        <Btn icon="Bell" on={() => go('channels')}>
          成交推送
        </Btn>
      </div>
      <div className="bookTable">
        {tab === 0 ? (
          book.positions.length ? (
            book.positions.map((r: Data) => (
              <div key={r.symbol} className="bookRow">
                <button className="row" onClick={() => onPick(r.symbol)}>
                  <Logo s={r.symbol} />
                  {r.symbol}
                </button>
                <span>
                  {zen ? masked : r.qty} 股 · 可卖 {zen ? masked : r.available}
                </span>
                <span>成本 {zen ? masked : price(r.cost)}</span>
                <span>
                  市值 {zen ? masked : price(r.value)}
                  <small className="muted"> · {date(r.at)}</small>
                </span>
                <span className={tone(r.pnl)}>
                  浮盈亏 {zen ? masked : price(r.pnl)}
                </span>
              </div>
            ))
          ) : (
            <p>当前空仓。模拟买入后可在这里查看持仓。</p>
          )
        ) : tab === 3 ? (
          <>
            {book.ledger.length > 1 ? (
              <ReturnsChart
                label="累计收益率"
                benchmark=""
                comparison={[]}
                dark={dark}
                portfolio={book.ledger.map((v: Data) => ({
                  t: Math.floor(v.at / 86400000) * 86400000,
                  c: v.equity / 1000 - 100,
                }))}
              />
            ) : (
              <Empty>记录两日权益后显示收益曲线</Empty>
            )}
            {book.orders
              .filter((v: Data) => v.status === 'filled')
              .map((o: Data) => (
                <div key={o.id} className="def">
                  {o.symbol} · {o.side === 'buy' ? '买' : '卖'}{' '}
                  {zen ? masked : o.qty} 股 · {date(o.at)}
                  <span>
                    {zen ? masked : o.reason || '未填写理由'}{' '}
                    {!zen && o.pnl != null ? '已实现盈亏 $' + price(o.pnl) : ''}
                  </span>
                </div>
              ))}
          </>
        ) : orders.length ? (
          orders.map((r: Data) => (
            <div key={r.id} className="bookRow">
              <button className="row" onClick={() => onPick(r.symbol)}>
                <Logo s={r.symbol} />
                {short(r.symbol)}
              </button>
              <span>
                {r.side === 'buy' ? '买入' : '卖出'} {zen ? masked : r.qty} 股 ·{' '}
                {date(r.at)}
              </span>
              <span>
                {r.limit ? '限价 ' + (zen ? masked : price(r.limit)) : '市价'}
              </span>
              <span>
                {status[r.status]}{' '}
                {r.price ? (zen ? masked : price(r.price)) : ''}
              </span>
              {r.status === 'pending' ? (
                <Btn on={() => run('cancel', { mode, id: r.id }, '已撤单')}>
                  撤单
                </Btn>
              ) : (
                <span className="muted cut" title={zen ? undefined : r.reason}>
                  {zen ? masked : r.reason}
                </span>
              )}
            </div>
          ))
        ) : (
          <p>暂无委托记录</p>
        )}
      </div>
    </section>
  );
}
export function Market() {
  const { state, symbol, open, go, question, run, busy, refresh, notice, zen } =
    useMate();
  const [tab, set] = useState(state.showReplay ? 1 : 0),
    [replaySymbol, choose] = useState(symbol);
  const mode = tab ? 'replay' : 'paper',
    book = state[mode],
    s = tab
      ? book.symbols.includes(replaySymbol)
        ? replaySymbol
        : book.symbols[0]
      : symbol;
  const codes: string[] = tab
    ? book.symbols
    : [...new Set<string>([symbol, ...state.settings.watch])];
  const { data, error } = useRead(
    'market',
    { symbol: s, mode, version: tab ? book.version : 0 },
    !!s,
    tab ? 0 : 60000,
  );
  const { data: quotes } = useRead(
    'quotes',
    { symbols: codes, mode, version: tab ? book.version : 0 },
    !!s,
    tab ? 0 : 60000,
  );
  const q = data?.quote,
    alarm = book.alerts.find((a: Data) => a.symbol === s && !a.hitAt);
  // Never use display-only quotes for paper orders, account values or historical replay.
  const [chartChoice, chooseChart] = useState<{
    symbol: string;
    demo: boolean;
  }>();
  const hasBars = !!data?.bars?.length;
  const showDemo =
    !tab &&
    !!s &&
    (!hasBars ||
      (chartChoice && chartChoice.symbol === s
        ? chartChoice.demo
        : !q || q.stale));
  const demo = useMemo(() => (showDemo ? demoMarket(s) : null), [s, showDemo]);
  const { data: intraday } = useRead(
    'intraday',
    { symbol: s },
    !tab && hasBars && !demo,
    60000,
  );
  const fills = useMemo(
    () => book.orders.filter((o: Data) => o.symbol === s && o.filledAt),
    [book.orders, s],
  );
  const displayQuote = demo?.quote ?? q;
  async function advance() {
    const v = await run('advance', { version: book.version });
    if (v)
      notice(
        v.hits.length
          ? '回放命中 · ' +
              v.hits
                .map((a: Data) => short(a.symbol) + ' ' + pct(a.move))
                .join('，')
          : '已推进一个交易日',
      );
  }
  const pick = (code: string) => (tab ? choose(code) : go('market', code));
  const [replayCodes, code] = useState(
    state.settings.watch
      .filter((v: string) => v.endsWith('.US'))
      .slice(0, 5)
      .join(' '),
  );
  return (
    <div className="limit trading">
      <div className="pageLine">
        <h1 className="pageTitle">行情交易</h1>
        <Tabs options={['报价模拟', '历史回放']} value={tab} on={set} />
        {!tab && <SymbolPicker />}
        <div className="row push">
          <Btn icon="Settings" on={() => open('rules')}>
            规则
          </Btn>
          {tab ? (
            !!s && (
              <Btn
                kind="action"
                icon="Play"
                disabled={busy || !book.remaining}
                on={advance}
              >
                {book.remaining ? '下一交易日' : '回放结束'}
              </Btn>
            )
          ) : (
            <>
              <Btn icon="RefreshCw" title="更新报价" on={refresh} />
              <Btn
                kind="linebtn"
                icon="BookOpen"
                on={() => open('debate', { symbol: s })}
              >
                多空辩论
              </Btn>
              <Btn
                kind="action"
                on={() => run('watch', { symbol: s }, '自选已更新')}
              >
                {state.settings.watch.includes(s) ? '取消自选' : '加自选'}
              </Btn>
            </>
          )}
        </div>
      </div>
      {tab && !s ? (
        <div className="block pad">
          <Title>用历史 K 线回放模拟交易</Title>
          <p className="muted">
            独立{zen ? '' : ' 10 万美元'}虚拟资金，按最多 61
            个共同交易日逐日推进。仅展示已经推进到的历史数据。
          </p>
          <Field label="1 至 5 个美股代码，空格分隔">
            <input value={replayCodes} onChange={(e) => code(e.target.value)} />
          </Field>
          <Btn
            kind="action"
            disabled={busy}
            on={() =>
              run('startReplay', {
                symbols: replayCodes.trim().split(/[\s,，]+/),
              })
            }
          >
            开始回放
          </Btn>
        </div>
      ) : (
        <>
          <div className="quotes block">
            {codes.map((v) => {
              const quote = quotes?.[v] || (v === s ? q : null);
              const sample = demo && (v === s || !quote || quote.stale);
              const x = sample ? demoMarket(v).quote : quote;
              return (
                <button
                  className={'ticker ' + (s === v ? 'chosen' : '')}
                  key={v}
                  onClick={() => pick(v)}
                >
                  <Logo s={v} />
                  <span>
                    <b>{short(v)}</b>
                    <small>
                      {company(v)}
                      {sample ? ' · 演示' : ''}
                    </small>
                  </span>
                  <span className="num">
                    <b>{zen ? masked : price(x?.price)}</b>
                    <small className={tone(x?.move)}>{pct(x?.move)}</small>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mgrid">
            <section className="block kpanel">
              <div className="row kname">
                <h2 className="title">{company(s)}</h2>
                <span className="s14 muted">{short(s)}</span>
                <strong className={'num ' + tone(displayQuote?.move)}>
                  {zen ? masked : price(displayQuote?.price)}
                </strong>
                <b className={tone(displayQuote?.move)}>
                  {pct(displayQuote?.move)}
                </b>
                {demo && <span className="badge gray">演示报价</span>}
                {tab && (
                  <div className="row push">
                    <Btn
                      icon="Bell"
                      disabled={!book.remaining && !alarm}
                      on={() =>
                        open('replayAlert', {
                          symbol: s,
                          version: book.version,
                          alarm,
                        })
                      }
                    >
                      {alarm ? '波动 ≥ ' + alarm.threshold + '%' : '回放提醒'}
                    </Btn>
                  </div>
                )}
                {!tab && (
                  <div className="row g16 push marketBtns">
                    <Btn
                      icon="Bell"
                      title="添加提醒"
                      on={() => open('rule', { symbol: s })}
                    >
                      提醒
                    </Btn>
                    <Btn icon="Sparkles" on={() => question(s + ' 解读走势')}>
                      解读走势
                    </Btn>
                  </div>
                )}
              </div>
              {!demo && q && (
                <small className="muted">
                  {date(q?.at, true)}　{q?.provider}{' '}
                  {!tab && ' · 每分钟刷新，报价可能延迟'}
                  {q?.stale ? ' · 报价过期' : ''} {data?.quoteIssue || ''}
                </small>
              )}
              {demo && (
                <div className="fm-plot-note">
                  <b>演示图表</b>
                  <span>
                    {!data && !error
                      ? '行情加载中。'
                      : !hasBars
                        ? '暂无可用日线。'
                        : !q
                          ? '未获取到报价。'
                          : q.stale
                            ? '报价已过期。'
                            : ''}
                    {q && !q.stale
                      ? '模拟委托仍使用行情源报价。'
                      : '示例数据不参与模拟成交。'}
                  </span>
                  {hasBars ? (
                    <button
                      type="button"
                      onClick={() => chooseChart({ symbol: s, demo: false })}
                    >
                      查看行情源 K 线
                    </button>
                  ) : (
                    <button type="button" onClick={() => open('settings')}>
                      管理数据源
                    </button>
                  )}
                </div>
              )}
              {!demo && !q && data?.quoteIssue && (
                <small className="muted">{data.quoteIssue}</small>
              )}
              {!demo && (error || data?.error) ? (
                <Empty>
                  {error || data?.error}
                  <Btn on={() => open('settings')}>管理数据源</Btn>
                </Empty>
              ) : demo || data ? (
                <Candles
                  key={s + mode}
                  symbol={s}
                  values={demo?.bars ?? data.bars}
                  intraday={demo?.intraday ?? (tab ? undefined : intraday)}
                  fills={demo ? undefined : fills}
                  onDemo={
                    !tab && !demo
                      ? () => chooseChart({ symbol: s, demo: true })
                      : undefined
                  }
                />
              ) : (
                <Empty>读取行情中…</Empty>
              )}
            </section>
            <Ticket
              key={mode + s}
              symbol={s}
              quote={q}
              book={book}
              mode={mode}
            />
          </div>
          {tab && (
            <div className="block pad sectionGap">
              <Title
                extra={
                  <Btn on={() => question('历史回放账户复盘')}>让助手复盘</Btn>
                }
              >
                历史回放 · {date(book.asOf)}　
                <span className="s13 muted">剩余 {book.remaining} 日</span>
              </Title>
              {book.alerts.length ? (
                book.alerts.map((a: Data) => (
                  <button
                    key={a.id}
                    className="eventButton"
                    onClick={() => pick(a.symbol)}
                  >
                    {short(a.symbol)} · 波动 ≥ {a.threshold}%
                    <b className={tone(a.move)}>
                      {a.hitAt
                        ? date(a.hitAt) + '　' + pct(a.move)
                        : book.remaining
                          ? '等待触发'
                          : '未触发'}
                    </b>
                  </button>
                ))
              ) : (
                <p className="muted s14">
                  为当前标的设置回放提醒，随交易日推进检查。它与实际行情计划分开记录。
                </p>
              )}
            </div>
          )}
          <Ledger key={mode} mode={mode} book={book} onPick={pick} />
        </>
      )}
    </div>
  );
}
