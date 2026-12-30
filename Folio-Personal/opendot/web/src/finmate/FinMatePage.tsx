import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/auth';
import { useTheme } from '../hooks/useTheme';
import { Sun, Moon } from 'lucide-react';
import {
  Art,
  Btn,
  Context,
  I,
  call,
  nav,
  type Data,
  type View,
} from './client';
import { Today, Portfolio, Research } from './Workspace';
import { Assistant } from './Assistant';
import { Market } from './Market';
import { Channels, Plans, Modals } from './Personal';
import original from './styles.css?inline';
import pro from './pro.css?inline';
import appStyles from './unified.css?inline';
import marketStyles from './market-chart.css?inline';
import wealthStyles from './wealth.css?inline';
import themeStyles from './theme.css?inline';
import allocationStyles from './allocation.css?inline';
import csvStyles from './trade-csv.css?inline';
import mcpStyles from './financial-mcp.css?inline';
import debateStyles from './debate.css?inline';
import calendarStyles from './calendar.css?inline';
import thesisStyles from './thesis-review.css?inline';
import briefStyles from './briefs.css?inline';
import alps from './alps.png';
import chip from './silicon.png';

const css =
  (original + '\n' + pro)
    .replaceAll(':root', '.fm-ui')
    .replace(/html,\s*body|(?<![-\w])body(?=[\s\[{])/g, '.fm-ui') +
  '\n.fm-ui{--alps:url("' +
  alps +
  '");--chip:url("' +
  chip +
  '")}' +
  [
    appStyles,
    themeStyles,
    marketStyles,
    allocationStyles,
    csvStyles,
    wealthStyles,
    mcpStyles,
    debateStyles,
    calendarStyles,
    thesisStyles,
    briefStyles,
  ].join('\n');
const views = {
  today: Today,
  ask: Assistant,
  market: Market,
  research: Research,
  portfolio: Portfolio,
  plans: Plans,
  channels: Channels,
};
export default function FinMatePage() {
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === 'dark';
  const [zen, setZen] = useState(() => {
    try {
      return localStorage.getItem('finmate.zen') === '1';
    } catch {
      return false;
    }
  });
  const { user, logout } = useAuthStore(),
    host = useRef<HTMLDivElement>(null),
    [shadow, setShadow] = useState<ShadowRoot>();
  const [state, setState] = useState<Data>({}),
    [epoch, bump] = useState(0),
    [symbol, setSymbol] = useState('NVDA.US');
  const [dialog, setDialog] = useState<Data | null>(null),
    [toast, tell] = useState(''),
    [busy, lock] = useState(false);
  const [showReplay, setReplay] = useState(false);
  const [order, setOrder] = useState<Data>();
  const [problem, setProblem] = useState(''),
    [ready, setReady] = useState(false);
  const seq = useRef(0),
    submitting = useRef(false),
    timer = useRef<number>(0);
  const location = useLocation(),
    navigate = useNavigate(),
    route = location.pathname.split('/')[2] as View;
  const page: View = Object.hasOwn(nav, route) ? route : 'today',
    ViewComponent = views[page];
  const notice = useCallback((s: string) => {
    tell(s);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => tell(''), 4000);
  }, []);
  const reload = useCallback(async () => {
    const id = ++seq.current;
    try {
      const data = await call('state');
      if (seq.current !== id) return;
      setState((prev) => ({
        ...data,
        thread: prev.thread,
        threads: data.threads?.map((t: Data) =>
          prev.threads?.find(
            (p: Data) => p.id === t.id && p.at === t.at && p.turns,
          )
            ? { ...prev.threads.find((p: Data) => p.id === t.id), ...t }
            : t,
        ),
      }));
      setProblem('');
      setReady(true);
    } catch (e) {
      if (id === seq.current) {
        setProblem((e as Error).message);
        if ((e as Error).name === 'AccessDenied') {
          setState({});
          setDialog(null);
          setReady(false);
        }
      }
    }
  }, []);
  const refresh = useCallback(() => {
    bump((i) => i + 1);
    void reload();
  }, [reload]);
  useEffect(() => {
    const node = host.current!;
    setShadow(node.shadowRoot || node.attachShadow({ mode: 'open' }));
    void reload();
    const tick = window.setInterval(() => {
      if (!document.hidden && !submitting.current) void reload();
    }, 15000);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(timer.current);
      seq.current++;
    };
  }, [reload]);
  useEffect(() => {
    document.title = nav[page][0] + ' · FinMate';
    host.current?.scrollTo(0, 0);
  }, [page]);
  const close = () => setDialog(null),
    open = (name: string, params: Data = {}) => {
      if (zen && ['accounts', 'confirmTrade'].includes(name)) {
        notice('请先关闭 Zen 隐私模式，再核对账户和金额');
        return;
      }
      if (name === 'showReplay') {
        setReplay(true);
        return;
      }
      if (name === 'orderDraft') {
        setOrder(params.order);
        return;
      }
      tell('');
      setDialog({ ...params, name });
    };
  const go = (v: View, s?: string) => {
    close();
    setOrder(undefined);
    setReplay(false);
    if (s && v !== 'ask') setSymbol(s);
    if (v === 'ask' && s) setState((prev) => ({ ...prev, thread: s }));
    navigate('/finmate/' + v);
    host.current?.scrollTo(0, 0);
  };
  async function run(op: string, args: Data = {}, ok?: string) {
    if (submitting.current) {
      notice('正在处理上一项请求');
      return;
    }
    submitting.current = true;
    lock(true);
    try {
      const result = await call(op, args);
      if (ok) notice(ok);
      if (op !== 'preview') refresh();
      return result ?? true;
    } catch (e) {
      notice((e as Error).message);
      return undefined;
    } finally {
      submitting.current = false;
      lock(false);
    }
  }
  async function question(text: string, thread?: string, model = false) {
    if (!text.trim()) return;
    const result = await run('ask', { text, thread, model });
    if (result) {
      setState((prev) => ({
        ...prev,
        thread: result.id,
        threads: [
          result,
          ...(prev.threads || [])
            .filter((x: Data) => x.id !== result.id)
            .map(({ id, title, at, pinned }: Data) => ({
              id,
              title,
              at,
              pinned,
            })),
        ],
      }));
      go('ask');
      const target = result.turns?.at(-1)?.symbols?.[0];
      if (target && /多空辩论|深度研报|多空分析/.test(text)) {
        open('debate', { symbol: target });
      }
      return result.id as string;
    }
  }
  const uid = user?.display_name || user?.username || '朋友';
  const can = ready && state.bound;
  return (
    <div
      ref={host}
      style={{
        height: '100dvh',
        overflowY: 'auto',
        colorScheme: resolvedTheme,
      }}
    >
      {shadow &&
        createPortal(
          <Context.Provider
            value={{
              state: {
                ...state,
                uid,
                ownerId: user?.id,
                order,
                toast,
                showReplay,
              },
              dark,
              zen,
              epoch,
              page,
              symbol,
              dialog,
              busy,
              go,
              open,
              close,
              refresh,
              notice,
              run,
              question,
            }}
          >
            <style>{css}</style>
            <div
              className="fm-ui"
              data-view={page}
              data-theme={resolvedTheme}
              data-zen={zen}
            >
              <header className="head">
                <div className="headin">
                  <button className="brand" onClick={() => go('today')}>
                    <Art name="mark" />
                    <b>FinMate</b>
                  </button>
                  {can && (
                    <nav className="nav">
                      {(Object.keys(nav) as View[]).map((k) => (
                        <a
                          key={k}
                          href={'/finmate/' + k}
                          onClick={(e) => {
                            e.preventDefault();
                            go(k);
                          }}
                          aria-current={page === k ? 'page' : undefined}
                        >
                          <I name={nav[k][2]} />
                          <span className="navFull">{nav[k][0]}</span>
                          <span className="navMini">{nav[k][1]}</span>
                          {k === 'channels' && state.failed > 0 && (
                            <em>{state.failed}</em>
                          )}
                        </a>
                      ))}
                    </nav>
                  )}
                  <div className="fl actions">
                    <button
                      type="button"
                      className="icon fmZen"
                      aria-pressed={zen}
                      aria-label="Zen 隐私模式"
                      title={
                        zen ? '关闭 Zen · 显示金额' : '开启 Zen · 隐藏金额'
                      }
                      onClick={() => {
                        setZen(!zen);
                        if (!zen) close();
                        try {
                          localStorage.setItem('finmate.zen', zen ? '0' : '1');
                        } catch {
                          /* Keep the in-memory toggle in private browsing. */
                        }
                        notice(
                          zen ? '金额已显示' : 'Zen 已开启 · 账户金额已隐藏',
                        );
                      }}
                    >
                      <I name={zen ? 'EyeOff' : 'Eye'} />
                    </button>
                    <button
                      className="icon"
                      type="button"
                      title={dark ? '切换浅色' : '切换深色'}
                      aria-label={dark ? '切换浅色' : '切换深色'}
                      onClick={() => setTheme(dark ? 'light' : 'dark')}
                    >
                      {dark ? <Sun className="ic" /> : <Moon className="ic" />}
                    </button>
                    <button
                      className="demo xs"
                      onClick={() => can && open('settings')}
                    >
                      <i
                        className="bul"
                        style={{ color: problem ? '#e78039' : '#178e70' }}
                      />
                      {problem ? '服务异常' : busy ? '处理中…' : '个人工作台'}{' '}
                      <I name="ChevronDown" />
                    </button>
                    {can && (
                      <>
                        <div className="sep" />
                        <Btn
                          icon="Bell"
                          title="动态与复核"
                          on={() => open('activity')}
                          kind={
                            'icon notification ' + (state.pending ? '' : 'done')
                          }
                        />
                        <button
                          className="person xs"
                          aria-label="偏好与设置"
                          onClick={() => open('settings')}
                        >
                          <Art name="avatar" />
                          <I name="ChevronDown" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </header>
              {can ? (
                <>
                  {state.snap.serviceIssue && (
                    <div className="statusBand">
                      跟踪服务提示 · {state.snap.serviceIssue}
                    </div>
                  )}
                  {problem && (
                    <div className="statusBand">
                      连接中断，以下为上次同步内容。{problem}{' '}
                      <Btn on={refresh}>重试</Btn>
                    </div>
                  )}
                  <main>
                    <ViewComponent />
                  </main>
                  {dialog && <Modals key={dialog.name} />}
                </>
              ) : (
                <div className="entry heroBand">
                  <section className="limit">
                    <h1 className="dayTitle">
                      你好，{uid}
                      <span>。</span>
                    </h1>
                    <p className="lead">
                      {problem ||
                        (!ready
                          ? '正在连接本机投研服务…'
                          : '将你的研究记录、持仓与个人助手关联到当前账号。')}
                      <br />
                      私聊通知默认关闭，需由你选择接收渠道。
                    </p>
                    {problem ? (
                      <div className="row">
                        <Btn kind="action" icon="RefreshCw" on={refresh}>
                          重新连接
                        </Btn>
                        <Btn
                          kind="linebtn"
                          on={() =>
                            void logout().then(() =>
                              window.location.assign('/login'),
                            )
                          }
                        >
                          切换账号
                        </Btn>
                      </div>
                    ) : (
                      ready && (
                        <Btn
                          kind="action"
                          icon="ShieldCheck"
                          disabled={busy}
                          on={() => run('grant')}
                        >
                          {busy ? '请在本机确认…' : '关联我的本机资料'}
                        </Btn>
                      )
                    )}
                  </section>
                </div>
              )}
              {busy && <div className="loadingBar" />}
              <div id="toast" role="status" className={toast ? 'visible' : ''}>
                {toast}
              </div>
            </div>
          </Context.Provider>,
          shadow,
        )}
    </div>
  );
}
