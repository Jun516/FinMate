import { useState } from 'react';
import { Check, Clock, FileSearch, ChevronDown, Inbox as Tray, X } from 'lucide-react';
import { type Call, type Linked, type Review, type Operation, stamp, commandName, dispatchName, kinds, factSource } from './data';

interface Props { state:Linked; busy:boolean; call:Call }
function rowState(state:Linked,r:Review) {
  const pending = state.actions.filter(a => a.reviewId === r.id && a.revision === r.revision && a.status === 'pending');
  const deferred = pending.find(a => a.kind === 'defer');
  const due = deferred?.until ?? r.dueAt;
  const later = !!due && due > Date.now();
  const seen = (!!r.seenAt || pending.some(a => a.kind === 'read')) && !(due && !later);
  return { pending,due,later,seen,locked:pending.some(a => a.kind === 'defer' || a.kind === 'dismiss') };
}
function ReviewRow({state,r,busy,call}:{r:Review} & Props) {
  const [closing,setClosing] = useState(false);
  const [hours,delay] = useState(24);
  const {pending,due,later,seen,locked} = rowState(state,r);
  const latest = state.notices.find(x => x.subjectId === r.id);
  const send = async (kind:Operation['kind']) => {
    const result = await call('/action',{ reviewId:r.id, revision:r.revision, kind,
      ...(kind === 'defer' ? { hours } : {}) }, kind === 'defer' ? '已安排跟进，等待桌面确认' : '已提交，等待桌面同步');
    if (result) setClosing(false);
  };
  const disabled = busy || locked;
  return <article className="inv-panel inv-stack">
    <header className="inv-row">
      <div><div className="inv-line">
        {!seen && !later && <i className="inv-dot" aria-label="未读"/>}
        <b>{r.symbol ?? '私人复核'}</b><span className="inv-badge">{r.changed ? '数据修订' : later ? '已延期' : '待复核'}</span>
      </div><small>{stamp(r.openedAt)} · 第 {r.version} 版 · {r.id.slice(0,7)}</small></div>
      {r.value && <strong className="inv-figure">{r.value}</strong>}
    </header>
    <div>{r.subject}{r.period ? ' · ' + r.period : ''}</div>
    {due && <div className="inv-info">{later ? '跟进时间' : '已到跟进时间'} · {stamp(due)}</div>}
    {(r.facts.length > 0 || r.research) && <details>
      <summary>证据与研究进展 <ChevronDown size={15}/></summary>
      {r.facts.map(f => <div key={f.id} className="inv-fact">
        <div className="inv-row"><b>{f.label}</b><b>{f.value}</b></div>
        <small>{factSource(f)}</small>
      </div>)}
      {r.research && <div className="inv-fact">研究{r.research === 'complete' ? '已完成' : r.research === 'partial' ? '部分完成' :
        r.research === 'pending' ? '排队中' : ['running','waiting'].includes(r.research) ? '进行中' : '未完成'}
        <small>{r.reportId ? ' · 报告 ' + r.reportId : ' · 详见桌面端'}</small></div>}
    </details>}
    {pending.length > 0 && <small>待桌面确认 · {pending.map(x => commandName[x.kind]).join('、')}</small>}
    {r.evidenceCheckedAt && !r.evidenceRequested && <small>已在桌面核对证据 · {stamp(r.evidenceCheckedAt)}</small>}
    {latest && <small>{kinds[latest.kind]} · {dispatchName[latest.status]} · {stamp(latest.sentAt ?? latest.createdAt)}</small>}
    <div className="inv-line">
      {!seen && <button disabled={disabled} onClick={() => void send('read')}><Check size={14}/>已读</button>}
      <button disabled={disabled || r.evidenceRequested || pending.some(a => a.kind === 'question')} onClick={() => void send('question')}>
        <FileSearch size={15}/>{r.evidenceRequested ? '已请求补证据' : '请补证据'}</button>
      <button disabled={disabled} onClick={() => setClosing(!closing)}><X size={15}/>{closing ? '取消' : '关闭本轮'}</button>
    </div>
    {closing ? <div className="inv-info inv-stack">只关闭本轮提醒，将保留跟踪委托与原始判断。
      <button className="inv-cta" disabled={disabled} onClick={() => void send('dismiss')}>确认关闭本轮</button>
    </div> : <div className="inv-delay">
      <select aria-label="延期时长" value={hours} onChange={e => delay(+e.target.value)}>
        <option value="2">2 小时后</option><option value="24">明天此时</option><option value="168">一周后</option>
      </select>
      <button disabled={disabled} className="inv-cta" onClick={() => void send('defer')}><Clock size={15}/>再提醒我</button>
    </div>}
  </article>;
}
export function Inbox({state,busy,call}:Props) {
  const [filter,choose] = useState<'open'|'later'|'all'>('open');
  const [query,set] = useState('');
  const current = state.reviews.filter(r => r.state === 'open' || r.state === 'later');
  const rows = current.filter(r => (filter === 'all' || rowState(state,r).later === (filter === 'later')) &&
    (r.subject + (r.symbol ?? '') + r.id).toLowerCase().includes(query.trim().toLowerCase()));
  const later = current.filter(r => rowState(state,r).later).length;
  const digest = state.weekly[0];
  return <div className="inv-stack">
    {digest && <div className="inv-panel inv-digest">
      <small>最近一次周复盘 · {stamp(digest.createdAt)}</small>
      <h3>{digest.headline}</h3>
    </div>}
    <div className="inv-row inv-wrap">
      <div className="inv-line">
        {([['open','待复核',current.length-later],['later','已延期',later],['all','全部',current.length]] as const)
          .map(([key,label,n]) => <button key={key} aria-pressed={key===filter} onClick={() => choose(key)}>{label} {n}</button>)}
      </div>
      {current.length > 0 && <input type="search" value={query} aria-label="筛选复核项" placeholder="代码、指标或编号" onChange={e => set(e.target.value)}/>}
    </div>
    {rows.length === 0 && <div className="inv-panel inv-empty">
      <Tray size={28}/><b>{state.syncedAt ? '这里还没有匹配的事项' : '等待 FinMate 桌面端同步'}</b>
      <p>在桌面端建立跟踪委托并开启同步。复核项会显示在这里。</p>
    </div>}
    <div className="inv-grid">{rows.map(r => <ReviewRow key={r.id + '-' + r.revision} state={state} call={call} busy={busy} r={r}/>)}</div>
    <small>这里展示最近的未完成复核。请求补充证据会在桌面端留下待核实记录，不会调用模型。修改投资判断请回到桌面。</small>
  </div>;
}
export function History({state}:{state:Linked}) {
  const entries = [
    ...state.actions.map(a => ({ id:a.id, at:a.createdAt, title:commandName[a.kind], subject:a.reviewId,
      status:{pending:'等桌面同步',ok:'桌面已确认',stale:'版本已失效'}[a.status] })),
    ...state.notices.map(n => ({ id:n.id, at:n.sentAt ?? n.createdAt, subject:n.subjectId,
      title:kinds[n.kind], status:dispatchName[n.status] })),
  ].sort((a,b) => b.at-a.at);
  return <section className="inv-panel inv-stack">
    <h2>最近投递与操作</h2>
    {!entries.length && <p>新提醒和跨端操作会在这里留下记录。</p>}
    {entries.map(x => <div key={x.id} className="inv-row inv-fact">
      <div>{x.title}<small>{stamp(x.at)} · {x.subject.slice(0,7)}</small></div>
      <span className="inv-badge">{x.status}</span>
    </div>)}
    <small>结果未知时不会自动重复发送。已送达仅代表投递状态，复核决定以桌面记录为准。</small>
  </section>;
}
