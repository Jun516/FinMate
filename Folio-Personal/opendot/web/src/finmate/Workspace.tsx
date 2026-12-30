import { useState } from 'react';
import {
  useMate,
  useRead,
  company,
  date,
  price,
  pct,
  tone,
  short,
  I,
  Btn,
  Tabs,
  Title,
  Empty,
  Logo,
  type Data,
} from './client';
import { Lines, Stress } from './Charts';
import { WealthDashboard } from './WealthDashboard';
import { EventCalendar } from './EventCalendar';
import { ThesisReview } from './ThesisReview';

export function SymbolPicker() {
  const { symbol, go, page, state, notice } = useMate();
  return (
    <form
      className="row tickerSearch"
      onSubmit={(e) => {
        e.preventDefault();
        let v = String(new FormData(e.currentTarget).get('code') || '')
          .trim()
          .toUpperCase();
        if (/^[A-Z]{1,10}$/.test(v)) v += '.US';
        if (!/^[A-Z0-9_-]{1,19}\.(US|HK|SH|SZ|JP|SG)$/.test(v))
          return notice('请输入证券代码，如 AAPL.US');
        go(page, v);
      }}
    >
      <input
        name="code"
        list="stockCodes"
        key={symbol}
        defaultValue={symbol}
        aria-label="证券代码"
      />
      <datalist id="stockCodes">
        {state.settings.watch.map((s: string) => (
          <option key={s} value={s}>
            {company(s)}
          </option>
        ))}
      </datalist>
      <button aria-label="搜索证券">
        <I name="Search" />
      </button>
    </form>
  );
}
export function AssetCurve({ p }: { p: Data }) {
  const { zen } = useMate();
  const [range, set] = useState(1);
  const series = p.history.filter(
    (v: Data) => Date.now() - v.at < 86400000 * [31, 93, 183, 366][range],
  );
  return (
    <>
      <small className="muted">
        {p.name}
        {p.missing?.length
          ? ' · 以下标的缺少有效报价，暂不计算总资产和占比　' +
            p.missing.join('、')
          : ''}
      </small>
      <div className="sp daynum">
        <div>
          <div className="num numhero">
            {zen ? '••••' : price(p.total)}{' '}
            <small className="muted s13">{p.base}</small>
          </div>
          <div className="row s14">
            <span className="muted">今日盈亏</span>
            <b className={tone(p.today)}>{zen ? '••••' : price(p.today)}</b>
          </div>
        </div>
        <Tabs
          options={['近1月', '近3月', '近半年', '近1年']}
          value={range}
          on={set}
        />
      </div>
      {series.length > 1 ? (
        <Lines
          height={142}
          series={[
            {
              name: zen ? '资产变动率 (%)' : '账户总资产',
              values: series.map((x: Data) =>
                zen ? (x.total / series[0].total - 1) * 100 : x.total,
              ),
            },
          ]}
          labels={series.map((v: Data) => date(v.at))}
        />
      ) : (
        <div className="noHistory">
          已记录 {series.length} 个交易日，累计两日后显示资产曲线。
          <div className="fmBar">
            {p.rows
              .filter((r: Data) => r.weight > 0)
              .map((r: Data, i: number) => (
                <i
                  key={r.symbol}
                  style={{ width: r.weight + '%', background: palette[i % 6] }}
                />
              ))}
          </div>
          <small>
            现金余额　{zen ? '••••' : price(p.cash)} {p.base}
          </small>
        </div>
      )}
    </>
  );
}
const palette = [
  '#0b594d',
  '#159577',
  '#ea995a',
  '#6480b2',
  '#a898cf',
  '#a3bda9',
];
function Watchlist() {
  const { state, go, refresh, open, zen } = useMate(),
    symbols: string[] = state.settings.watch.slice(0, 5);
  const { data, error } = useRead(
    'quotes',
    { symbols, mode: 'paper' },
    !!symbols.length,
  );
  const empty = data && !Object.keys(data).length;
  return (
    <div className="limit sectionGap">
      <section className="block pad">
        <Title
          extra={
            <div className="row">
              <Btn title="刷新自选" icon="RefreshCw" on={refresh} />
              <Btn on={() => go('market')}>
                管理自选
                <I name="ChevronRight" />
              </Btn>
            </div>
          }
        >
          自选行情
        </Title>
        <div className="watchRail">
          {symbols.map((s) => {
            const q = data?.[s];
            return (
              <button key={s} onClick={() => go('market', s)}>
                <div className="row">
                  <Logo s={s} />
                  <strong>{short(s)}</strong>
                </div>
                <div className="row num">
                  <b>{zen ? '••••' : price(q?.price)}</b>
                  <span className={tone(q?.move)}>{pct(q?.move)}</span>
                </div>
                <small>
                  {q
                    ? (q.stale ? '过期 · ' : '') + date(q.at, true)
                    : data || error
                      ? '暂无报价'
                      : '正在取数…'}
                </small>
              </button>
            );
          })}
        </div>
        {(!symbols.length || empty || error) && (
          <p className="s14 muted">
            {!symbols.length
              ? '可以在行情交易中添加自选。'
              : error || '目前未获取有效报价。'}{' '}
            <Btn on={() => open('settings', { tab: 1 })}>管理数据源</Btn>
          </p>
        )}
      </section>
    </div>
  );
}
export function Today() {
  const { state, go, open, question, busy, zen } = useMate(),
    { data, error } = useRead('portfolio');
  const now = new Date(),
    h = now.getHours(),
    snap = state.snap,
    active = snap.rules.filter((r: Data) => r.status === 'active');
  const [input, set] = useState('');
  return (
    <>
      <div className="heroBand">
        <div className="limit todayContent">
          <div className="row todayDate">
            <I name="Sunrise" />
            {now.toLocaleDateString('zh-CN', {
              month: 'long',
              day: 'numeric',
              weekday: 'long',
            })}
            <i />
            个人简报
          </div>
          <h1 className="dayTitle">
            {h < 6
              ? '夜深了'
              : h < 12
                ? '早上好'
                : h < 18
                  ? '下午好'
                  : '晚上好'}
            ，{state.uid}
            <span>。</span>
          </h1>
          <div className="lead">
            正在跟踪 <strong>{active.length}</strong> 项投资判断，
            <strong>{state.pending}</strong> 项待复核。
            <br />
            {data?.today != null
              ? '今日组合盈亏 ' +
                (zen ? '••••' : price(data.today)) +
                ' ' +
                data.base +
                '。'
              : snap.preferences.focus || '从一只你关注的股票开始今天的研究。'}
          </div>
          <form
            className="askbar"
            onSubmit={(e) => {
              e.preventDefault();
              question(input);
            }}
          >
            <I name="Sparkles" />
            <input
              value={input}
              onChange={(e) => set(e.target.value)}
              placeholder="问问 FinMate，今天有什么值得关注？"
              required
            />
            <button disabled={busy} className="send" aria-label="发送">
              <I name="ArrowUp" />
            </button>
          </form>
          <div className="pills">
            <Btn kind="" on={() => question('解读英伟达财报')}>
              解读英伟达财报
              <I name="ArrowUpRight" />
            </Btn>
            <Btn kind="" on={() => go('market')}>
              K 线与模拟交易
              <I name="ArrowUpRight" />
            </Btn>
            <Btn kind="" on={() => go('channels')}>
              QQ · 飞书 · 微信
              <I name="ArrowUpRight" />
            </Btn>
          </div>
        </div>
      </div>
      <div className="limit dash">
        <section className="block pad">
          <Title
            extra={
              <Btn on={() => go('portfolio')}>
                组合详情
                <I name="ChevronRight" />
              </Btn>
            }
          >
            我的组合
          </Title>
          {data ? (
            <AssetCurve p={data} />
          ) : (
            <Empty>
              {error || '正在读取只读组合…'}
              {error && (
                <>
                  <Btn kind="subbtn" on={() => open('accounts')}>
                    导入或切换组合
                  </Btn>
                  <Btn on={() => open('settings', { tab: 1 })}>管理数据源</Btn>
                  <Btn on={() => go('market')}>查看模拟账户</Btn>
                </>
              )}
            </Empty>
          )}
        </section>
        <section className="block pad updates">
          <Title
            extra={
              <Btn on={() => open('activity')}>
                全部动态
                <I name="ChevronRight" />
              </Btn>
            }
          >
            <I name="Sparkles" />
            助手动态
          </Title>
          <button className="update" onClick={() => go('plans')}>
            <span className="tile">
              <I name="Radar" />
            </span>
            <div className="grow">
              <h3>跟踪与复核 · {state.pending} 项待处理</h3>
              <p className="desc cut">
                {snap.log[0]?.label || '创建价格、财报或仓位提醒'}
              </p>
            </div>
          </button>
          <button className="update" onClick={() => open('digest')}>
            <span className="tile peach">
              <I name="CalendarClock" />
            </span>
            <div className="grow">
              <h3>组合周复盘</h3>
              <p className="desc cut">
                {snap.digests[0]?.headline || '回顾近七天的研究判断和数据缺口'}
              </p>
            </div>
          </button>
          <button className="update" onClick={() => open('brief')}>
            <span className="tile sky">
              <I name="Sunrise" />
            </span>
            <div className="grow">
              <h3>查看自选简报</h3>
              <p className="desc cut">
                {state.settings.watch.map(short).join(' · ') || '添加自选标的'}
              </p>
            </div>
          </button>
        </section>
      </div>
      <Watchlist />
      <EventCalendar />
    </>
  );
}
export function Portfolio() {
  const { go, open, question, refresh, state, zen } = useMate(),
    { data: p, error } = useRead('portfolio'),
    [tab, setTab] = useState(0),
    [filter, set] = useState(''),
    [focus, choose] = useState('');
  const chosen = p?.rows.find((r: Data) => r.symbol === focus) || p?.rows[0];
  return (
    <div className="limit portfolio">
      <div className="pageLine portTitle">
        <h1 className="pageTitle">我的组合</h1>
        <Tabs options={['财富看板', '持仓明细']} value={tab} on={setTab} />
        {tab === 1 && (
          <small className="smallnote">
            {p?.name || (state.settings.analysisId ? '手动组合' : '只读账户')} ·{' '}
            {date(p?.at, true)}
          </small>
        )}
        <div className="row push">
          <Btn kind="linebtn" on={() => open('accounts')}>
            管理持仓账户
          </Btn>
          <Btn kind="linebtn" on={() => go('market')}>
            模拟账户
          </Btn>
          <Btn kind="action" on={() => open('digest')}>
            周复盘
          </Btn>
          <Btn icon="RefreshCw" title="刷新" on={refresh} />
        </div>
      </div>
      {tab === 0 ? (
        <WealthDashboard key={state.ownerId} portfolio={p} issue={error} />
      ) : !p ? (
        <section className="block pad">
          <Empty>
            {error || '读取持仓中…'}
            <Btn kind="action" on={() => open('accounts')}>
              导入持仓
            </Btn>
            <Btn on={() => open('settings', { tab: 1 })}>管理数据源</Btn>
            <Btn on={() => question('模拟账户复盘')}>分析模拟账户</Btn>
          </Empty>
        </section>
      ) : (
        <>
          <div className="fmTwo">
            <section className="block pad">
              <Title>组合总资产</Title>
              <AssetCurve p={p} />
            </section>
            <section className="block pad">
              <Title
                extra={
                  <Btn on={() => question('我的持仓集中度怎么样')}>
                    分析集中度
                  </Btn>
                }
              >
                资产分布
              </Title>
              <div className="allocationList">
                {p.rows.map((r: Data, i: number) => (
                  <button
                    key={r.symbol}
                    className="row"
                    onClick={() => choose(r.symbol)}
                  >
                    <Logo s={r.symbol} />
                    <span>{short(r.symbol)}</span>
                    <div className="trackBar grow">
                      <i
                        style={{
                          background: palette[i % 6],
                          width:
                            Math.max(0, Math.min(100, r.weight || 0)) + '%',
                        }}
                      />
                    </div>
                    <b className={r.weight > state.settings.limit ? 'neg' : ''}>
                      {r.weight == null ? '—' : price(r.weight) + '%'}
                    </b>
                  </button>
                ))}
              </div>
              <p className="muted s13">
                个人仓位参考线 {state.settings.limit}% · 点击标的测算下跌影响
              </p>
            </section>
          </div>
          <div className="fmTwo sectionGap">
            <section className="block pad">
              <Title
                extra={
                  <input
                    className="find"
                    placeholder="筛选代码"
                    value={filter}
                    onChange={(e) => set(e.target.value)}
                  />
                }
              >
                持仓明细
              </Title>
              <div className="tableWrap">
                <table>
                  <thead>
                    <tr>
                      <th>证券</th>
                      <th>数量</th>
                      <th>市值 · {p.base}</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.rows
                      .filter((r: Data) =>
                        r.symbol.includes(filter.toUpperCase()),
                      )
                      .map((r: Data) => (
                        <tr key={r.symbol}>
                          <td>
                            <Btn on={() => go('market', r.symbol)}>
                              {r.symbol}
                            </Btn>
                          </td>
                          <td>{zen ? '••••' : price(r.quantity)}</td>
                          <td>{zen ? '••••' : price(r.value)}</td>
                          <td>
                            {p.manual ? (
                              <Btn on={() => question(r.symbol + ' 持仓影响')}>
                                分析
                              </Btn>
                            ) : (
                              <Btn
                                on={() =>
                                  open('rule', {
                                    symbol: r.symbol,
                                    metric: 'weight',
                                  })
                                }
                              >
                                跟踪
                              </Btn>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              {!p.rows.length && <Empty>该账户尚无可读取的持仓。</Empty>}
            </section>
            {chosen && (
              <Stress
                key={chosen.symbol}
                label={company(chosen.symbol)}
                weight={chosen.weight}
                total={p.total}
                base={p.base}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}
export function Statements({ rows }: { rows: Data[] }) {
  const [mode, set] = useState(0);
  const key = mode ? 'margin' : 'revenue',
    data = rows.filter((t) => t[key] != null);
  const unit = mode ? '%' : '',
    scale = mode ? 1 : 1e8;
  const same = new Set(data.map((v) => v.currency)).size <= 1;
  return (
    <section className="block">
      <Title
        extra={<Tabs options={['营收', '毛利率']} value={mode} on={set} />}
      >
        季度财报
      </Title>
      {same ? (
        <Lines
          series={[
            {
              name: mode
                ? '毛利率'
                : '营收 · 亿 ' + (data.at(-1)?.currency || '原币'),
              values: data.map((v) => v[key] / scale),
            },
          ]}
          labels={data.map((r) => r.period)}
          unit={unit}
        />
      ) : (
        <Empty>报告币种有变化，无法直接比较</Empty>
      )}
    </section>
  );
}
export function Research() {
  const { state, symbol, go, open, refresh, question } = useMate(),
    { data: d, error } = useRead('library', { symbol }),
    [idx, set] = useState(0);
  const report = d?.reports[idx] || d?.reports[0];
  return (
    <div className="limit researchwrap">
      <div className="pageLine">
        <h1 className="pageTitle">研究室</h1>
        <SymbolPicker />
        <div className="row push">
          <Btn icon="RefreshCw" title="刷新" on={refresh} />
          <Btn
            kind="linebtn"
            icon="BookOpen"
            on={() => open('debate', { symbol })}
          >
            深度研报 · 多空辩论
          </Btn>
          <Btn kind="action" on={() => open('research', { symbol })}>
            发起研究
          </Btn>
        </div>
      </div>
      <section className="reportHero">
        <div className="row">
          <Logo s={symbol} />
          {symbol}
        </div>
        <h1>{company(symbol)} · 深度研究</h1>
        <p>
          {report
            ? date(report.generatedAt, true) +
              '　' +
              (report.runStatus === 'partial' ? '部分完成' : '研究报告')
            : '基于已连接的数据源生成研究报告'}
        </p>
        <div className="row">
          <Btn
            kind="action"
            icon="Sparkles"
            on={() => question(symbol + ' 财报分析')}
          >
            追问 FinMate
          </Btn>
          <Btn kind="linebtn" on={() => go('market', symbol)}>
            查看 K 线
          </Btn>
        </div>
      </section>
      <ThesisReview />
      {!d ? (
        <Empty>{error || '读取研究记录与财务数据…'}</Empty>
      ) : (
        <div className="fmTwo sectionGap">
          <div className="stack g16">
            <section className="block pad">
              <Title
                extra={
                  d.reports.length > 1 && (
                    <select onChange={(e) => set(+e.target.value)} value={idx}>
                      {d.reports.map((r: Data, i: number) => (
                        <option value={i} key={r.id}>
                          {date(r.generatedAt, true)}
                        </option>
                      ))}
                    </select>
                  )
                }
              >
                研究摘要
              </Title>
              {report ? (
                <div className="article">
                  <p>{report.summary}</p>
                  {report.sections.map((r: Data) => (
                    <div key={r.key}>
                      <h3>{r.title}</h3>
                      <p>{r.summary}</p>
                      {r.evidence?.map((e: Data, i: number) => (
                        <details key={i}>
                          <summary>
                            {e.capabilityId}　{date(e.fetchedAt, true)}
                          </summary>
                          <p>{e.claim}</p>
                          <small>{e.summary}</small>
                        </details>
                      ))}
                    </div>
                  ))}
                  {[
                    ['有利因素', report.bullCase],
                    ['反向证据', report.bearCase],
                    ['风险', report.risks],
                    ['催化因素', report.catalysts],
                  ].map(([k, v]) =>
                    v?.length ? (
                      <div key={k}>
                        <h3>{k}</h3>
                        <p>{v.join('、')}</p>
                      </div>
                    ) : null,
                  )}
                  <div className="row wrap">
                    <Btn
                      icon="Brain"
                      on={() =>
                        open('memory', { symbol, body: report.summary })
                      }
                    >
                      存入投资记忆
                    </Btn>
                    <Btn
                      icon="Radar"
                      on={() =>
                        open('rule', {
                          symbol,
                          draft: { hypothesis: report.summary.slice(0, 1200) },
                        })
                      }
                    >
                      建立跟踪
                    </Btn>
                  </div>
                </div>
              ) : (
                <Empty>暂无报告。发起研究后可在这里查看进展与结果。</Empty>
              )}
              {d.runs.slice(0, 4).map((r: Data) => (
                <div className="def s13" key={r.id}>
                  {date(r.startedAt, true)}
                  <span>
                    {r.status} · {r.completedCapabilities.length}/
                    {r.plannedCapabilities.length}
                  </span>
                </div>
              ))}
            </section>
            <section className="block pad">
              <Title>投资逻辑与记忆</Title>
              {state.snap.memories
                .filter((v: Data) => v.symbol === symbol)
                .slice(0, 5)
                .map((v: Data) => (
                  <div key={v.id} className="settingCard">
                    <small>
                      {v.kind} · {date(v.createdAt)}
                    </small>
                    <p>{v.body}</p>
                    <Btn
                      icon="Bell"
                      on={() =>
                        open('rule', {
                          symbol,
                          draft: { hypothesis: v.body.slice(0, 1200) },
                        })
                      }
                    >
                      将判断转为计划
                    </Btn>
                  </div>
                ))}
              {d.theses.map((r: Data) => (
                <p key={r.id}>
                  {r.title || r.hypothesis || r.summary || r.symbol}
                </p>
              ))}
              <Btn on={() => open('memory', { symbol })}>记录研究判断</Btn>
            </section>
          </div>
          <div className="stack g16">
            <div className="statementCard">
              <Statements rows={d.statement} />
            </div>
            <section className="block pad">
              <Title
                extra={
                  <Btn on={() => open('rule', { symbol, metric: 'news' })}>
                    跟踪新闻
                  </Btn>
                }
              >
                最新资讯
              </Title>
              {d.news.map((v: Data) => (
                <details key={v.id}>
                  <summary>{v.title}</summary>
                  <p>{v.summary}</p>
                  {/^https:\/\//.test(v.url) && (
                    <a
                      className="plain"
                      href={v.url}
                      rel="noreferrer"
                      target="_blank"
                    >
                      阅读原文
                    </a>
                  )}
                </details>
              ))}
              {d.issues.map((issue: string) => (
                <p key={issue} className="s13 muted">
                  {issue}
                </p>
              ))}
              {!d.news.length && (
                <Btn on={() => open('settings')}>管理数据源</Btn>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
