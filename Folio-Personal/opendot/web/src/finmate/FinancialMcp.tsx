import { useState } from 'react';
import { Btn, Field, Title, call, date, useMate, useRead } from './client';

const statuses = {
  connected: ['已连接', ''],
  demo: ['演示模式', 'warm'],
  disabled: ['已停用', 'gray'],
  auth: ['待授权', 'warm'],
  error: ['异常', 'warm'],
  idle: ['未连接', 'gray'],
};
const transports = { demo: '内建', http: 'HTTP', stdio: 'stdio' };
type Preset = {
  key: string;
  label: string;
  transport: keyof typeof transports;
  oauth: boolean;
};
type Tool = { name: string; fields: string[]; required: string[] };
type Server = {
  id: string;
  name: string;
  preset: string;
  enabled: boolean;
  status: keyof typeof statuses;
  tools: Tool[];
  blocked: number;
  issue?: string;
  checkedAt?: number;
};
type Catalog = { presets: Preset[]; servers: Server[]; configIssue?: string };

export function FinancialMcp() {
  const { refresh, busy } = useMate();
  const { data, error }: { data?: Catalog; error?: string } =
    useRead('mcpList');
  const [adding, setAdding] = useState(false);
  const showForm = adding || !data?.servers.length;
  return (
    <section className="settingCard fmMcp stack g12">
      <Title extra={<span className="badge">只读</span>}>
        数据源与 MCP 扩展
      </Title>
      {error ? (
        <div className="sp g8">
          <span className="mcpError" role="alert">
            {error}
          </span>
          <Btn on={refresh} icon="RefreshCw" disabled={busy}>
            重试
          </Btn>
        </div>
      ) : !data ? (
        <span role="status">正在读取可用扩展…</span>
      ) : (
        <>
          {data.configIssue && <p className="mcpError">{data.configIssue}</p>}
          {data.servers.map((server) => (
            <ServerPanel
              key={server.id}
              server={server}
              preset={data.presets.find((p) => p.key === server.preset)}
            />
          ))}
          {!data.presets.length ? (
            <small>暂时没有可选的扩展预设。</small>
          ) : showForm ? (
            <AddSource
              presets={data.presets}
              done={() => setAdding(false)}
              canCancel={!!data.servers.length}
            />
          ) : (
            <Btn
              icon="Plus"
              kind="linebtn"
              disabled={busy}
              on={() => setAdding(true)}
            >
              添加 MCP 扩展
            </Btn>
          )}
          <small>
            更多 HTTP、stdio 预设和凭据由本机管理员通过 FINMATE_MCP_SERVERS
            配置。
          </small>
        </>
      )}
    </section>
  );
}

function AddSource({
  presets,
  done,
  canCancel,
}: {
  presets: Preset[];
  done: () => void;
  canCancel: boolean;
}) {
  const { run, busy } = useMate();
  const [key, select] = useState('');
  const [name, setName] = useState('');
  const preset =
    presets.find((p) => p.key === key) ??
    presets.find((p) => p.transport === 'demo') ??
    presets[0];
  return (
    <form
      className="stack g8"
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          await run(
            'mcpAdd',
            { preset: preset.key, name: name.trim() || preset.label },
            '已添加扩展',
          )
        )
          done();
      }}
    >
      <Field label="扩展预设">
        <select
          value={preset.key}
          disabled={busy}
          onChange={(e) => select(e.target.value)}
        >
          {presets.map((p) => (
            <option value={p.key} key={p.key}>
              {p.label} · {transports[p.transport]}
              {p.oauth ? ' / OAuth' : ''}
            </option>
          ))}
        </select>
      </Field>
      <small>
        {preset.oauth
          ? '请在长桥授权页仅授予行情读取权限，再回来刷新工具。停用、删除或重启服务后需重新授权。'
          : preset.transport === 'demo'
            ? '无需密钥，可用模拟报价试用只读工具。'
            : '添加后将使用管理员配置的连接。'}
      </small>
      <Field label="显示名称（可选）">
        <input
          value={name}
          disabled={busy}
          maxLength={40}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
          placeholder={preset.label}
        />
      </Field>
      <div className="row">
        <button type="submit" className="action" disabled={busy}>
          添加并启用
        </button>
        {canCancel && (
          <Btn on={done} disabled={busy}>
            取消
          </Btn>
        )}
      </div>
    </form>
  );
}

function ServerPanel({ server, preset }: { server: Server; preset?: Preset }) {
  const { busy, run, notice, zen } = useMate();
  const [fallback, setFallback] = useState('');
  const [calling, setCalling] = useState(false);
  const { id, enabled, status, tools } = server;
  const [label, tone] = statuses[status];
  const available = enabled && (status === 'connected' || status === 'demo');
  const locked = busy || calling;

  async function authorize() {
    // Reserve a tab during the click so the async OAuth request doesn't lose user activation.
    setFallback('');
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    const auth = await run('mcpAuthorize', { id });
    if (!auth) {
      tab?.close();
      return;
    }
    try {
      const url = new URL(auth.url);
      if (url.protocol !== 'https:' || url.username || url.password)
        throw Error();
      if (tab && !tab.closed) tab.location.replace(url.href);
      else setFallback(url.href);
    } catch {
      tab?.close();
      notice('授权地址无效，请检查扩展预设。');
    }
  }

  return (
    <article className="mcpServer stack g8">
      <div className="sp g8">
        <strong>{server.name}</strong>
        <span className={'badge ' + tone}>
          <i className="bul" />
          {label}
        </span>
      </div>
      <small>
        {preset?.label ?? server.preset}
        {available && ' · ' + tools.length + ' 个只读工具'}
        {server.blocked > 0 && ' · 已过滤 ' + server.blocked + ' 项'}
        {!!server.checkedAt && ' · ' + date(server.checkedAt)}
      </small>
      {server.issue && (
        <span role="alert" className="mcpError">
          {zen ? '已隐藏错误详情' : server.issue}
        </span>
      )}
      <div className="mcpActions">
        <Btn
          disabled={locked}
          on={() => {
            setFallback('');
            void run('mcpToggle', { id, enabled: !enabled });
          }}
        >
          {enabled ? '停用' : '启用'}
        </Btn>
        {enabled && (
          <Btn
            disabled={locked}
            icon="RefreshCw"
            on={() => {
              setFallback('');
              void run('mcpRefresh', { id }, '已更新连接状态与工具列表');
            }}
          >
            刷新工具
          </Btn>
        )}
        {enabled && preset?.oauth && !available && (
          <Btn disabled={locked} icon="ArrowUpRight" on={authorize}>
            前往授权
          </Btn>
        )}
        <Btn
          kind="plain mcpRemove"
          disabled={locked}
          on={() => {
            if (
              window.confirm('确认从 FinMate 删除扩展“' + server.name + '”？')
            )
              void run('mcpRemove', { id }, '已删除扩展');
          }}
        >
          删除
        </Btn>
      </div>
      {enabled && preset?.oauth && !available && (
        <small>
          {fallback && (
            <a target="_blank" rel="noopener noreferrer" href={fallback}>
              手动打开授权页
            </a>
          )}
          完成授权后请返回此处，点击“刷新工具”。
        </small>
      )}
      {available &&
        (tools.length ? (
          <details>
            <summary>试用只读工具</summary>
            <Tester
              key={server.checkedAt}
              id={id}
              tools={tools}
              locked={locked}
              calling={calling}
              setCalling={setCalling}
            />
          </details>
        ) : (
          <small>未发现可用的只读工具，请刷新工具列表。</small>
        ))}
    </article>
  );
}

const filterExample = 'map({symbol,last_done})';
const example = (tool: Tool) =>
  tool.fields.includes('symbols')
    ? '{"symbols":["NVDA.US"]}'
    : tool.fields.includes('symbol')
      ? '{"symbol":"NVDA.US"}'
      : '{}';

function Tester({
  id,
  tools,
  locked,
  calling,
  setCalling,
}: {
  id: string;
  tools: Tool[];
  locked: boolean;
  calling: boolean;
  setCalling: (v: boolean) => void;
}) {
  const { zen } = useMate();
  const [name, choose] = useState('');
  const tool =
    tools.find((t) => t.name === name) ??
    tools.find((t) => t.name === 'quote') ??
    tools[0];
  const [raw, setRaw] = useState(() => example(tool));
  const [jq, setJq] = useState('');
  const [result, show] = useState('');
  const [error, report] = useState('');
  function reset() {
    show('');
    report('');
  }
  async function query() {
    if (locked) return;
    reset();
    let args: unknown;
    try {
      args = JSON.parse(raw);
    } catch {
      return report('参数格式有误，请使用带双引号的 JSON 对象。');
    }
    if (!args || typeof args !== 'object' || Array.isArray(args))
      return report('工具参数应为 JSON 对象。');
    const keys = new Set(Object.keys(args));
    if (keys.has('_jq')) return report('请把 _jq 填在下方过滤框中。');
    const missing = tool.required.filter((k) => !keys.has(k));
    if (missing.length) return report('请填写必需参数 ' + missing.join('、'));
    setCalling(true);
    try {
      const answer = await call('mcpCall', {
        id,
        tool: tool.name,
        args,
        ...(jq.trim() ? { jq: jq.trim() } : {}),
      });
      show(
        zen
          ? 'Zen 模式已隐藏查询结果'
          : JSON.stringify(answer.result ?? null, null, 2),
      );
    } catch (e) {
      report(
        !zen && e instanceof Error
          ? e.message
          : '查询失败，请检查工具参数和连接状态。',
      );
    } finally {
      setCalling(false);
    }
  }
  return (
    <form
      className="stack g8"
      onSubmit={(e) => {
        e.preventDefault();
        void query();
      }}
    >
      <Field label="工具名称">
        <select
          value={tool.name}
          disabled={locked}
          onChange={(e) => {
            const next = tools[e.target.selectedIndex];
            choose(next.name);
            setRaw(example(next));
            setJq('');
            reset();
          }}
        >
          {tools.map((t) => (
            <option key={t.name} value={t.name}>
              {t.name}
            </option>
          ))}
        </select>
      </Field>
      {!!tool.fields.length && (
        <small>
          参数{' '}
          {tool.fields
            .map((k) => k + (tool.required.includes(k) ? '（必填）' : ''))
            .join('、')}
        </small>
      )}
      <Field label="查询参数（JSON）">
        <textarea
          rows={3}
          value={raw}
          spellCheck={false}
          disabled={locked}
          onChange={(e) => {
            setRaw(e.target.value);
            reset();
          }}
        />
      </Field>
      {tool.fields.includes('_jq') && (
        <Field label="_jq 过滤（可选）">
          <input
            value={jq}
            maxLength={1024}
            placeholder={filterExample}
            spellCheck={false}
            autoComplete="off"
            disabled={locked}
            onChange={(e) => {
              setJq(e.target.value);
              reset();
            }}
          />
        </Field>
      )}
      <small>参数会发送给所选服务，请勿输入密码或密钥。</small>
      <button type="submit" disabled={locked || !raw.trim()} className="subbtn">
        {calling ? '正在查询…' : '运行只读查询'}
      </button>
      {error && (
        <span className="mcpError" role="alert">
          {error}
        </span>
      )}
      {result && (
        <div role="status">
          {zen ? (
            'Zen 模式已隐藏查询结果'
          ) : (
            <pre tabIndex={0} aria-label="查询结果">
              {result}
            </pre>
          )}
        </div>
      )}
    </form>
  );
}
