import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuthStore } from '../stores/auth';
import { UserChannelsSection } from '../components/settings/UserChannelsSection';
import { ClaudeProviderSection } from '../components/settings/ClaudeProviderSection';
import { FinancialMcp } from './FinancialMcp';
import {
  Btn,
  Dialog,
  Field,
  Tabs,
  Title,
  call,
  useMate,
  useRead,
  type Data,
} from './client';

export function NativeSettings({ channels }: { channels: boolean }) {
  const { close, refresh } = useMate(),
    [notice, tell] = useState<string | null>(null);
  return createPortal(
    <div
      className="fixed inset-0 z-40 overflow-y-auto bg-black/35 p-3 sm:p-10"
      role="dialog"
      aria-modal="true"
    >
      <div className="mx-auto max-w-4xl space-y-4 rounded-2xl bg-background p-5 text-foreground">
        <div className="flex items-center justify-between gap-4">
          <strong>
            FinMate　/　{channels ? '接入与配对' : '个人助手模型'}
          </strong>
          <button
            className="rounded-xl px-4 py-2 text-white"
            style={{ background: '#07584c' }}
            onClick={() => {
              close();
              refresh();
            }}
          >
            返回工作台
          </button>
        </div>
        {notice && <p role="status">{notice}</p>}
        {channels ? (
          <UserChannelsSection />
        ) : (
          <ClaudeProviderSection setNotice={tell} setError={tell} />
        )}
      </div>
    </div>,
    document.body,
  );
}
function Connections() {
  const { run, busy } = useMate(),
    { data, error } = useRead('connections'),
    [apiKey, key] = useState(''),
    [url, setUrl] = useState('');
  async function connect(providerId: string) {
    const response = await run('connect', { providerId }, '已提交连接请求');
    if (
      response?.verificationUrl &&
      /^https:\/\//.test(response.verificationUrl)
    )
      setUrl(response.verificationUrl);
  }
  return (
    <div className="stack g14">
      <FinancialMcp />
      <Title>行情与账户</Title>
      <p>
        报价与持仓由已连接的数据源提供。只读持仓用于计算仓位，模拟盘独立记账。
      </p>
      {error || !data ? (
        <p>{error || '读取数据源…'}</p>
      ) : (
        data.map((r: Data) => (
          <section key={r.providerId} className="settingCard">
            <Title extra={<small className="badge gray">{r.status}</small>}>
              {r.name || r.providerId}
            </Title>
            <p>
              {r.hasAccount ? '已接入账户' : r.configured ? '已配置' : '待配置'}
              　{r.routingRole || ''}
            </p>
            {r.providerId === 'massive' && (
              <Field label="Massive API Key">
                <input
                  type="password"
                  autoComplete="new-password"
                  value={apiKey}
                  onChange={(e) => key(e.target.value)}
                />
              </Field>
            )}
            <div className="row">
              {r.providerId === 'massive' ? (
                <Btn
                  kind="subbtn"
                  disabled={!apiKey || busy}
                  on={async () => {
                    if (await run('dataKey', { key: apiKey }, '已保存数据密钥'))
                      key('');
                  }}
                >
                  保存密钥
                </Btn>
              ) : (
                ['longbridge', 'yahoo'].includes(r.providerId) && (
                  <Btn
                    kind="subbtn"
                    disabled={busy}
                    on={() => connect(r.providerId)}
                  >
                    连接数据源
                  </Btn>
                )
              )}
              {r.configured && (
                <Btn
                  disabled={busy}
                  on={() => {
                    if (window.confirm('确认断开该数据源？'))
                      void run(
                        'disconnect',
                        { providerId: r.providerId },
                        '已断开',
                      );
                  }}
                >
                  断开连接
                </Btn>
              )}
            </div>
          </section>
        ))
      )}
      {url && (
        <a className="action" href={url} rel="noreferrer" target="_blank">
          前往服务商完成授权
        </a>
      )}
    </div>
  );
}
function Models() {
  const { state, run, open, busy } = useMate(),
    enabled = state.snap.modelAvailable;
  const { data, error } = useRead('models', {}, enabled),
    { data: providers } = useRead('providers', {}, enabled);
  const [choice, choose] = useState(''),
    [secret, key] = useState(''),
    [provider, pick] = useState('');
  return (
    <div className="stack g14">
      <Title>投研模型</Title>
      {!enabled ? (
        <p>
          当前为本地分析模式，不会为问答调用付费模型。使用 npm run start:pi
          启动后可在这里配置 Folio 的研究模型。
        </p>
      ) : (
        <>
          <p>
            仅在开启模型分析或确认深度研究后调用。问题与相关数据可能发送给所选服务商并产生费用。
          </p>
          <Field label="模型提供方">
            <select value={provider} onChange={(e) => pick(e.target.value)}>
              <option value="">选择服务商</option>
              {providers?.map((m: Data) => (
                <option key={m.provider} value={m.provider}>
                  {m.provider} · {m.status}
                </option>
              ))}
            </select>
          </Field>
          <Field label="服务商密钥">
            <input
              type="password"
              autoComplete="new-password"
              value={secret}
              onChange={(e) => key(e.target.value)}
            />
          </Field>
          <Btn
            kind="subbtn"
            disabled={!provider || !secret || busy}
            on={async () => {
              if (
                await run(
                  'credential',
                  { provider, key: secret },
                  '已保存至本机凭据库',
                )
              )
                key('');
            }}
          >
            保存投研密钥
          </Btn>
          <Field label="研究模型">
            <select onChange={(e) => choose(e.target.value)} value={choice}>
              <option value="">选择模型</option>
              {data?.map((v: Data, i: number) => (
                <option key={i} value={i}>
                  {v.provider} / {v.name || v.id}
                </option>
              ))}
            </select>
          </Field>
          <Btn
            disabled={choice === '' || busy}
            kind="action"
            on={() =>
              run(
                'selectModel',
                { provider: data[+choice].provider, modelId: data[+choice].id },
                '已切换模型',
              )
            }
          >
            应用模型
          </Btn>
          {error}
        </>
      )}
      <Title>个人助手</Title>
      <p>
        OpenDot
        常规对话的提供方独立管理，不会在两个凭据库之间复制密钥。投资私聊指令默认只用本机工具。
      </p>
      <Btn kind="linebtn" on={() => open('provider')}>
        管理个人助手模型
      </Btn>
    </div>
  );
}
export function Accounts() {
  const { state, run, busy, close } = useMate();
  const { data, error } = useRead('accounts');
  const [tab, set] = useState(0),
    [source, mode] = useState(0),
    [text, type] = useState(''),
    [name, title] = useState('我的研究组合');
  const [draft, preview] = useState<Data>(),
    [cash, amount] = useState<string | undefined>(),
    [selection, choose] = useState<string>(state.settings.analysisId || '');
  const list: Data[] = data || [];
  const current = list.find((a) => a.id === selection);
  const request = { text, source: source ? 'csv' : 'paste' };
  const value = cash ?? String(current?.cash ?? '');
  async function save() {
    if (tab && !draft) return;
    const result = tab
      ? await run(
          'import',
          { ...request, name, cash: Number(cash) },
          '已保存手动组合',
        )
      : await run(
          'selectAccount',
          { id: selection, cash: selection ? +value : 0 },
          '已更新组合来源',
        );
    if (result) close();
  }
  return (
    <Dialog title="组合来源">
      <Tabs
        value={tab}
        options={['选择账户', '导入持仓']}
        on={(i) => {
          set(i);
          amount(undefined);
        }}
      />
      <form
        className="stack g12 sectionGap"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <p>
          当前选择用于简报、组合和助手问答。手动持仓按最新有效报价估值，查询行情时会向数据源提供证券代码。仓位跟踪规则始终读取券商账户。
        </p>
        {tab === 0 ? (
          <>
            <Field label="用于分析的账户">
              <select
                value={selection}
                onChange={(e) => {
                  choose(e.target.value);
                  amount(undefined);
                }}
              >
                <option value="">已连接的只读券商账户</option>
                {list.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} · {v.count} 项
                  </option>
                ))}
              </select>
            </Field>
            {error && <p>{error}</p>}
            {selection && (
              <Field label="现金余额（USD）">
                <input
                  type="number"
                  required
                  min="0"
                  step=".01"
                  value={value}
                  onChange={(e) => amount(e.target.value)}
                />
              </Field>
            )}
            <button
              className="action"
              disabled={busy || (!!selection && !current)}
            >
              应用选择
            </button>
          </>
        ) : (
          <>
            <Field label="组合名称">
              <input
                required
                maxLength={60}
                value={name}
                onChange={(e) => title(e.target.value)}
              />
            </Field>
            <Field label="现金余额（USD）">
              <input
                type="number"
                required
                step=".01"
                min="0"
                value={cash ?? ''}
                onChange={(e) => amount(e.target.value)}
              />
            </Field>
            <Tabs
              options={['逐行粘贴', 'CSV']}
              value={source}
              on={(v) => {
                mode(v);
                preview(undefined);
              }}
            />
            <Field label="美股代码、数量、每股成本（美元），最多 20 行">
              <textarea
                rows={5}
                required
                maxLength={12000}
                value={text}
                onChange={(e) => {
                  type(e.target.value);
                  preview(undefined);
                }}
                placeholder={
                  source
                    ? 'symbol,quantity,costPrice,currency\nAAPL.US,10,150,USD'
                    : 'AAPL.US 10 150 USD\nMSFT.US 8 320 USD'
                }
              />
            </Field>
            {!draft ? (
              <Btn
                kind="subbtn"
                disabled={busy || !text.trim()}
                on={async () => preview(await run('importPreview', request))}
              >
                预览解析结果
              </Btn>
            ) : (
              <>
                {draft.rows.map((h: Data, i: number) => (
                  <div className="settingCard" key={i}>
                    <b>
                      {h.symbol}　{h.quantity} 股
                    </b>{' '}
                    · 成本 {h.costPrice ?? '—'} USD{' '}
                    <p className="neg">{h.issues.join(' · ')}</p>
                  </div>
                ))}
                {draft.warnings?.map((w: string, i: number) => (
                  <p key={i}>{w}</p>
                ))}
                <button
                  className="action"
                  disabled={
                    busy || draft.rows.some((h: Data) => h.issues.length)
                  }
                >
                  确认保存到 Folio 并用于分析
                </button>
              </>
            )}
          </>
        )}
      </form>
    </Dialog>
  );
}
function BriefPreferences({
  v,
  edit,
}: {
  v: Data;
  edit: (value: Data) => void;
}) {
  const { state, zen } = useMate();
  const [loading, setLoading] = useState(''),
    [preview, show] = useState<{ zone: string; text: string }>();
  const [timezones] = useState(() =>
    Array.from(
      new Set([
        v.timezone,
        'Asia/Shanghai',
        'Asia/Hong_Kong',
        'Asia/Tokyo',
        'America/New_York',
        'America/Los_Angeles',
        'Europe/London',
        'UTC',
        ...(Intl.supportedValuesOf?.('timeZone') ?? []),
      ]),
    ),
  );
  const subscribed = state.channels.filter((c: Data) => c.route?.brief).length;
  const time = (key: 'daily' | 'close', label: string) => {
    const h = key + 'Hour',
      m = key + 'Minute';
    return (
      <Field label={label}>
        <input
          type="time"
          disabled={key === 'close' && !v.closeEnabled}
          required
          value={[v[h], v[m]].map((n) => String(n).padStart(2, '0')).join(':')}
          onChange={(event) => {
            if (!event.target.value) return;
            const [hour, minute] = event.target.value.split(':').map(Number);
            edit({ ...v, [h]: hour, [m]: minute });
          }}
        />
      </Field>
    );
  };
  async function read(mode: 'morning' | 'close') {
    setLoading(mode);
    show(undefined);
    try {
      const result = await call('brief', { mode, timezone: v.timezone });
      show({ zone: v.timezone, text: result.text });
    } catch (e) {
      show({ zone: v.timezone, text: (e as Error).message });
    } finally {
      setLoading('');
    }
  }
  return (
    <section className="settingCard fmBriefPrefs stack g12">
      <Title extra={<small>{subscribed} 个私聊已订阅</small>}>定时简报</Title>
      <Field label="简报、日历与渠道静默时区">
        <select
          value={v.timezone}
          onChange={(e) => edit({ ...v, timezone: e.target.value })}
        >
          {timezones.map((zone) => (
            <option key={zone} value={zone}>
              {zone}
            </option>
          ))}
        </select>
      </Field>
      <div className="row">
        {time('daily', '每日晨报')}
        {time('close', '盘后复盘')}
      </div>
      <label>
        <input
          type="checkbox"
          checked={v.closeEnabled}
          onChange={(e) => edit({ ...v, closeEnabled: e.target.checked })}
        />{' '}
        每天加发盘后复盘
      </label>
      <small>
        默认使用本机时区。保存后按所选时区每日投递，请在「消息渠道」开启每日简报。持仓相关事件和模拟盈亏需在私聊单独授权。
      </small>
      {zen ? (
        <small>隐私模式下已隐藏简报预览。</small>
      ) : (
        <>
          <div className="row">
            <Btn
              icon="Sunrise"
              kind="subbtn sm"
              disabled={!!loading}
              on={() => read('morning')}
            >
              {loading === 'morning' ? '汇总中…' : '预览今日晨报'}
            </Btn>
            <Btn
              icon="LineChart"
              kind="linebtn sm"
              disabled={!!loading}
              on={() => read('close')}
            >
              {loading === 'close' ? '汇总中…' : '预览盘后复盘'}
            </Btn>
          </div>
          <small>预览完整内容，仅在本机显示，不会推送。</small>
          {preview && preview.zone === v.timezone && (
            <pre role="status">{preview.text}</pre>
          )}
        </>
      )}
    </section>
  );
}

export function Preferences() {
  const { state, dialog, run, busy, close, open } = useMate(),
    [tab, set] = useState<number>(dialog?.tab || 0);
  const [v, edit] = useState<Data>({
    ...state.snap.preferences,
    ...state.settings,
    limit: dialog?.limit ?? state.settings.limit,
  });
  const logout = useAuthStore((s) => s.logout);
  const duplicateTime =
    v.closeEnabled &&
    v.dailyHour === v.closeHour &&
    v.dailyMinute === v.closeMinute;
  const field = (key: string, label: string, max: number, min = 0) => (
    <Field key={key} label={label}>
      <input
        type="number"
        min={min}
        max={max}
        step={key === 'limit' ? 'any' : 1}
        required
        value={v[key]}
        onChange={(e) => edit({ ...v, [key]: +e.target.value })}
      />
    </Field>
  );
  return (
    <Dialog title="偏好与连接">
      <Tabs
        options={['投资偏好', '数据源', '模型', '账号']}
        value={tab}
        on={set}
      />
      {tab === 0 ? (
        <form
          className="stack g12 sectionGap"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              !duplicateTime &&
              (await run('preferences', v, '投资偏好已更新'))
            )
              close();
          }}
        >
          {Object.entries({
            focus: '关注方向',
            horizon: '投资期限',
            constraints: '约束与风险偏好',
          }).map(([k, l]) => (
            <Field key={k} label={l}>
              <input
                value={v[k]}
                onChange={(e) => edit({ ...v, [k]: e.target.value })}
              />
            </Field>
          ))}
          {field('limit', '单股仓位参考线 %', 100, 0.01)}
          <small>仅用于分析和新建草稿，不会自行改变已确认的提醒。</small>
          {field('lossThreshold', '连续失效提醒阈值（条）', 20, 1)}
          <BriefPreferences v={v} edit={edit} />
          {duplicateTime && (
            <small className="neg" role="alert">
              晨报和盘后复盘请设置不同的投递时间。
            </small>
          )}
          <div className="row">
            {field('quietFrom', '静默起点（时）', 23)}
            {field('quietTo', '静默终点（时）', 23)}
          </div>
          <div className="row">
            {field('dailyLimit', '每日通知上限', 25)}
            {field('weeklyHour', '每周复盘（时）', 23)}
          </div>
          <div className="row">
            {field('researchLimit', '每日深度复核上限', 10)}
            <Field label="复盘日">
              <select
                value={v.weeklyDay}
                onChange={(e) => edit({ ...v, weeklyDay: +e.target.value })}
              >
                {['日', '一', '二', '三', '四', '五', '六'].map((d, i) => (
                  <option key={i} value={i}>
                    星期{d}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {state.snap.modelAvailable && (
            <label>
              <input
                type="checkbox"
                checked={v.modelTeam}
                onChange={(e) => edit({ ...v, modelTeam: e.target.checked })}
              />{' '}
              允许多角色复核公开指标，每次可能额外调用三次模型并产生费用
            </label>
          )}
          <label>
            <input
              type="checkbox"
              checked={v.weeklyEnabled}
              onChange={(e) => edit({ ...v, weeklyEnabled: e.target.checked })}
            />{' '}
            每周{['日', '一', '二', '三', '四', '五', '六'][v.weeklyDay]}
            自动复盘
          </label>
          <label>
            <input
              type="checkbox"
              checked={v.desktop}
              onChange={(e) => edit({ ...v, desktop: e.target.checked })}
            />{' '}
            本机桌面通知
          </label>
          <button disabled={busy || duplicateTime} className="action">
            保存偏好
          </button>
        </form>
      ) : tab === 1 ? (
        <Connections />
      ) : tab === 2 ? (
        <Models />
      ) : (
        <div className="stack g16 sectionGap">
          <Title>{state.uid}</Title>
          <p>
            本机个人工作台 ·
            网页关闭后，启动终端保持运行时仍会检查计划。退出登录不会删除本地记录或停用已配置的通知。
          </p>
          <Btn kind="linebtn" on={() => open('memory')}>
            管理投资记忆
          </Btn>
          <Btn kind="linebtn" on={() => open('channels')}>
            渠道账号与配对
          </Btn>
          <Btn
            kind="subbtn"
            on={() => {
              void logout().then(() => location.assign('/login'));
            }}
          >
            退出登录
          </Btn>
        </div>
      )}
    </Dialog>
  );
}
