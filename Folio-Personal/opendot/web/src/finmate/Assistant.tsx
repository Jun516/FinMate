import { useEffect, useState, useRef } from 'react';
import {
  Art,
  Btn,
  I,
  Logo,
  Empty,
  Title,
  date,
  company,
  short,
  price,
  pct,
  tone,
  call,
  useMate,
  useRead,
  type Data,
} from './client';
import { CompareChart, Candles, Stress } from './Charts';
import { Statements } from './Workspace';
const examples = [
  '解读英伟达财报',
  '苹果和微软的持仓对比',
  '英伟达下跌 10% 有什么影响？',
  '现金占比和缓冲能力',
  '我的持仓集中度',
  '模拟账户复盘',
  '历史回放账户复盘',
  '苹果波动 0.8% 提醒我',
];
function ModelAnswer({ model }: { model: Data }) {
  const [text, set] = useState('模型分析中…');
  useEffect(() => {
    let live = true;
    const timer = window.setInterval(async () => {
      try {
        const data = await call('answer', model);
        if (!live) return;
        if (data.content) set(data.content);
        if (data.done) {
          if (!data.content) set('模型未返回有效内容，请核对模型设置。');
          clearInterval(timer);
        }
      } catch {
        if (live) set('模型结果暂不可用');
        clearInterval(timer);
      }
    }, 2500);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [model.sessionId, model.runId]);
  return (
    <div className="modelText">
      <b>模型研究</b>
      <p>{text}</p>
    </div>
  );
}
function Answer({ turn: t, id }: { turn: Data; id: string }) {
  const { go, open, run, notice, zen } = useMate();
  const [drop, set] = useState(t.drop),
    [evidence, show] = useState(false);
  const s = t.symbols[0],
    item = t.series?.[0],
    card = ['compare', 'statement', 'quote', 'allocation', 'cash'].includes(
      t.kind,
    );
  const replay = t.paper?.mode === 'replay';
  const effect =
    t.weight != null
      ? '若下跌 ' +
        drop +
        '%，组合预计变化 ' +
        pct((-t.weight * drop) / 100) +
        '。'
      : '';
  const summary = t.summary + effect;
  return (
    <>
      <div className="qbubble">{zen ? '提问内容已隐藏' : t.text}</div>
      <div className="byline fl">
        <Art name="mark" />
        <strong>FinMate</strong>
        <div className="sep" />
        <Btn icon="Check" disabled={zen} on={() => show(!evidence)}>
          依据与记忆 · {date(t.at, true)} <I name="ChevronDown" />
        </Btn>
      </div>
      {evidence && !zen && (
        <div className="noteLine s13">
          <p>使用提问时的数据快照 · {t.source === 'web' ? '网页' : t.source}</p>
          {t.evidence.map((v: Data, i: number) => (
            <p key={i}>
              {v.symbol}　
              {v.error ||
                v.provider +
                  ' · ' +
                  date(v.at, true) +
                  (v.stale ? ' · 过期' : '')}
            </p>
          ))}
          <p>
            {t.preferences.focus}　{t.preferences.constraints}
          </p>
          {t.memories.map((m: Data, i: number) => (
            <p key={i}>
              {m.kind} · {m.body}
            </p>
          ))}
        </div>
      )}
      <div className="answer">
        <h2>{t.title}</h2>
        <div className="subtitle">
          {zen ? 'Zen 模式已隐藏文字摘要。' + effect : summary}
        </div>
        {s && (
          <div className="row wrap sectionGap">
            {t.symbols.slice(0, 3).map((code: string) => (
              <Btn
                key={code}
                icon="BookOpen"
                kind="subbtn sm"
                on={() => open('debate', { symbol: code })}
              >
                {short(code)} · 多空辩论
              </Btn>
            ))}
          </div>
        )}
        {card && t.weight == null && t.kind !== 'statement' && (
          <div className="row wrap sectionGap">
            <Btn kind="subbtn" icon="Wallet" on={() => open('accounts')}>
              选择或导入组合
            </Btn>
            <Btn on={() => open('settings', { tab: 1 })}>管理数据源</Btn>
          </div>
        )}
        {card && (
          <div className="answerGrid">
            {t.kind === 'compare' ? (
              <CompareChart data={t.series} />
            ) : t.kind === 'statement' ? (
              <Statements rows={item?.statement || []} />
            ) : item ? (
              <section className="block">
                <Title extra={<Btn on={() => go('market', s)}>完整行情</Btn>}>
                  <Logo s={s} />
                  {short(s)} · 日 K
                </Title>
                <Candles mini values={item.bars} />
              </section>
            ) : (
              <section className="block selectionList">
                <Title>组合持仓</Title>
                {t.rows.length ? (
                  t.rows.map((r: Data) => (
                    <button
                      className="row wfull"
                      key={r.symbol}
                      onClick={() => go('market', r.symbol)}
                    >
                      <Logo s={r.symbol} />
                      {r.symbol}
                      <div className="trackBar grow">
                        <i
                          style={{
                            width: Math.min(100, Math.max(0, r.weight)) + '%',
                            background: '#14886d',
                          }}
                        />
                      </div>
                      {price(r.weight)}%
                    </button>
                  ))
                ) : (
                  <Empty>暂无可用持仓</Empty>
                )}
              </section>
            )}
            {t.kind === 'allocation' ? (
              <section className="block topicFacts">
                <Title>单股关注线</Title>
                <strong className="numhero">{t.preferences.limit}%</strong>
                <p>
                  账户价值与持仓市值按同一基准货币比较。缺少折算时不参与统计。
                </p>
                <Btn on={() => open('settings')}>调整偏好</Btn>
              </section>
            ) : (
              <Stress
                label={
                  t.kind === 'cash'
                    ? '非现金资产'
                    : t.symbols.length > 1
                      ? '所选持仓同时'
                      : company(s)
                }
                weight={t.weight}
                total={t.total}
                base={t.base}
                initial={drop}
                onChange={set}
              />
            )}
          </div>
        )}
        {t.kind === 'compare' &&
          t.series.map((a: Data) => {
            const pos = t.rows.find((p: Data) => p.symbol === a.symbol);
            return (
              <button
                className="comparisonLine"
                key={a.symbol}
                onClick={() => go('market', a.symbol)}
              >
                <Logo s={a.symbol} />
                <b>{short(a.symbol)}</b>
                <span>
                  20 日涨跌{' '}
                  <b className={tone(a.technical?.return20)}>
                    {pct(a.technical?.return20)}
                  </b>
                </span>
                <span>
                  持仓占比 {pos?.weight != null ? price(pos.weight) + '%' : '—'}
                </span>
                <span>
                  下跌 {drop}% 时影响{' '}
                  <b className="neg">
                    {pos?.weight != null
                      ? pct((-pos.weight * drop) / 100)
                      : '—'}
                  </b>
                </span>
                <I name="ChevronRight" />
              </button>
            );
          })}
        {t.quotes && (
          <section className="block pad">
            {t.quotes.map((q: Data) => (
              <button
                className="comparisonLine"
                key={q.symbol}
                onClick={() => go('market', q.symbol)}
              >
                <Logo s={q.symbol} />
                {q.symbol}
                <b>{zen ? '••••' : price(q.price)}</b>
                <span className={tone(q.move)}>{pct(q.move)}</span>
                <small>{date(q.at, true)}</small>
                <I name="ChevronRight" />
              </button>
            ))}
          </section>
        )}
        {t.paper && (
          <div className="answerGrid">
            <section className="block selectionList">
              <Title>{replay ? '回放持仓' : '模拟持仓'}</Title>
              {t.paper.positions.map((r: Data) => (
                <button
                  key={r.symbol}
                  className="sp wfull"
                  onClick={() => {
                    go('market', r.symbol);
                    if (replay) open('showReplay');
                  }}
                >
                  <Logo s={r.symbol} />
                  {r.symbol}
                  <span>{zen ? '••••' : r.qty} 股</span>
                  <b className={tone(r.pnl)}>
                    {zen ? '••••' : price(r.pnl)} USD
                  </b>
                </button>
              ))}
              {!t.paper.positions.length && <Empty>当前空仓</Empty>}
            </section>
            <section className="block topicFacts">
              <Title>{replay ? '历史回放' : '模拟账户'}</Title>
              {[
                ['可用资金', t.paper.available],
                ['冻结资金', t.paper.locked],
                ['持仓市值', t.paper.value],
                ['累计收益率', t.paper.equity / 1000 - 100],
              ].map(([k, v]) => (
                <div className="def" key={k}>
                  {k}
                  <span>
                    {zen && k !== '累计收益率' ? '••••' : price(v)}
                    {k === '累计收益率' ? '%' : ' USD'}
                  </span>
                </div>
              ))}
            </section>
          </div>
        )}
        {t.model && !zen && <ModelAnswer model={{ ...t.model, thread: id }} />}
        <div className="planPrompt fl">
          <span className="tile">
            <I name={t.draft ? 'BellRing' : 'Activity'} />
          </span>
          <div className="grow">
            <h3>
              {t.kind === 'limit'
                ? '核对仓位参考线'
                : replay
                  ? '继续这次回放'
                  : t.draft
                    ? '确认条件后启动监测'
                    : t.order
                      ? '在模拟盘核对草稿'
                      : t.kind === 'memory'
                        ? '保存为个人记忆'
                        : s
                          ? '继续研究 ' + company(s)
                          : '跟进这次分析'}
            </h3>
            <p>
              {t.draft
                ? '未确认的草稿不会执行。'
                : '可将分析存入投资记忆，或发送到已授权的私聊。'}
            </p>
          </div>
          <div className="row">
            {t.kind === 'limit' ? (
              <Btn
                kind="action"
                on={() => open('settings', { limit: t.limit })}
              >
                核对偏好
              </Btn>
            ) : t.kind === 'compare' ? (
              t.symbols.slice(0, 2).map((code: string, i: number) => (
                <Btn
                  key={code}
                  kind={i ? 'action' : 'linebtn'}
                  on={() => go('market', code)}
                >
                  {short(code)} K 线
                </Btn>
              ))
            ) : t.draft ? (
              <Btn kind="action" on={() => open('rule', { draft: t.draft })}>
                检查跟踪条件
              </Btn>
            ) : t.kind === 'memory' ? (
              <Btn
                kind="action"
                on={() => open('memory', { body: t.body, symbol: s })}
              >
                确认记忆
              </Btn>
            ) : t.kind === 'paper' ? (
              <Btn
                kind="action"
                on={() => {
                  go('market', s);
                  if (replay) open('showReplay');
                  else if (t.order) open('orderDraft', { order: t.order });
                }}
              >
                {replay ? '打开回放' : '打开模拟盘'}
              </Btn>
            ) : s ? (
              <>
                <Btn kind="linebtn" on={() => go('research', s)}>
                  研究室
                </Btn>
                <Btn kind="action" on={() => open('rule', { symbol: s })}>
                  持续跟踪
                </Btn>
              </>
            ) : (
              <Btn kind="action" on={() => go('plans')}>
                查看计划
              </Btn>
            )}
          </div>
        </div>
      </div>
      <div className="sp threadtools">
        <div className="row">
          <Btn
            kind="icon"
            icon="FileText"
            disabled={zen}
            title={zen ? '请先关闭 Zen 模式再复制原文' : '复制分析'}
            on={() => {
              void navigator.clipboard.writeText(summary).then(
                () => notice('已复制'),
                () => notice('请手动选择文字复制'),
              );
            }}
          />
          <Btn
            icon="Brain"
            disabled={zen}
            on={() => open('memory', { body: summary, symbol: s })}
          >
            存入记忆
          </Btn>
        </div>
        <div className="row">
          <Btn
            icon="Send"
            disabled={zen}
            on={() => open('share', { id, turnId: t.id, summary })}
          >
            发到私聊
          </Btn>
          <Btn on={() => run('pin', { id }, '已更新收藏')}>收藏</Btn>
        </div>
      </div>
    </>
  );
}
export function Assistant() {
  const { state, open, question, busy, go, zen, symbol } = useMate();
  const [input, set] = useState(''),
    [model, setModel] = useState(false),
    [search, filter] = useState(''),
    [drawer, toggle] = useState(false);
  const [chosen, select] = useState<string | undefined>(state.thread);
  const threads: Data[] = state.threads || [];
  const brief = threads.find((t) => t.id === chosen);
  const { data, error } = useRead(
    'thread',
    { id: chosen, at: brief?.at },
    !!chosen && !brief?.turns,
  );
  const current = brief?.turns ? brief : data;
  const reportSymbol = current?.turns?.at(-1)?.symbols?.[0] || symbol;
  const last = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!current?.turns.length) return;
    const frame = requestAnimationFrame(() =>
      last.current?.scrollIntoView({ block: 'start' }),
    );
    return () => cancelAnimationFrame(frame);
  }, [current?.turns.at(-1)?.id]);
  useEffect(() => {
    if (state.thread) select(state.thread);
  }, [state.thread]);
  const start = (id?: string) => {
    select(id);
    toggle(false);
    set('');
    setModel(false);
  };
  const ask = async (text: string) => {
    if (busy || !text.trim()) return;
    const id = await question(text, chosen, model);
    if (id) {
      select(id);
      set('');
      toggle(false);
    }
  };
  const items = threads.filter((v) => !search || v.title.includes(search));
  return (
    <div className="chatlayout">
      <aside className={'recent ' + (drawer ? 'raised' : '')}>
        <Btn icon="SquarePen" kind="action newchat" on={() => start()}>
          新对话
        </Btn>
        <div className="history sp">
          <input
            placeholder="搜索最近对话"
            value={search}
            onChange={(e) => filter(e.target.value)}
          />
          <Btn
            icon={drawer ? 'X' : 'Search'}
            title="最近对话"
            on={() => toggle(!drawer)}
          />
        </div>
        <div className="historyItems">
          {items.map((v) => (
            <Btn
              key={v.id}
              kind={'discussion ' + (v.id === chosen ? 'on' : '')}
              on={() => start(v.id)}
              icon="MessageSquareText"
            >
              <span className="cut">
                {v.pinned ? '★ ' : ''}
                {zen ? '已隐藏的对话' : v.title}
              </span>
            </Btn>
          ))}
          {!search &&
            examples.slice(0, Math.max(0, 7 - items.length)).map((q) => (
              <Btn
                kind="discussion"
                key={q}
                icon="Sparkles"
                on={() => {
                  toggle(false);
                  question(q);
                }}
              >
                <span className="cut">{q}</span>
              </Btn>
            ))}
        </div>
        <div className="remember">
          <h3 className="row">
            <I name="Brain" />
            投资记忆
          </h3>
          <p>单股参考线 {state.settings.limit}%</p>
          <p>{state.snap.preferences.focus || '添加你的研究偏好'}</p>
          <Btn on={() => open('memory')}>
            管理记忆
            <I name="ChevronRight" />
          </Btn>
        </div>
      </aside>
      <section className="thread">
        <div className="threadtop sp">
          <h1 className="row sm">
            <Btn
              on={() => toggle(true)}
              kind="smallcnt"
              icon="PanelLeft"
              title="查看历史"
            />
            <span className="cut">
              {zen && current
                ? '已隐藏的对话'
                : current?.title || '新的投资研究'}
            </span>
          </h1>
          <div className="row">
            <Btn
              icon="BookOpen"
              kind="subbtn sm"
              title={'多空辩论 · ' + reportSymbol}
              on={() => open('debate', { symbol: reportSymbol })}
            >
              深度研报
            </Btn>
            <Btn icon="Plus" on={() => start()} title="新对话" />
            <Btn icon="Brain" title="记忆" on={() => open('memory')} />
          </div>
        </div>
        {current ? (
          current.turns.map((t: Data, i: number) => (
            <div
              key={t.id}
              style={{ scrollMarginTop: 142 }}
              ref={i === current.turns.length - 1 ? last : null}
            >
              <Answer turn={t} id={current.id} />
            </div>
          ))
        ) : chosen ? (
          <Empty>{error || '正在加载对话…'}</Empty>
        ) : (
          <div className="newIdea">
            <Art name="mark" />
            <h1>今天，想研究什么？</h1>
            <p>可以输入证券代码，或直接说出想跟踪的变化。</p>
            <div className="ideaGrid">
              {examples.map((q) => (
                <Btn on={() => ask(q)} kind="block" key={q}>
                  {q}
                  <I name="ArrowUpRight" />
                </Btn>
              ))}
            </div>
          </div>
        )}
        <form
          className="reply"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(input);
          }}
        >
          <input
            required
            value={input}
            maxLength={1800}
            onChange={(e) => set(e.target.value)}
            placeholder="继续追问，或交给 FinMate 持续跟踪…"
          />
          <div className="row">
            <Btn
              kind="subbtn sm"
              icon="Sparkles"
              on={() =>
                state.snap.modelAvailable
                  ? (model ||
                      confirm(
                        '本轮及后续提问将调用所选研究模型，可能使用相关工具数据、发送个人信息并产生费用。请勿输入密钥。确认启用？',
                      )) &&
                    setModel(!model)
                  : open('settings', { tab: 2 })
              }
            >
              {model ? '模型分析 · 已启用' : '本地分析'}
            </Btn>
            <Btn kind="push s13 muted" on={() => go('plans')}>
              跟踪计划
            </Btn>
            <button disabled={busy} className="send" aria-label="发送">
              <I name="ArrowUp" />
            </button>
          </div>
        </form>
        <footer className="endmark">
          分析基于提问时的资料，模拟账户与只读持仓独立。
        </footer>
      </section>
    </div>
  );
}
