import React, { useEffect, useState } from 'react'
import { ArrowUpRight, BookOpen, Check, Clock3, FileSearch, Pencil, ThumbsDown, ThumbsUp } from 'lucide-react'
import { conditionLabel, observedValue, type PersonalReview, type ResearchJob, type ResearchReport } from '@finagent/core'
import { useFinagentClient } from '../../client'
import { Empty, Evidence, Field, Panel, pendingReview, ruleFor, Sheet, useDesk, when } from './common'

const reasons = { threshold: '达到条件', revision: '来源修订', 'new-period': '新财期', manual: '主动复核' }
const states = { open: '待复核', later: '已延期', decided: '已处理', superseded: '已有新版' }
const actions = { keep: '维持判断', dismiss: '关闭提醒', revise: '修订判断' }
const jobNames = { pending: '等待调度', running: '研究中', waiting: '正在生成报告', failed: '未完成',
  partial: '部分完成', complete: '已完成', interrupted: '已中断' }

function Report({ id, close }: { id: string; close: () => void }) {
  const client = useFinagentClient()
  const [report, set] = useState<ResearchReport | null>()
  useEffect(() => {
    let alive = true
    void client.research?.getReport({ reportId: id }).then(r => {
      if (alive) set(r.ok && r.data?.id === id ? r.data : null)
    }).catch(() => { if (alive) set(null) })
    return () => { alive = false }
  }, [id, client])
  return <Sheet title="关联研究报告" close={close}><div className="fp-dialog-body fp-stack">
    {!report ? <p>{report === null ? '无法读取对应的本地报告' : '读取中…'}</p> : <>
      <div className="fp-row"><h2>{report.symbol}</h2><small>{when(report.generatedAt, true)} · {report.runStatus === 'partial' ? '部分完成' : '已完成'}</small></div>
      <p>{report.summary}</p>
      {report.capabilityRuns.some(x => x.status !== 'success') && <div className="fp-warning">未取得
        {report.capabilityRuns.filter(x => x.status !== 'success').map(x => x.capabilityId).join('、')}</div>}
      {report.sections.map((section,i) => <article key={i} className="fp-stack-sm fp-edit-section">
        <h3>{section.title}</h3><p>{section.summary}</p>
        {section.evidence.map((e,j) => <div key={j} className="fp-callout">
          <p>{e.claim}</p><small>{e.capabilityId} · {when(e.fetchedAt)} · {e.runId.slice(0,16)}</small>
        </div>)}
      </article>)}
    </>}
  </div></Sheet>
}
function Job({ job }: { job: ResearchJob }) {
  const { state, send, pending } = useDesk()
  const [reportId, show] = useState<string>()
  return <div className="fp-stack-sm fp-job">
    <div className="fp-row"><h3>{job.deep ? '深度研究' : '本地证据复核'}</h3>
      <small>{job.cancelled ? '已取消' : jobNames[job.status]} · {when(job.createdAt)}</small></div>
    {job.reason && <small>{job.reason}</small>}
    {job.deep && job.status === 'pending' && !job.reservedAt && <small>按委托顺序处理，每天最多启动 {state.preferences.researchLimit} 项深度研究。</small>}
    {job.notes.map(n => <div key={n.role} className="fp-note">
      <div className="fp-row"><b>{n.role}</b><small>{n.mode === 'model' ? '模型分析' : n.mode === 'unavailable' ? '模型结果不可用 · 本地核对' : '本地核对'}</small></div>
      <p>{n.text}</p>
      {n.relatedFacts?.length ? <details><summary>其他委托的证据快照</summary><Evidence facts={n.relatedFacts}/></details> : null}
      <div className="fp-tags">{n.refs.map(id => <code key={id}>{id.slice(0,12)}</code>)}</div>
    </div>)}
    <div className="fp-actions">
      {job.reportId && <button onClick={() => show(job.reportId)}><BookOpen size={15}/>阅读本次报告</button>}
      {job.status === 'interrupted' && <button disabled={pending} onClick={() => void send({ type: 'resumeResearch', id: job.id })}>从检查点继续</button>}
      {['running','pending','waiting','interrupted'].includes(job.status) &&
        <button disabled={pending} onClick={() => void send({ type: 'cancelResearch', id: job.id })}>取消研究</button>}
    </div>
    {reportId && <Report id={reportId} close={() => show(undefined)}/>}
  </div>
}

function snoozeUntil(hours: number) {
  const d = new Date()
  if (hours) d.setHours(d.getHours() + hours)
  else {
    d.setDate(d.getDate() + (7 - d.getDay()) % 7)
    d.setHours(10,0,0,0)
    if (d.getTime() <= Date.now() + 120000) d.setDate(d.getDate() + 7)
  }
  return d.getTime()
}
function ReviewDetail({ item }: { item: PersonalReview }) {
  const { state, pending, send, openSymbol, showEditor } = useDesk()
  const [note, setNote] = useState('')
  const [hours, setHours] = useState(24)
  const m = state.rules.find(x => x.id === item.ruleId)!
  const rule = ruleFor(state, item)
  const jobs = state.jobs.filter(x => x.reviewId === item.id)
  const base = { id: item.id, revision: item.revision }
  const running = jobs.some(x => ['pending','running','waiting','interrupted'].includes(x.status))
  const allowTeam = state.preferences.modelTeam && state.modelAvailable && !['weight','news'].includes(rule.metric)
  const live = pendingReview(item)
  const recent = state.deliveries.find(x => x.subjectId === item.id && !x.cancelled)
  return <Panel title={rule.symbol} action={<button className="fp-link" onClick={() => openSymbol(rule.symbol)}>证券工作台<ArrowUpRight size={13}/></button>}>
    <div className="fp-pad fp-stack">
      <div className="fp-tags"><span className="fp-tag">{reasons[item.reason]}</span><small>版本 {item.version} · {when(item.openedAt, true)}</small></div>
      <section><small>当时的判断</small><p className="fp-hypothesis">{rule.hypothesis}</p></section>
      <div className="fp-value">
        <span>{conditionLabel(rule)}</span><strong>{observedValue(rule, item.observation)}</strong>
        <small>{item.observation.detail}</small>
      </div>
      {item.previous && <details className="fp-stack-sm fp-note" open={item.reason === 'revision'}>
        <summary className="cursor-pointer">对照上次读数 · {observedValue(rule,item.previous)} → {observedValue(rule,item.observation)}</summary>
        <p>{item.previous.detail}</p><small>上次检查 · {when(item.previous.checkedAt,true)}</small>
        <Evidence facts={item.previous.facts}/>
      </details>}
      <section className="fp-stack-sm">
        <h3>触发时的原始证据</h3><Evidence facts={item.observation.facts}/>
        {m.gap && <small className="fp-warning">当前检查存在缺口 · {m.gap}。以上是历史快照。</small>}
        {recent && <small>桌面{recent.desktop === 'sent' ? '已请求提醒' : recent.notifiedAt ? '仅应用内' : '等待提醒时段'} · 网页端
          {{ waiting: '待同步', sent: '已接收', off: '未启用', cancelled: '已撤回' }[recent.remote]}</small>}
      </section>
      {live && <section className="fp-stack-sm">
        <h3>继续研究</h3>
        {item.needsEvidenceAt ? <div className="fp-callout fp-stack-sm">
          <p>你在 {when(item.needsEvidenceAt)} 从网页端请求补充证据。核对后可单独标记完成，本轮复核会保留。</p>
          <div><button disabled={pending} onClick={() => void send({ type:'resolveEvidence', ...base,
            requestedAt:item.needsEvidenceAt! },'已记录核对完成，保留原判断')}><Check size={15}/>我已核对证据</button></div>
        </div> : item.lastEvidenceCheckAt ? <small>上次补证据请求已于 {when(item.lastEvidenceCheckAt)} 核对。</small> : null}
        <div className="fp-actions">
          <button disabled={pending || running || state.demo} onClick={() => void send({ type: 'research', id: item.id, deep: false, team: false }, '已加入本地复核队列')}>本地核对</button>
          <button disabled={pending || running || state.demo} onClick={() => void send({ type: 'research', id: item.id, deep: true, team: allowTeam }, '已加入研究队列')}>
            <FileSearch size={15}/>{allowTeam ? '多角色深度研究' : '深度研究'}</button>
        </div>
        <small>深度研究调用已配置的数据源和模型，可能产生费用。本地核对只读取快照。</small>
      </section>}
      {jobs.map(job => <Job key={job.id} job={job}/>)}
      {live && <section className="fp-stack-sm fp-edit-section">
        <h3>你的决定</h3>
        {state.preferences.constraints && <p className="fp-callout">个人约束 · {state.preferences.constraints}</p>}
        <Field label="记录原因"><textarea rows={3} maxLength={600} placeholder="哪些证据改变了你的想法？维持判断时请写明依据。"
          value={note} onChange={e => setNote(e.target.value)}/></Field>
        <div className="fp-actions">
          <button className="fp-primary" disabled={pending || !note.trim()} onClick={() => void send({ type: 'decide', ...base, kind: 'keep', note }, '已记录维持判断的原因')}><Check size={15}/>维持判断</button>
          <button onClick={() => showEditor({ rule: m, review: item, text: note })}><Pencil size={14}/>修订判断</button>
          <button disabled={pending} onClick={() => void send({ type: 'decide', ...base, kind: 'dismiss', note }, '已关闭本次提醒，委托继续跟踪')}>关闭本次提醒</button>
        </div>
        <div className="fp-actions">
          <select aria-label="延期时间" value={hours} onChange={e => setHours(+e.target.value)}>
            <option value={2}>2 小时后</option><option value={24}>明天此时</option><option value={0}>周日 10:00</option><option value={168}>一周后</option>
          </select>
          <button disabled={pending} onClick={() => void send({ type: 'defer', ...base, until: snoozeUntil(hours) }, '已安排下次提醒')}><Clock3 size={14}/>稍后提醒</button>
        </div>
        {item.state === 'later' && <small>已延至 {when(item.dueAt)} 跟进</small>}
      </section>}
      {item.decision && <div className="fp-callout"><b>{actions[item.decision.kind]} · {when(item.decision.at)}</b><p>{item.decision.note}</p></div>}
      {item.state === 'superseded' && <p>后续已有新版判断或修订数据，本次快照仅供回看。</p>}
      <div className="fp-actions"><small>这条提醒有帮助吗？</small>
        {[true,false].map(value => <button key={String(value)} aria-pressed={item.useful === value} disabled={pending}
          onClick={() => void send({ type: 'feedback', id: item.id, useful: value })}>
          {value ? <ThumbsUp size={14}/> : <ThumbsDown size={14}/>}{value ? '有用' : '噪声'}</button>)}
      </div>
    </div>
  </Panel>
}

export function Reviews() {
  const { state, focusId, send } = useDesk()
  const [filter, setFilter] = useState(focusId ? 'all' : 'open')
  const [selected, select] = useState(focusId)
  const [query, search] = useState('')
  const items = state.reviews.filter(r => {
    const v = ruleFor(state, r)
    return (filter === 'all' || (filter === 'followup' ? pendingReview(r) && !!r.needsEvidenceAt :
      filter === 'done' ? !pendingReview(r) : filter === r.state)) &&
      (v.symbol + v.hypothesis + (r.decision?.note ?? '')).toLowerCase().includes(query.trim().toLowerCase())
  })
  const current = items.find(x => x.id === selected) ?? items[0]
  // Keep the current item and unsaved rationale in view when another alert arrives.
  useEffect(() => {
    if (current && current.id !== selected) select(current.id)
  }, [current?.id, selected])
  useEffect(() => {
    const read = () => {
      if (current && pendingReview(current) && !current.seenAt && !document.hidden && document.hasFocus())
        void send({ type: 'read', id: current.id, revision: current.revision })
    }
    read()
    window.addEventListener('focus',read)
    return () => window.removeEventListener('focus',read)
  }, [current?.id, current?.seenAt, current?.revision, send])
  return <div className="fp-stack">
    <div className="fp-row fp-wrap">
      <div className="fp-actions">{Object.entries({ open: '待复核', followup: '待补证据', later: '已延期', done: '已处理', all: '全部' }).map(([key,label]) =>
        <button key={key} aria-pressed={key === filter} onClick={() => setFilter(key)}>{label}</button>)}</div>
      <input aria-label="搜索复核项" type="search" placeholder="搜索标的或判断" value={query} onChange={e => search(e.target.value)}/>
    </div>
    {current ? <div className="fp-split">
      <div className="fp-panel fp-list">{items.map(r => {
        const rule = ruleFor(state,r)
        return <button className="fp-list-button" key={r.id} onClick={() => select(r.id)} aria-current={current.id === r.id}>
          <span className="fp-row"><b>{rule.symbol}</b><small>{pendingReview(r) && r.needsEvidenceAt ? '待补证据' : states[r.state]}</small></span>
          <span>{conditionLabel(rule)}</span>
          <small>{when(r.dueAt && r.state === 'later' ? r.dueAt : r.openedAt)} · {reasons[r.reason]}</small>
        </button>
      })}</div>
      <ReviewDetail item={current} key={current.id}/>
    </div> : <Empty title="这里暂时没有复核项"><p>满足跟踪条件后，证据与原始判断会一起出现在这里。</p></Empty>}
  </div>
}
