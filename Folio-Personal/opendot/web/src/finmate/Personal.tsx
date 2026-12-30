import { lazy, Suspense, useState, useEffect, useRef } from 'react';
import {
  Art,
  Btn,
  Dialog,
  Empty,
  Field,
  I,
  Logo,
  Title,
  company,
  date,
  price,
  metrics,
  ops,
  ruleLabel,
  useMate,
  type Data,
} from './client';
import { Lines } from './Charts';
import { Preferences, NativeSettings, Accounts } from './Settings';
import { ThesisFields, defaultTerms, type ThesisTerms } from './ThesisFields';
const DebatePanel = lazy(() =>
  import('./DebatePanel').then(({ DebatePanel }) => ({ default: DebatePanel })),
);
const providers: Record<string, string> = {
  feishu: '飞书',
  qq: 'QQ',
  wechat: '微信',
};
const events: Record<string, string> = {
  risk: '跟踪提醒',
  trade: '模拟成交与回放提醒',
  weekly: '每周复盘',
  brief: '每日简报',
  briefDetails: '简报含持仓事件和模拟盈亏',
  reply: '私聊问答与确认',
};
const delivery: Record<string, string> = {
  queued: '排队中',
  sending: '提交中',
  sent: '已提交',
  unknown: '结果未知',
  cancelled: '已取消',
};
const accountDefaults = {
  risk: false,
  brief: false,
  briefDetails: false,
  trade: false,
  weekly: false,
  reply: false,
};
const Box = ({ id }: { id: string }) => (
  <span className={'providerBox ' + id}>
    <Art name={id} />
  </span>
);
export function Channels() {
  const { state, open, run, busy, go, zen } = useMate(),
    [active, pick] = useState('feishu'),
    [selected, set] = useState(''),
    [msg, edit] = useState('');
  const channels: Data[] = state.channels,
    accounts = channels.filter((c) => c.provider === active),
    entry = accounts.find((c) => c.jid === selected) || accounts[0];
  const room = entry?.route,
    chat: Data[] = state.chat.filter((x: Data) => x.jid === entry?.jid);
  const briefTime = (prefix: 'daily' | 'close') =>
    ['Hour', 'Minute']
      .map((unit) => String(state.settings[prefix + unit]).padStart(2, '0'))
      .join(':');
  const history = useRef<HTMLDivElement>(null),
    name = providers[active];
  useEffect(() => {
    if (history.current)
      history.current.scrollTop = history.current.scrollHeight;
  }, [chat.at(-1)?.id, active]);
  const prefs = {
    ...accountDefaults,
    ...Object.fromEntries(Object.keys(events).map((k) => [k, !!room?.[k]])),
  };
  const change = (key: string, value: boolean) => {
    const data = { ...prefs, [key]: value, enabled: true, jid: entry.jid };
    if (key === 'brief' && !value) data.briefDetails = false;
    if (value)
      open('route', {
        data,
        title: name + ' · ' + events[key],
        text:
          key === 'reply'
            ? '允许这条本人私聊通过 /fm 查看组合、模拟账户和投资记忆，并在二次确认后创建跟踪任务。'
            : key === 'trade'
              ? '将发送模拟成交的标的、数量、价格和历史回放提醒。'
              : key === 'brief'
                ? '简报会包含自选报价、相关事件、待复核与待验证数量。发送时刻可在投资偏好中调整。'
                : key === 'briefDetails'
                  ? '同意在本私聊接收模拟盘持仓相关事件、模拟盈亏及待验证标的与方向。需同时开启每日简报。'
                  : '将按你的静默时段及每日限额投递。',
      });
    else void run('route', data, '已关闭该通知');
  };
  return (
    <div className="limit channels">
      <div className="pageLine">
        <h1 className="pageTitle">消息渠道</h1>
        <span className="smallnote">OpenDot · 个人助手</span>
        <Btn kind="action sm push" icon="Settings" on={() => open('channels')}>
          接入与配对
        </Btn>
      </div>
      <div className="channelGrid">
        <div className="stack g16">
          <section className="block channelPanel">
            <Title
              extra={
                <span className="badge gray">
                  {channels.filter((c) => c.available).length} 个私聊在线
                </span>
              }
            >
              我的渠道
            </Title>
            <div className="roomList">
              {Object.entries(providers).map(([k, n], i) => {
                const options = channels.filter((c) => c.provider === k),
                  on = options.some((v) => v.available);
                return (
                  <button
                    key={k}
                    className={'row roomPick ' + (active === k ? 'on' : '')}
                    onClick={() => {
                      pick(k);
                      set('');
                      edit('');
                    }}
                  >
                    <Box id={k} />
                    <span className="grow">
                      <b>{n}</b>
                      <small>
                        {['企业自建应用', 'QQ 官方机器人', '微信扫码'][i]}
                      </small>
                    </span>
                    <span className={'badge ' + (!on ? 'gray' : '')}>
                      {on ? '在线' : options.length ? '离线' : '待配对'}
                    </span>
                    <I name="ChevronRight" />
                  </button>
                );
              })}
            </div>
          </section>
          <section className="block channelPanel">
            <Title
              extra={
                room && (
                  <Btn
                    on={() =>
                      run(
                        'route',
                        { ...accountDefaults, jid: entry.jid, enabled: false },
                        '已撤销投递授权',
                      )
                    }
                  >
                    撤销授权
                  </Btn>
                )
              }
            >
              {name}通知
            </Title>
            {entry ? (
              <>
                <Field label="接收私聊">
                  <select
                    value={entry.jid}
                    onChange={(e) => set(e.target.value)}
                  >
                    {accounts.map((a) => (
                      <option value={a.jid} key={a.jid}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </Field>
                {Object.keys(events).map((k) => (
                  <button
                    key={k}
                    disabled={busy || (k === 'briefDetails' && !room?.brief)}
                    className="route row"
                    role="switch"
                    aria-checked={!!room?.[k]}
                    onClick={() => change(k, !room?.[k])}
                  >
                    <I
                      name={
                        k === 'brief' || k === 'briefDetails'
                          ? 'Sunrise'
                          : k === 'weekly'
                            ? 'CalendarClock'
                            : k === 'risk'
                              ? 'Radar'
                              : k === 'trade'
                                ? 'Wallet'
                                : 'MessagesSquare'
                      }
                    />
                    {events[k]}
                    <span
                      className="push s13 muted"
                      title={
                        k === 'brief' ? state.settings.timezone : undefined
                      }
                    >
                      {k === 'brief'
                        ? briefTime('daily') +
                          (state.settings.closeEnabled
                            ? ' / ' + briefTime('close')
                            : '')
                        : ''}
                    </span>
                    <i className="toggle" />
                  </button>
                ))}
              </>
            ) : (
              <>
                <p>接入账号并完成本人私聊配对后，可以分别开启推送和问答。</p>
                <Btn kind="action wfull" on={() => open('channels')}>
                  接入{name}
                </Btn>
              </>
            )}
            <div className="routeNote">
              <I name="ShieldCheck" />
              仅本人私聊 · 群聊不开放投资资料
            </div>
          </section>
        </div>
        <section className="block messenger">
          <div className="chatHead row">
            <Box id={active} />
            <div className="grow">
              <h2>
                FinMate <span> / {name}私聊</span>
              </h2>
              <small>{entry?.name || '连接同一个人的投资记忆和跟踪条件'}</small>
            </div>
            <Btn kind="subbtn sm" on={() => open('history')}>
              投递记录
            </Btn>
          </div>
          {entry ? (
            <>
              <div className="chatScroll" ref={history}>
                <div className="dividerMsg">仅显示 FinMate 相关记录</div>
                {!chat.length && (
                  <div className="chatCard guide">
                    <b>在{name}里向我提问</b>
                    <p>先开启私聊问答，再给机器人发送以下指令。</p>
                    <p>/fm 苹果和微软的持仓对比</p>
                    <p>/fm 模拟账户复盘</p>
                    <p>/fm 苹果波动 1% 提醒我</p>
                    <p>收到跟踪草稿后，用私聊中的一次性确认码创建任务。</p>
                  </div>
                )}
                {chat.map((v) =>
                  v.out ? (
                    <div key={v.id} className="inbound row">
                      <Art name="mark" />
                      <div className="chatCard">
                        <div className="sp">
                          <b>{v.source}</b>
                          <small>{date(v.at, true)}</small>
                        </div>
                        <p>{zen ? 'Zen 模式已隐藏消息内容' : v.text}</p>
                        {v.thread && (
                          <Btn on={() => go('ask', v.thread)}>
                            查看对应分析
                            <I name="ArrowUpRight" />
                          </Btn>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div key={v.id} className="sent">
                      {zen ? 'Zen 模式已隐藏消息内容' : v.text}
                    </div>
                  ),
                )}
              </div>
              <div className="compose">
                <div className="chips row">
                  {[
                    '今日简报',
                    '模拟账户复盘',
                    '苹果和微软都跌 15% 呢？',
                    '英伟达波动 2% 提醒我',
                  ].map((v) => (
                    <button key={v} onClick={() => edit(v)}>
                      {v}
                    </button>
                  ))}
                </div>
                <form
                  className="row"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (await run('channelAsk', { jid: entry.jid, text: msg }))
                      edit('');
                  }}
                >
                  <input
                    className="grow"
                    required
                    value={msg}
                    maxLength={1400}
                    onChange={(e) => edit(e.target.value)}
                    disabled={!room?.reply}
                    placeholder={
                      room?.reply
                        ? '继续本机对话，不向外发送…'
                        : '请先开启私聊问答'
                    }
                  />
                  <button
                    disabled={busy || !room?.reply}
                    className="send"
                    aria-label="本机提问"
                  >
                    <I name="ArrowUp" />
                  </button>
                </form>
              </div>
            </>
          ) : (
            <div className="center stack connectSplash">
              <div className="row">
                <Box id={active} />
                <span>····</span>
                <Art name="mark" />
              </div>
              <h2>从{name}联系 FinMate</h2>
              <p>
                通过 OpenDot
                的账号管理完成绑定。接入后可按需开启私聊问答、研究提醒、模拟成交回执和每日简报。
              </p>
              <Btn kind="action" on={() => open('channels')}>
                配置{name}
                <I name="ArrowRight" />
              </Btn>
              <small>使用真实账号，默认不推送</small>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
const statuses: Record<string, string> = {
  active: '跟踪中',
  archived: '已归档',
  paused: '暂停中',
  expired: '已到期',
  open: '待复核',
  later: '已延期',
  decided: '已决定',
  superseded: '已替代',
};
export function Plans() {
  const { state, run, open, go } = useMate(),
    [id, select] = useState('');
  const s = state.snap,
    rules: Data[] = s.rules,
    m =
      rules.find((v) => v.id === id) ||
      rules.find((v) => v.status === 'active') ||
      rules[0],
    r = m?.versions.at(-1);
  const change = (status: string) =>
    run(
      'action',
      { type: 'status', status, id: m.id, version: r.number },
      '计划状态已更新',
    );
  const rows = s.reviews.filter((v: Data) => v.ruleId === m?.id);
  return (
    <div className="limit">
      <div className="pageLine planTitle">
        <h1 className="pageTitle">跟踪计划</h1>
        <small className="smallnote">从原判断到下一次复核</small>
        <div className="row push">
          <Btn on={() => go('channels')} icon="MessagesSquare">
            通知渠道
          </Btn>
          <Btn kind="action" icon="Plus" on={() => open('rule')}>
            设置跟踪
          </Btn>
        </div>
      </div>
      <div className="planlayout">
        <div className="timing">
          <section className="block tasks">
            <div className="tasksHead">
              <Title
                extra={
                  <Btn
                    on={() => run('action', { type: 'checkAll' }, '已请求检查')}
                  >
                    全部检查
                  </Btn>
                }
              >
                我的计划 <small className="badge gray">{rules.length}</small>
              </Title>
            </div>
            {rules.length ? (
              rules.map((v) => {
                const a = v.versions.at(-1);
                return (
                  <button
                    key={v.id}
                    className={'task ' + (v === m ? 'is' : '')}
                    onClick={() => select(v.id)}
                  >
                    <div className="row g12">
                      <Logo s={a.symbol} />
                      <div>
                        <h3>{company(a.symbol)}</h3>
                        <p>
                          {metrics[a.metric]} {ops[a.operator]} {a.threshold}
                        </p>
                      </div>
                      <I name="ChevronRight" />
                    </div>
                    <div className="sp">
                      <span className={'badge ' + (v.gap ? 'warm' : '')}>
                        {v.gap ? '待补数据' : statuses[v.status]}
                      </span>
                      <span className="s12 muted">
                        每 {a.intervalMinutes} 分钟
                      </span>
                    </div>
                  </button>
                );
              })
            ) : (
              <Empty>还没有跟踪条件</Empty>
            )}
          </section>
          <div className="tour">
            <div className="eyebrow row">
              <I name="CalendarClock" />
              投资日记
            </div>
            <h2>回顾过去七天</h2>
            <p>汇总跟踪变化、待补数据和复核决定。</p>
            <Btn kind="linebtn" on={() => open('digest')}>
              组合周复盘
            </Btn>
          </div>
        </div>
        {!m ? (
          <section className="block pad">
            <Empty>
              建立第一个跟踪计划。
              <Btn kind="action" on={() => open('rule')}>
                添加条件
              </Btn>
            </Empty>
          </section>
        ) : (
          <div className="stack g16 grow">
            <section className="monitorCard">
              <Title
                extra={
                  <Btn kind="linebtn" on={() => open('rule', { item: m })}>
                    调整条件
                  </Btn>
                }
              >
                <Logo s={r.symbol} />
                {ruleLabel(r)}
              </Title>
              <p>{r.hypothesis}</p>
              <div className="fmStats">
                <span>
                  最近读数<b>{price(m.last?.value)}</b>
                </span>
                <span>
                  检查时间<b>{date(m.lastCheck, true)}</b>
                </span>
                <span>
                  下次检查
                  <b>
                    {m.status === 'active'
                      ? date(m.nextAt, true)
                      : statuses[m.status]}
                  </b>
                </span>
              </div>
              {m.trend?.length > 1 ? (
                <Lines
                  labels={m.trend.map((x: Data) => date(x.at))}
                  series={[
                    { name: '读数', values: m.trend.map((x: Data) => x.value) },
                    { name: '提醒线', values: m.trend.map(() => r.threshold) },
                  ]}
                />
              ) : (
                <p>{m.gap || m.last?.detail || '等待建立首个有效基准。'}</p>
              )}
              <div className="row wrap">
                {m.status === 'active' && (
                  <Btn
                    kind="linebtn"
                    on={() =>
                      run('action', { type: 'check', id: m.id }, '已请求检查')
                    }
                  >
                    立即检查
                  </Btn>
                )}
                {['active', 'paused'].includes(m.status) && (
                  <Btn
                    kind="linebtn"
                    on={() =>
                      change(m.status === 'active' ? 'paused' : 'active')
                    }
                  >
                    {m.status === 'active' ? '暂停' : '恢复'}
                  </Btn>
                )}
                {m.status !== 'archived' && (
                  <Btn kind="linebtn" on={() => open('archive', { item: m })}>
                    归档
                  </Btn>
                )}
                {m.last && !m.gap && m.status === 'active' && (
                  <Btn
                    kind="linebtn"
                    on={() =>
                      run('action', { type: 'manual', id: m.id }, '已发起复核')
                    }
                  >
                    主动复核
                  </Btn>
                )}
              </div>
            </section>
            <section className="block pad">
              <Title
                extra={
                  <span className="badge gray">
                    {state.goals[m.id] ? '已关联个人目标' : '本地跟踪'}
                  </span>
                }
              >
                跟踪记录
              </Title>
              <p className="muted s14">{m.gap || state.goals[m.id]?.next}</p>
              {rows.length ? (
                rows.map((v: Data) => (
                  <button
                    className="eventButton"
                    key={v.id}
                    onClick={() => open('review', { id: v.id })}
                  >
                    <span>
                      {date(v.openedAt, true)} · {v.observation.detail}
                    </span>
                    <b>{statuses[v.state]}</b>
                  </button>
                ))
              ) : (
                <Empty>命中后将在这里保留证据和复核决定。</Empty>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
function RuleForm({ d }: { d: Data }) {
  const { state, symbol, run, close, notice, busy } = useMate(),
    v = d.item?.versions.at(-1);
  const [r, set] = useState<Data>({
    symbol: d.symbol || symbol,
    metric: d.metric || 'move',
    operator:
      d.metric === 'news' ? 'gte' : d.metric === 'weight' ? 'gt' : 'abs',
    threshold:
      d.metric === 'news'
        ? 1
        : d.metric === 'weight'
          ? state.settings.limit
          : 2,
    intervalMinutes: d.metric ? 1440 : 15,
    firstHit: true,
    keyword: '',
    hypothesis: '',
    until: 0,
    ...v,
    ...d.draft,
  });
  function update(k: string, x: any) {
    set({ ...r, [k]: x });
  }
  const [chosenTerms, chooseTerms] = useState<ThesisTerms | undefined>(
    state.terms?.[d.item?.id],
  );
  const terms: ThesisTerms = chosenTerms ?? {
    ...defaultTerms,
    direction:
      ['price', 'move'].includes(r.metric) &&
      (['lt', 'lte'].includes(r.operator) || +r.threshold < 0)
        ? 'down'
        : 'up',
  };
  const submit = async () => {
    const result = await run('rule', {
      id: d.item?.id,
      version: v?.number,
      thesis: terms,
      rule: {
        ...r,
        threshold: Number(r.threshold),
        hypothesis: r.hypothesis || ruleLabel(r),
      },
    });
    if (result) {
      close();
      notice(
        result.linked
          ? '已保存并关联个人目标'
          : '已保存本地跟踪，个人目标等待同步',
      );
    }
  };
  return (
    <Dialog title={v ? '调整条件' : '建立跟踪计划'}>
      <form
        className="stack g12"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Field label="证券代码">
          <input
            required
            value={r.symbol}
            onChange={(e) => update('symbol', e.target.value)}
          />
        </Field>
        <Field label="指标">
          <select
            value={r.metric}
            onChange={(e) => {
              const k = e.target.value;
              set({
                ...r,
                metric: k,
                operator: k === 'move' ? 'abs' : k === 'margin' ? 'lte' : 'gte',
                threshold:
                  k === 'news'
                    ? 1
                    : k === 'weight'
                      ? state.settings.limit
                      : k === 'margin'
                        ? -2
                        : k === 'price'
                          ? ''
                          : 2,
                intervalMinutes: ['move', 'price'].includes(k) ? 15 : 1440,
              });
            }}
          >
            {Object.entries(metrics).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <div className="row">
          <Field label="条件">
            <select
              disabled={r.metric === 'news'}
              value={r.operator}
              onChange={(e) => update('operator', e.target.value)}
            >
              {Object.entries(ops)
                .filter(
                  ([k]) =>
                    k !== 'abs' ||
                    !['price', 'weight', 'news'].includes(r.metric),
                )
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="阈值">
            <input
              type="number"
              step="any"
              required
              disabled={r.metric === 'news'}
              value={r.threshold ?? ''}
              onChange={(e) => update('threshold', e.target.value)}
            />
          </Field>
        </div>
        {r.metric === 'weight' && (
          <p>
            仓位监测基于已连接的只读券商账户。
            {state.settings.analysisId
              ? '当前为手动组合，请先切换组合来源。'
              : ''}
          </p>
        )}
        {r.metric === 'news' && (
          <Field label="标题关键词">
            <input
              value={r.keyword}
              onChange={(e) => update('keyword', e.target.value)}
            />
          </Field>
        )}
        {r.metric === 'margin' && (
          <p>使用本季度减上年同季的毛利率变化，下降 2 个百分点请填 −2。</p>
        )}
        <Field label="检查间隔（分钟）">
          <input
            type="number"
            min="15"
            max="10080"
            required
            value={r.intervalMinutes}
            onChange={(e) => update('intervalMinutes', +e.target.value)}
          />
        </Field>
        <Field label="到期日（可留空）">
          <input
            type="date"
            value={
              r.until ? new Date(r.until - 1).toLocaleDateString('sv-SE') : ''
            }
            onChange={(e) =>
              update(
                'until',
                e.target.value
                  ? new Date(e.target.value + 'T23:59:59').getTime()
                  : 0,
              )
            }
          />
        </Field>
        <Field label="投资判断">
          <textarea
            rows={2}
            value={r.hypothesis}
            onChange={(e) => update('hypothesis', e.target.value)}
          />
        </Field>
        <ThesisFields terms={terms} onChange={chooseTerms} />
        <p className="s13">
          按首个有效报价记录判断，目标与止损仅用于研究室复盘。
          {v && '修改后将记录新版本，保留原判断。'}
        </p>
        <label>
          <input
            type="checkbox"
            checked={r.firstHit}
            onChange={(e) => update('firstHit', e.target.checked)}
          />{' '}
          首次取数即命中时也提醒
        </label>
        <p>
          确认后同步至本人的 OpenDot 个人目标。仅检查条件，不自动调用付费模型。
        </p>
        <button disabled={busy} className="action">
          确认跟踪
        </button>
      </form>
    </Dialog>
  );
}

function Memory({ d }: { d: Data }) {
  const { state, run, busy } = useMate();
  const [text, edit] = useState(d.body || ''),
    [code, symbol] = useState(d.symbol || ''),
    [kind, set] = useState('判断');
  return (
    <Dialog title="投资记忆">
      <form
        className="stack g12"
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            await run(
              'action',
              { type: 'remember', kind, body: text, symbol: code || undefined },
              '记忆已保存',
            )
          )
            edit('');
        }}
      >
        <div className="row">
          <Field label="证券代码（可选）">
            <input
              value={code}
              onChange={(e) => symbol(e.target.value.toUpperCase())}
            />
          </Field>
          <Field label="类别">
            <select value={kind} onChange={(e) => set(e.target.value)}>
              {['判断', '复盘', '偏好', '待核实'].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </Field>
        </div>
        <textarea
          placeholder="记录你希望长期验证的判断…"
          required
          maxLength={2000}
          rows={4}
          value={text}
          onChange={(e) => edit(e.target.value)}
        />
        <button disabled={busy} className="action">
          保存到本机
        </button>
      </form>
      {state.snap.memories.map((v: Data) => (
        <div className="settingCard" key={v.id}>
          <b>
            {v.symbol} · {v.kind} · {date(v.createdAt)}
          </b>
          <p>{v.body}</p>
          <Btn
            on={() => {
              if (confirm('确认移除此条记忆？'))
                void run('action', { type: 'forget', id: v.id });
            }}
          >
            移除
          </Btn>
        </div>
      ))}
    </Dialog>
  );
}
function Review({ id }: { id: string }) {
  const { state, run, close, go } = useMate(),
    s = state.snap,
    v = s.reviews.find((r: Data) => r.id === id),
    [text, note] = useState('');
  const r =
    v && s.rules.find((x: Data) => x.id === v.ruleId)?.versions[v.version - 1];
  const act = async (type: string, data: Data = {}) => {
    if (
      await run(
        'action',
        { type, id, revision: v.revision, ...data },
        '复核记录已更新',
      )
    )
      close();
  };
  return (
    <Dialog title="复核投资判断">
      {v && r ? (
        <>
          <Title>{ruleLabel(r)}</Title>
          <p>{r.hypothesis}</p>
          <p>{v.observation.detail}</p>
          {v.previous && <p>上次 · {v.previous.detail}</p>}
          {v.observation.facts.map((f: Data) => (
            <div className="def" key={f.id}>
              <b>
                {f.label} · {f.value}
              </b>
              <span>
                {f.provider} · {date(f.asOf)}
              </span>
            </div>
          ))}
          {s.jobs
            .filter((j: Data) => j.reviewId === id)
            .map((j: Data) => (
              <section className="settingCard" key={j.id}>
                <b>研究任务 · {j.status}</b>
                <p>{j.reason}</p>
                {j.notes?.map((a: Data, i: number) => (
                  <p key={i}>
                    {a.role} · {a.text}
                  </p>
                ))}
                {j.status === 'interrupted' && j.runId && !j.cancelled && (
                  <Btn
                    on={() =>
                      run(
                        'action',
                        { type: 'resumeResearch', id: j.id },
                        '研究已继续',
                      )
                    }
                  >
                    继续研究
                  </Btn>
                )}
                {['waiting', 'pending', 'running'].includes(j.status) && (
                  <Btn
                    on={() =>
                      run(
                        'action',
                        { type: 'cancelResearch', id: j.id },
                        '已请求取消',
                      )
                    }
                  >
                    取消研究
                  </Btn>
                )}
                {j.reportId && (
                  <Btn on={() => go('research', r.symbol)}>阅读报告</Btn>
                )}
              </section>
            ))}
          {v.decision && (
            <p className="noteLine">
              复核决定 · {date(v.decision.at, true)}　{v.decision.note}
            </p>
          )}
          <div className="row">
            <span className="muted">这次提醒有帮助吗？</span>
            {[true, false].map((useful) => (
              <Btn
                key={String(useful)}
                kind={v.useful === useful ? 'subbtn sm' : 'plain sm'}
                on={() =>
                  run('action', { type: 'feedback', id, useful }, '已记录反馈')
                }
              >
                {useful ? '有帮助' : '需改进'}
              </Btn>
            ))}
          </div>
          {['open', 'later'].includes(v.state) && (
            <div className="stack g12 sectionGap">
              <div className="row wrap">
                <Btn
                  kind="subbtn"
                  on={() => act('research', { deep: false, team: false })}
                >
                  本地核对
                </Btn>
                <Btn
                  kind="linebtn"
                  on={() => {
                    if (
                      confirm(
                        '深度研究可能调用已配置的模型与数据服务并产生费用，确认继续？',
                      )
                    )
                      void act('research', { deep: true, team: false });
                  }}
                >
                  深度研究
                </Btn>
                <Btn on={() => act('defer', { until: Date.now() + 86400000 })}>
                  延期一天
                </Btn>
              </div>
              {s.modelAvailable && s.preferences.modelTeam && (
                <Btn
                  kind="linebtn"
                  on={() => {
                    if (
                      confirm(
                        '确认使用多角色复核？将调用所选模型和研究服务，可能产生费用。',
                      )
                    )
                      void act('research', { deep: true, team: true });
                  }}
                >
                  多角色复核
                </Btn>
              )}
              <textarea
                rows={3}
                onChange={(e) => note(e.target.value)}
                placeholder="记录本次复核结论"
              />
              <div className="row">
                <Btn
                  kind="action"
                  on={() =>
                    act('decide', { kind: 'keep', note: text || '维持原判断' })
                  }
                >
                  维持判断
                </Btn>
                <Btn
                  kind="linebtn"
                  on={() =>
                    act('decide', {
                      kind: 'dismiss',
                      note: text || '结束本轮提醒',
                    })
                  }
                >
                  结束本轮
                </Btn>
              </div>
            </div>
          )}
        </>
      ) : (
        <p>复核项已更新</p>
      )}
    </Dialog>
  );
}
function Share({ d }: { d: Data }) {
  const { state, close, run, go, busy } = useMate(),
    options = state.channels.filter((r: Data) => r.route);
  const [jid, set] = useState(options[0]?.jid || '');
  return (
    <Dialog title="确认发送到本人私聊">
      {options.length ? (
        <>
          <Field label="渠道">
            <select value={jid} onChange={(e) => set(e.target.value)}>
              {options.map((r: Data) => (
                <option key={r.jid} value={r.jid}>
                  {r.name}
                </option>
              ))}
            </select>
          </Field>
          <p className="noteLine">{d.summary}</p>
          <p>
            这是向真实账号发送的内容，可能含有持仓及收益数据。离线时会排队等待投递。
          </p>
          <Btn
            disabled={busy}
            kind="action"
            on={async () => {
              if (
                await run(
                  'share',
                  { jid, summary: d.summary, id: d.id, turnId: d.turnId },
                  '已加入发送队列',
                )
              )
                close();
            }}
          >
            确认发送
          </Btn>
        </>
      ) : (
        <Btn on={() => go('channels')}>先授权接收渠道</Btn>
      )}
    </Dialog>
  );
}
function ReplayAlert({ d }: { d: Data }) {
  const { run, close, busy } = useMate();
  const [limit, change] = useState(String(d.alarm?.threshold ?? 2));
  const save = async (threshold: number) => {
    if (
      await run(
        'replayAlert',
        { symbol: d.symbol, version: d.version, threshold },
        threshold ? '已设置回放提醒' : '回放提醒已取消',
      )
    )
      close();
  };
  return (
    <Dialog title={d.symbol + ' · 回放提醒'}>
      <form
        className="stack g14"
        onSubmit={(e) => {
          e.preventDefault();
          void save(+limit);
        }}
      >
        <Field label="相邻回放收盘价的绝对涨跌幅达到（%）">
          <input
            type="number"
            step="any"
            min="0.01"
            max="100"
            required
            value={limit}
            onChange={(e) => change(e.target.value)}
          />
        </Field>
        <p>
          仅对本轮历史回放有效，从下一交易日起检查，首次命中后停止。开启模拟成交与回放提醒的渠道也会收到通知。
        </p>
        <button className="action" disabled={busy}>
          确认提醒
        </button>
        {d.alarm && (
          <Btn disabled={busy} on={() => save(0)}>
            取消这条提醒
          </Btn>
        )}
      </form>
    </Dialog>
  );
}
function Brief() {
  const { run, zen, state } = useMate(),
    [text, set] = useState(''),
    [loading, start] = useState(false);
  return (
    <Dialog title="今日简报">
      <p className="pre">
        {zen
          ? 'Zen 隐私模式已隐藏简报。'
          : text || '汇总自选涨跌、近期事件、待验证判断和模拟盘盈亏。'}
      </p>
      <p className="s13 muted">
        {state.settings.timezone} · 仅预览，不发送到消息渠道
      </p>
      <div className="row wrap">
        {(['morning', 'close'] as const).map((mode) => (
          <Btn
            key={mode}
            disabled={loading || zen}
            kind={mode === 'morning' ? 'action' : 'linebtn'}
            on={async () => {
              start(true);
              const v = await run('brief', { mode });
              if (v) set(v.text);
              start(false);
            }}
          >
            {mode === 'morning' ? '每日晨报' : '盘后复盘'}
          </Btn>
        ))}
        {loading && <span role="status">正在取数…</span>}
      </div>
    </Dialog>
  );
}
export function Modals() {
  const { state, dialog, close, open, run, notice, busy } = useMate(),
    d = dialog!,
    s = state.snap;
  const act = async (op: string, args: Data = {}, ok?: string) => {
    const result = await run(op, args, ok);
    if (result === undefined) return;
    close();
    if (op === 'submit')
      notice(result.status === 'filled' ? '已模拟成交' : '委托已挂单');
  };
  switch (d.name) {
    case 'debate':
      return (
        <Suspense
          fallback={<Dialog title="深度研报">正在加载辩论面板…</Dialog>}
        >
          <DebatePanel symbol={d.symbol} />
        </Suspense>
      );
    case 'provider':
    case 'channels':
      return <NativeSettings channels={d.name === 'channels'} />;
    case 'accounts':
      return <Accounts />;
    case 'settings':
      return <Preferences />;
    case 'rule':
      return <RuleForm d={d} />;
    case 'review':
      return <Review id={d.id} />;
    case 'memory':
      return <Memory d={d} />;
    case 'share':
      return <Share d={d} />;
    case 'replayAlert':
      return <ReplayAlert d={d} />;
    case 'brief':
      return <Brief />;
    case 'digest':
      return (
        <Dialog title="组合周复盘">
          <Btn
            kind="action"
            disabled={busy}
            on={() => run('action', { type: 'digest' }, '复盘已生成')}
          >
            生成近七日复盘
          </Btn>
          {s.digests.map((v: Data) => (
            <section className="settingCard" key={v.id}>
              <h3>{v.headline}</h3>
              <small>{date(v.createdAt, true)}</small>
              {v.lines.map((l: string, i: number) => (
                <p key={i}>{l}</p>
              ))}
            </section>
          ))}
        </Dialog>
      );
    case 'activity':
      return (
        <Dialog title="助手动态与复核">
          {s.reviews.slice(0, 40).map((v: Data) => (
            <button
              key={v.id}
              className="eventButton"
              onClick={() => open('review', { id: v.id })}
            >
              {v.observation.detail}
              <b>{statuses[v.state]}</b>
            </button>
          ))}
          {s.log.slice(0, 20).map((v: Data) => (
            <div className="def" key={v.id}>
              {v.label}
              <span>{date(v.time, true)}</span>
            </div>
          ))}
          {!s.log.length && <Empty>暂无动态</Empty>}
        </Dialog>
      );
    case 'history':
      return (
        <Dialog title="投递记录">
          <p>已提交表示渠道接口已接受。发送结果未知时，不自动重复发送。</p>
          {state.records.map((v: Data) => (
            <div className="def" key={v.id + v.channel}>
              {providers[v.channel.split(':')[0]]} ·{' '}
              {events[v.kind] || '主动分享'}
              <span>
                {delivery[v.status]} · {date(v.changed, true)}
              </span>
            </div>
          ))}
          {!state.records.length && <Empty>暂无投递</Empty>}
        </Dialog>
      );
    case 'archive':
      return (
        <Dialog title="归档这项跟踪？">
          <p>将停止检查并保留历史。</p>
          <Btn
            kind="action"
            on={() =>
              act(
                'action',
                {
                  type: 'status',
                  id: d.item.id,
                  status: 'archived',
                  version: d.item.versions.at(-1).number,
                },
                '已归档',
              )
            }
          >
            确认归档
          </Btn>
        </Dialog>
      );
    case 'research':
      return (
        <Dialog title={'研究 ' + d.symbol}>
          <p>
            将由 Folio
            创建研究任务，可能调用已配置的数据源和模型并产生费用。发起后可在研究室刷新进度。
          </p>
          <Btn
            kind="action"
            disabled={busy}
            on={() => act('research', { symbol: d.symbol }, '研究任务已提交')}
          >
            发起深度研究
          </Btn>
        </Dialog>
      );
    case 'rules':
      return (
        <Dialog title="模拟交易规则">
          <p>
            报价模拟和历史回放各有独立的 100,000
            美元虚拟资金，仅支持美股整股。不借款、不卖空，不计费用、分红和利息。
          </p>
          <p>
            报价模拟按最近有效报价处理。行情可能延迟或为前次收盘价，非逐笔撮合。运行期间约每分钟检查持仓和挂单，只有更新的报价才会触发限价单。
          </p>
          <p>
            回放按标的共同历史交易日推进，先按开盘价，再按最高最低价判断限价是否触及。回放分析仅查看当前模拟账本，其他投研页面仍使用当前市场资料。
          </p>
          <p>绿涨红跌。B、S 指模拟买入和卖出，仅对交易日重合的日 K 标记。</p>
        </Dialog>
      );
    case 'reset':
      return (
        <Dialog title="重置当前模拟账户？">
          <p>
            当前持仓、成交记录和未成交委托将移至本机归档，账户重新开始。另一个模拟账户和只读组合不受影响。
          </p>
          <Btn
            kind="action"
            on={() => act('reset', { mode: d.mode }, '账户已重置')}
          >
            确认重置
          </Btn>
        </Dialog>
      );
    case 'confirmTrade':
      return (
        <Dialog title={'确认模拟' + (d.side === 'buy' ? '买入' : '卖出')}>
          <p>
            {d.mode === 'replay' ? '历史回放' : '报价模拟'} · {d.symbol} ·{' '}
            {d.qty} 股
          </p>
          <p>
            {d.limit ? '限价 $' + d.limit : '市价'} · {date(d.at, true)} 报价{' '}
            {price(d.price)} USD
          </p>
          <p>
            {d.matched ? '预计成交金额' : '挂单金额'} {price(d.amount)} USD
          </p>
          <p>{d.reason}</p>
          <p>预览 60 秒有效，仅模拟记账。</p>
          <Btn
            kind="action"
            disabled={busy}
            on={() => act('submit', { id: d.id })}
          >
            确认模拟委托
          </Btn>
        </Dialog>
      );
    case 'route':
      return (
        <Dialog title={d.title}>
          <p>{d.text}</p>
          <p>将向已选定的真实私聊提供此项服务。</p>
          <Btn
            disabled={busy}
            kind="action"
            on={() => act('route', d.data, '授权已更新')}
          >
            确认启用
          </Btn>
        </Dialog>
      );
    default:
      return null;
  }
}
