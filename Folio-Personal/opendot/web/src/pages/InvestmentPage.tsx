import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuthStore } from '../stores/auth';
import { api } from '../api/client';
import { type State, type Call, stamp, friendly } from './investment/data';
import { Inbox, History } from './investment/Inbox';
import { Pairing, Connections } from './investment/Pairing';
import Query from './investment/Query';
import './investment/style.css';

const sections = { inbox:'收件箱', query:'查证据', activity:'投递记录', settings:'连接管理' };
type Tab = keyof typeof sections;
export default function InvestmentPage() {
  const owner = useAuthStore(s => s.user?.id);
  return owner ? <PersonalInbox key={owner}/> : null;
}
function PersonalInbox() {
  const [state,set] = useState<State>();
  const [error,warn] = useState('');
  const [unavailable,offline] = useState('');
  const [tip,notify] = useState('');
  const [busy,lock] = useState(false);
  const [tab,select] = useState<Tab>('inbox');
  const ticket = useRef(0);
  const blocked = useRef(false);
  const load = useCallback(async () => {
    const n = ++ticket.current;
    try {
      const result = await api.get<State>('/api/folio');
      if (n !== ticket.current) return;
      offline(''); set(result);
      if (!result.paired) select('inbox');
    } catch(e) {
      if (n !== ticket.current) return;
      if ([401,403].includes((e as {status:number})?.status)) set(undefined);
      offline(friendly(e));
    }
  },[]);
  const call:Call = async <T,>(path:string,body:object,message?:string) => {
    if (blocked.current) return;
    blocked.current=true; ++ticket.current; lock(true); warn(''); notify('');
    try {
      const result = await api.post<T>('/api/folio'+path,body);
      if (message) notify(message);
      return result;
    } catch (e) { warn(friendly(e)); }
    finally { await load(); blocked.current=false; lock(false); }
  };
  useEffect(() => {
    const refresh = () => { if (!document.hidden && !blocked.current) void load(); };
    refresh();
    const timer = setInterval(refresh,12000);
    document.addEventListener('visibilitychange',refresh);
    return () => { clearInterval(timer); ++ticket.current; document.removeEventListener('visibilitychange',refresh); };
  },[load]);
  useEffect(() => {
    if (!tip) return;
    const timer = setTimeout(() => notify(''),3500);
    return () => clearTimeout(timer);
  },[tip]);
  const behind = state?.paired && state.syncedAt && Date.now()-state.syncedAt > 150000;
  return <div className="invest-view"><div className="inv-inner inv-stack">
    <header className="inv-row">
      <div><div className="inv-label"><ShieldCheck size={15}/> FinMate</div>
        <h1>投研收件箱</h1>
        <small>{state?.paired ? '最近同步 · ' + stamp(state.syncedAt) : '你的私人跟进与复核空间'}</small>
      </div>
      <button disabled={busy} aria-label="刷新收件箱" onClick={() => { warn('');void load(); }}><RefreshCw size={15}/>刷新</button>
    </header>
    {state?.paired && <nav className="inv-line">{(Object.keys(sections) as Tab[]).map(key =>
      <button key={key} aria-current={tab === key ? 'page' : undefined} onClick={() => {select(key);warn('');}}>{sections[key]}</button>)}</nav>}
    {(error || unavailable) && <div className="inv-info inv-error" role="alert">{error || unavailable}</div>}
    {tip && <div className="inv-success" role="status">{tip}</div>}
    {behind && <div className="inv-info">显示上一次桌面快照。操作将在桌面端恢复同步后确认，届时可能因旧版本失效而未执行。</div>}
    {!state && !unavailable && <p>正在读取个人收件箱…</p>}
    {state && (!state.paired ? <Pairing state={state} busy={busy} call={call}/> :
      <div key={state.pairedAt}>
        {tab === 'inbox' && <Inbox state={state} busy={busy} call={call}/>}
        {tab === 'query' && <Query state={state}/>}
        {tab === 'activity' && <History state={state}/>}
        {tab === 'settings' && <Connections state={state} busy={busy} call={call}/>}
      </div>)}
  </div></div>;
}
