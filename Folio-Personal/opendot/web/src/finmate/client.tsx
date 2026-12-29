import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  type ReactNode,
} from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CandlestickChart as ChartCandlestick,
  ChevronRight,
  ChevronDown,
  MessageSquareText,
  Settings,
  Plus,
  Sunrise,
  RefreshCw,
  Check,
  X,
  Eye,
  EyeOff,
  Search,
  BookOpen,
  Wallet,
  Compass,
  Coins,
  Target,
  Brain,
  Sparkles,
  SlidersHorizontal,
  Bell,
  ShieldCheck,
  LineChart,
  Send,
  Play,
  Radar,
  PieChart,
  MessagesSquare,
  SquarePen,
  PanelLeft,
  FileText,
  TrendingUp,
  Activity,
  BellRing,
  ZoomIn,
  ZoomOut,
  Clock,
  ArrowUp,
  Database,
} from 'lucide-react';
import brand from './symbols.json';
import logos from './providers.json';
const icons = {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  ChartCandlestick,
  ChevronRight,
  ChevronDown,
  MessageSquareText,
  Settings,
  Plus,
  Sunrise,
  RefreshCw,
  Check,
  X,
  Eye,
  EyeOff,
  Search,
  BookOpen,
  Wallet,
  Compass,
  Coins,
  Target,
  Brain,
  Sparkles,
  SlidersHorizontal,
  Bell,
  ShieldCheck,
  LineChart,
  Send,
  Play,
  Radar,
  PieChart,
  MessagesSquare,
  SquarePen,
  PanelLeft,
  FileText,
  TrendingUp,
  Activity,
  BellRing,
  ZoomIn,
  ZoomOut,
  Clock,
  ArrowUp,
  Database,
};
export type IconName = keyof typeof icons;
export function I({ name }: { name: IconName }) {
  const Icon = icons[name];
  return <Icon className="ic" aria-hidden />;
}
export const nav = {
  today: ['今日简报', '简报', 'Sunrise'],
  ask: ['投资助手', '助手', 'Sparkles'],
  market: ['行情交易', '行情', 'ChartCandlestick'],
  research: ['研究室', '研究', 'BookOpen'],
  portfolio: ['我的组合', '组合', 'PieChart'],
  plans: ['跟踪计划', '跟踪', 'Radar'],
  channels: ['消息渠道', '渠道', 'MessagesSquare'],
} as const;
export type View = keyof typeof nav;
export type Data = Record<string, any>;
export const stocks: Record<string, string> = {
  'NVDA.US': '英伟达',
  'AAPL.US': '苹果',
  'MSFT.US': '微软',
  'VOO.US': '标普 500 ETF',
  'QQQ.US': '纳指 100 ETF',
  'TSLA.US': '特斯拉',
  'AMD.US': '超微',
  '00700.HK': '腾讯控股',
  '600519.SH': '贵州茅台',
};
export const short = (s: string) => s?.replace(/\.US$/, '') || '';
export const company = (s: string) => stocks[s] || short(s);
export const price = (v: unknown, n = 2) =>
  typeof v === 'number' && Number.isFinite(v)
    ? v.toLocaleString('en-US', {
        minimumFractionDigits: n,
        maximumFractionDigits: n,
      })
    : '—';
export const pct = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v)
    ? (v > 0 ? '+' : '') + price(v) + '%'
    : '—';
export const tone = (v: number) => (v > 0 ? 'pos' : v < 0 ? 'neg' : 'muted');
export const asTime = (t: number) => (t < 1e11 ? t * 1000 : t);
export const date = (t: number, full = false) =>
  t
    ? new Date(asTime(t)).toLocaleString(
        'zh-CN',
        full
          ? {
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
            }
          : { month: '2-digit', day: '2-digit' },
      )
    : '—';
export const metrics: Record<string, string> = {
  move: '相对前收涨跌幅 %',
  price: '最新价',
  weight: '持仓权重 %',
  margin: '季度毛利率同比变化（百分点）',
  revenue: '季度营收同比增长 %',
  capex: '资本开支同比增长 %',
  news: '新增关联新闻（条）',
};
export const ops: Record<string, string> = {
  gt: '>',
  gte: '≥',
  lt: '<',
  lte: '≤',
  abs: '绝对值 ≥',
};
export const ruleLabel = (r: Data) =>
  company(r.symbol) +
  ' · ' +
  metrics[r.metric] +
  ' ' +
  ops[r.operator] +
  ' ' +
  r.threshold;
const assets: Record<string, string> = { ...brand, ...logos };
export function Art({ name }: { name: string }) {
  const svg = assets[name]
    ?.replaceAll('#3559F5', '#0c695b')
    .replaceAll('#1E40D7', '#074c42')
    .replaceAll('#5882FF', '#1b9279')
    .replaceAll('#22b99a', '#f17340')
    .replaceAll('#4868cc', '#114c45');
  return svg ? (
    <span
      className="art"
      aria-hidden
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  ) : null;
}
export function Logo({ s }: { s: string }) {
  const k = ({ NVDA: 'nv', AAPL: 'apple', MSFT: 'ms' } as Data)[short(s)];
  return (
    <span className="tickerlogo">
      {k ? (
        <Art name={k} />
      ) : (
        <b className="pine s12">{short(s).slice(0, 3)}</b>
      )}
    </span>
  );
}
export function Btn({
  children,
  kind = 'plain sm',
  icon,
  on,
  disabled = false,
  title,
}: {
  children?: ReactNode;
  kind?: string;
  icon?: IconName;
  on: () => void;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      className={kind}
      onClick={on}
      disabled={disabled}
    >
      {icon && <I name={icon} />}
      {children}
    </button>
  );
}
export function Tabs({
  options,
  value,
  on,
}: {
  options: string[];
  value: number;
  on: (i: number) => void;
}) {
  return (
    <div className="tabs">
      {options.map((text, i) => (
        <button
          type="button"
          key={text}
          className={i === value ? 'sel' : ''}
          onClick={() => on(i)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
export function Title({
  children,
  extra,
}: {
  children: ReactNode;
  extra?: ReactNode;
}) {
  return (
    <div className="sp">
      <h2 className="title">{children}</h2>
      {extra}
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="blankState stack center g12">
      <I name="Compass" />
      {children}
    </div>
  );
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="fmField">
      <span>{label}</span>
      {children}
    </label>
  );
}
export async function call(op: string, args: Data = {}): Promise<any> {
  const res = await fetch('/api/finmate/call', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, args }),
    credentials: 'same-origin',
    cache: 'no-store',
  });
  const json = await res.json().catch(() => ({ error: '服务暂时不可用' }));
  if (res.status === 401 || res.status === 403) {
    if (res.status === 401) location.assign('/login');
    const error = new Error(json.error || '请重新登录');
    error.name = 'AccessDenied';
    throw error;
  }
  if (!res.ok || json.error) throw Error(json.error || '请重新登录');
  return json.data;
}
export function useRead(
  op: string,
  args: Data = {},
  active = true,
  interval = 0,
) {
  const { epoch } = useMate(),
    [result, set] = useState<{ key: string; data?: any; error?: string }>({
      key: '',
    });
  const key = JSON.stringify([op, args]);
  useEffect(() => {
    if (!active) return;
    let keep = true;
    let timer: number | undefined;
    const load = async (initial = false) => {
      try {
        if (!initial && document.hidden) return;
        const data = await call(op, args);
        if (keep) set({ key, data });
      } catch (err) {
        if (keep) set({ key, error: (err as Error).message });
      } finally {
        if (keep && interval > 0) timer = window.setTimeout(load, interval);
      }
    };
    void load(true);
    return () => {
      keep = false;
      window.clearTimeout(timer);
    };
  }, [key, epoch, active, interval]);
  return result.key === key
    ? result
    : { key, data: undefined, error: undefined };
}
export type Mate = {
  state: Data;
  zen: boolean;
  dark: boolean;
  epoch: number;
  page: View;
  symbol: string;
  busy: boolean;
  dialog: Data | null;
  go: (page: View, symbol?: string) => void;
  open: (name: string, params?: Data) => void;
  close: () => void;
  refresh: () => void;
  notice: (s: string) => void;
  run: (op: string, args?: Data, ok?: string) => Promise<any>;
  question: (
    text: string,
    thread?: string,
    model?: boolean,
  ) => Promise<string | undefined>;
};
export const Context = createContext<Mate | null>(null);
export const useMate = () => useContext(Context)!;
export function Dialog({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const { close, state } = useMate(),
    ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="fmModal"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="dialogHead sp">
        <h2>{title}</h2>
        <Btn on={close} title="关闭" icon="X" kind="icon" />
      </div>
      <div className="scrollbody">{children}</div>
      {state.toast && (
        <div role="status" className="statusBand">
          {state.toast}
        </div>
      )}
    </dialog>
  );
}
