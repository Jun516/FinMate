import React, { useEffect, useState } from 'react'
import { ChevronRight, Plus, Search, Trash2, History, Download } from 'lucide-react'
import { conditionLabel, currentVersion, observedValue, type PersonalMemory,
  type InvestmentThesis, type Digest, type Mandate } from '@finagent/core'
import { useFinagentClient } from '../../client'
import { dateOnly, Empty, Evidence, Field, Panel, pendingReview, ruleFor,
  Sheet, statusName, Trend, useDesk, when } from './common'
import { blankRule, symbolsIn } from './intent'

function MandateDetails({ m }: { m: Mandate }) {
  const { state, pending, send, go, openSymbol, showEditor } = useDesk()
  const [archive, confirmArchive] = useState(false)
  const v = currentVersion(m)
  const existing = state.reviews.filter(r => r.ruleId === m.id)
  const review = existing.find(x => pendingReview(x) && x.observation.id === m.last?.id)
  const change = (status: 'active' | 'paused' | 'archived') =>
    send({ type: 'status', id: m.id, version: v.number, status }, '已更新委托状态')
  return <Panel title={v.symbol} action={<button className="fp-link" onClick={() => openSymbol(v.symbol)}>查看证券 <ChevronRight size={14}/></button>}>
    <div className="fp-pad fp-stack">
      <div className="fp-row"><b>{conditionLabel(v)}</b><span className="fp-tag">{statusName[m.status]}</span></div>
      <p className="fp-hypothesis">{v.hypothesis}</p>
      {v.originThesisId && <small>源自投资逻辑 · {v.originThesisId.slice(0,8)} · {when(v.originUpdatedAt,true)} 快照</small>}
      <div className="fp-meta">版本 {v.number} · 每 {v.intervalMinutes >= 60 ? v.intervalMinutes / 60 + ' 小时' : v.intervalMinutes + ' 分钟'}检查 ·
        {v.until ? ' 至 ' + dateOnly(v.until) : ' 持续跟踪'} · {v.autoResearch ? '自动研究' : '只提醒'}</div>
      {m.gap && <div className="fp-warning">{m.gap}</div>}
      {m.last && <div className="fp-stack-sm">
        <div className="fp-row"><h3>{m.gap ? '最后一次有效观察' : '最近观察'} · {observedValue(v, m.last)}</h3><Trend rule={m}/></div>
        <p>{m.last.detail}</p><Evidence facts={m.last.facts}/>
      </div>}
      <div className="fp-meta">最近检查 {when(m.lastCheck)} · 上次成功 {when(m.lastSuccess)}
        {m.status === 'active' ? ' · 下次 ' + when(m.nextAt) : ''}</div>
      {m.status !== 'archived' && <div className="fp-actions">
        {m.status === 'active' && <button disabled={pending || state.running} onClick={() => void send({ type: 'check', id: m.id }, '已请求检查')}>立即检查</button>}
        {review ? <button className="fp-primary" onClick={() => go('inbox',review.id)}>处理复核</button> :
          !!m.last?.facts.length && !m.gap && <button disabled={pending} onClick={async () => {
            if (await send({ type: 'manual', id: m.id })) go('inbox')
          }}>主动复核</button>}
        <button onClick={() => showEditor({ rule: m })}>编辑委托</button>
        {m.status !== 'expired' && <button disabled={pending} onClick={() => void change(m.status === 'active' ? 'paused' : 'active')}>{m.status === 'active' ? '暂停' : '恢复'}</button>}
        <button onClick={() => confirmArchive(true)}>归档</button>
      </div>}
      {archive && <div className="fp-warning">归档将结束此委托与未完成的复核，历史保留，不能恢复。
        <div className="fp-actions"><button onClick={() => confirmArchive(false)}>取消</button>
          <button disabled={pending} onClick={() => void change('archived')}>确认归档</button></div></div>}
      <h3>判断版本</h3>
      {[...m.versions].reverse().map(version => <div className="fp-note" key={version.number}>
        <b>V{version.number} · {when(version.savedAt,true)}</b>
        <p>{version.hypothesis}</p><small>{conditionLabel(version)} · {version.reason}</small></div>)}
      {existing.length > 0 && <section><h3>相关复核</h3>{existing.map(r =>
        <button className="fp-list-button" key={r.id} onClick={() => go('inbox',r.id)}>
          <span className="fp-row">{when(r.openedAt,true)} · {observedValue(ruleFor(state,r), r.observation)}<ChevronRight size={14}/></span>
          <small>{r.decision?.note || (pendingReview(r) ? '等待复核' : '已处理')}</small>
        </button>)}</section>}
    </div>
  </Panel>
}

export function Rules() {
  const { state, showEditor, focusId, send, pending } = useDesk()
  const [filter, choose] = useState(focusId ? 'all' : 'recent')
  const [query, set] = useState('')
  const [id, select] = useState(focusId)
  const rules = state.rules.filter(m => (filter === 'all' || (filter === 'recent' ? m.status !== 'archived' : m.status === filter)) &&
    (currentVersion(m).symbol+currentVersion(m).hypothesis).toLowerCase().includes(query.toLowerCase().trim()))
  const active = rules.find(m => m.id === id) ?? rules[0]
  return <div className="fp-stack">
    <div className="fp-row fp-wrap"><div className="fp-actions">
      <input type="search" aria-label="搜索委托" placeholder="证券代码或关键词" value={query} onChange={e => set(e.target.value)}/>
      <select aria-label="按状态筛选" value={filter} onChange={e => choose(e.target.value)}>
        <option value="recent">未归档</option>
        {Object.entries(statusName).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
        <option value="all">全部</option>
      </select></div>
      <button disabled={pending || state.running || !state.rules.some(m => m.status === 'active')}
        onClick={() => void send({ type: 'checkAll' }, '已安排检查所有跟踪中的委托')}>{state.running ? '正在检查…' : '全部检查'}</button>
    </div>
    {active ? <div className="fp-split">
      <div className="fp-panel fp-list">{rules.map(m => {
        const rule = currentVersion(m)
        return <button className="fp-list-button" key={m.id} aria-current={m.id === active.id} onClick={() => select(m.id)}>
          <span className="fp-row"><b>{rule.symbol}</b><small className={m.gap ? 'fp-amber' : ''}>{m.gap && m.status === 'active' ? '待补数据' : statusName[m.status]}</small></span>
          <span>{conditionLabel(rule)}</span>
          <small>{m.gap ? '数据待核实' : m.last ? '最近 ' + observedValue(rule,m.last) : '等待初次检查'} · V{rule.number}</small>
        </button>
      })}</div>
      <MandateDetails key={active.id} m={active}/>
    </div> : <Empty title={state.rules.length ? '没有符合条件的委托' : '从一个问题开始跟踪'}>
      <button onClick={() => showEditor({})}>新建委托</button></Empty>}
  </div>
}

export function ThesisChooser({ close }: { close: () => void }) {
  const client = useFinagentClient()
  const { showEditor } = useDesk()
  const [items, set] = useState<InvestmentThesis[]>()
  useEffect(() => {
    let alive = true
    void client.thesis?.list().then(r => { if (alive) set(r.ok ? r.data : []) }).catch(() => { if (alive) set([]) })
    return () => { alive = false }
  }, [client])
  return <Sheet title="从投资逻辑建立委托" close={close}><div className="fp-dialog-body fp-stack-sm">
    {items === undefined ? '正在读取逻辑库…' : !items.length ?
      <p>还没有保存的投资逻辑。可在研究报告中选择“保存为投资逻辑”，或直接创建委托。</p> :
      items.map(thesis => <button className="fp-list-button" key={thesis.id} onClick={() => {
        close()
        showEditor({ initial: [{ ...blankRule('margin', thesis.symbol), hypothesis: thesis.summary.slice(0,1200),
          originThesisId: thesis.id, originUpdatedAt: thesis.updatedAt }] })
      }}><b>{thesis.symbol} · {dateOnly(thesis.updatedAt)}</b><span>{thesis.summary}</span></button>)}
  </div></Sheet>
}
function NoteEditor({ close }: { close: () => void }) {
  const { send, pending } = useDesk()
  const [symbol, set] = useState('')
  const [kind, choose] = useState<PersonalMemory['kind']>('判断')
  const [body, write] = useState('')
  const [issue, warn] = useState('')
  return <Sheet title="新增投资记忆" close={close}><form onSubmit={async e => {
    e.preventDefault()
    if (await send({ type: 'remember', symbol, body, kind }, '已保存到本机')) close()
    else warn('未能保存，请检查证券代码和笔记内容。')
  }}>
    <div className="fp-dialog-body fp-form">
      <Field label="类别"><select value={kind} onChange={e => choose(e.target.value as PersonalMemory['kind'])}>
        {['判断','复盘','偏好','待核实'].map(v => <option key={v}>{v}</option>)}
      </select></Field>
      <Field label="关联标的（可选）"><input value={symbol} placeholder="如 NVDA.US" onChange={e => set(e.target.value.toUpperCase())}/></Field>
      <Field wide label="记录你观察到的事实、判断依据或尚未解决的问题">
        <textarea required maxLength={2000} rows={6} value={body} onChange={e => write(e.target.value)}/>
      </Field>
      {issue && <p role="alert">{issue}</p>}
    </div>
    <footer className="fp-actions"><button type="button" onClick={close}>取消</button>
      <button className="fp-primary" disabled={pending || !body.trim()}>保存笔记</button></footer>
  </form></Sheet>
}

export function Memory() {
  const { state, go, pending, send, focusId } = useDesk()
  const [query, search] = useState('')
  const [kind, filter] = useState('全部')
  const [months, period] = useState(0)
  const [adding, add] = useState(false)
  const [remove, ask] = useState('')
  const rows = [
    ...state.memories.map(n => {
      const review = n.reviewId && state.reviews.find(r => r.id === n.reviewId)
      const active = review && pendingReview(review) && review.needsEvidenceAt === n.createdAt
      return { id: n.id, title: review && !active ? '复盘' : n.kind, symbol: n.symbol, body: n.body,
        time: n.createdAt, detail: review ? active ? '补证据请求待处理' : '该次补证据请求已结束' : '',
        dest: review ? () => go('inbox',review.id) : undefined, note: true }
    }),
    ...state.rules.flatMap(m => m.versions.map(v => ({ id: m.id+'-'+v.number, title: '版本', symbol: v.symbol,
      body: v.hypothesis, time: v.savedAt, detail: `V${v.number} · ${conditionLabel(v)} · ${v.reason}`, note: false,
      dest: () => go('rules',m.id) }))),
    ...state.reviews.filter(r => r.decision).map(r => ({ id: r.id, title: '决定', symbol: ruleFor(state,r).symbol,
      body: r.decision!.note || '关闭本次提醒', time: r.decision!.at, note: false,
      detail: { keep: '维持判断', revise: '修订判断', dismiss: '关闭本次提醒' }[r.decision!.kind],
      dest: () => go('inbox',r.id) })),
  ]
  const keys = symbolsIn(query)
  const normalized = query.trim().toLowerCase()
  const matches = rows.filter(x => (kind === '全部' || x.title === kind) &&
    (!months || x.time >= Date.now() - months * 30 * 86400000) &&
    (!normalized || (x.symbol && keys.includes(x.symbol)) ||
      (x.body+x.detail+(x.symbol ?? '')).toLowerCase().includes(normalized))).sort((a,b) =>
        Number(b.id === focusId) - Number(a.id === focusId) || b.time - a.time)
  return <div className="fp-stack">
    <div className="fp-row fp-wrap"><div className="fp-actions">
      <div className="fp-search"><Search size={15}/><input aria-label="搜索本地投资记忆" placeholder="搜索代码、公司或判断" value={query} onChange={e => search(e.target.value)}/></div>
      <select aria-label="记录类别" value={kind} onChange={e => filter(e.target.value)}>
        {['全部','判断','复盘','偏好','待核实','版本','决定'].map(x => <option key={x}>{x}</option>)}
      </select>
      <select aria-label="时间范围" value={months} onChange={e => period(+e.target.value)}>
        <option value={0}>全部时间</option><option value={1}>近 30 天</option><option value={6}>近半年</option><option value={12}>近一年</option>
      </select>
    </div><button onClick={() => add(true)}><Plus size={15}/>写笔记</button></div>
    <Panel title={`个人记录 · ${matches.length}`} action={<small>只保存在此设备</small>}>
      {!matches.length && <Empty title="暂无符合条件的记录"><p>你的判断版本、复核原因和投资笔记都会留在这里。</p></Empty>}
      {matches.map(x => <div key={x.id} className="fp-history">
        <div><time>{when(x.time,true)}</time><b>{x.symbol ?? '通用'}</b></div>
        <div><span className="fp-tag">{x.title}{x.id === focusId && ' · 查询命中'}</span><p>{x.body}</p><small>{x.detail}</small></div>
        <div className="fp-actions">
          {x.dest && <button className="fp-icon" title="回看原始记录" onClick={x.dest}><ChevronRight size={16}/></button>}
          {x.note && (remove === x.id ? <div className="fp-actions"><button disabled={pending} onClick={() => void send({type:'forget',id:x.id})}>确认移除</button>
            <button onClick={() => ask('')}>取消</button></div> :
            <button className="fp-icon" title="移除笔记" onClick={() => ask(x.id)}><Trash2 size={15}/></button>)}
        </div>
      </div>)}
    </Panel>
    {adding && <NoteEditor close={() => add(false)}/>}
  </div>
}
function exportDigest(d: Digest) {
  const body = [`# 投研复盘 · ${dateOnly(d.createdAt)}`, '', d.headline, '', ...d.lines.map(x => '- ' + x)].join('\n')
  const blob = URL.createObjectURL(new Blob([body], { type: 'text/markdown;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = blob
  link.download = 'FinMate-Review-'+new Date(d.createdAt).toISOString().slice(0,10)+'.md'
  link.click()
  setTimeout(() => URL.revokeObjectURL(blob), 3000)
}
export function Diary() {
  const { state, send, pending, go, focusId } = useDesk()
  const [id, select] = useState(focusId ?? '')
  const d = state.digests.find(x => x.id === id) ?? state.digests[0]
  const feedback = state.reviews.filter(x => x.useful !== undefined)
  const used = state.jobs.reduce((n,j) => n + j.modelCalls, 0)
  return <div className="fp-stack">
    <div className="fp-row fp-wrap"><small>{state.preferences.weeklyEnabled ? '下次自动生成 · '+when(state.nextDigest) : '自动复盘已关闭'}</small>
      <button disabled={pending} onClick={async () => { if (await send({ type: 'digest' }, '已生成最近 7 天的复盘')) select('') }}><History size={15}/>生成本周复盘</button>
    </div>
    <div className="fp-columns">
      <Panel title="七日回看" action={d && <button className="fp-link" onClick={() => exportDigest(d)}><Download size={14}/>保存到本机</button>}>
        {!d ? <Empty title="有记录后，随时生成你的第一期复盘"/> : <div className="fp-pad fp-stack">
          <select value={d.id} aria-label="选择历史复盘" onChange={e => select(e.target.value)}>
            {state.digests.map(x => <option key={x.id} value={x.id}>{dateOnly(x.since)} – {when(x.createdAt,true)}</option>)}
          </select>
          <h3>{d.headline}</h3>
          {d.lines.map((line,i) => <div className="fp-note" key={i}>{line}</div>)}
          {d.reviewIds.length > 0 && <h3>相关复核记录</h3>}
          {d.reviewIds.map(id => state.reviews.find(r => r.id === id)).map(r => r &&
            <button key={r.id} className="fp-row fp-list-button" onClick={() => go('inbox',r.id)}>
              {ruleFor(state,r).symbol} · {when(r.openedAt)} · {conditionLabel(ruleFor(state,r))}
            </button>)}
        </div>}
      </Panel>
      <div className="fp-stack">
        <Panel title="提醒质量"><div className="fp-pad fp-stack-sm">
          <div className="fp-row"><small>有用 / 已评价</small><b>{feedback.filter(r => r.useful).length} / {feedback.length}</b></div>
          <div className="fp-row"><small>已处理 / 可复核</small><b>{state.reviews.filter(r => r.decision).length} / {state.reviews.filter(r => r.state !== 'superseded').length}</b></div>
          <div className="fp-row"><small>研究任务</small><b>{state.jobs.length}</b></div>
          <div className="fp-row"><small>附加角色模型请求</small><b>{used}</b></div>
          <small>累计值。只统计本助手的追加请求，不含深度研究本身的用量。</small>
        </div></Panel>
        <Panel title="最近活动">{state.log.slice(0,12).map(x => <div className="fp-activity" key={x.id}>
          <time>{when(x.time)}</time><p>{x.label}</p>
        </div>)}</Panel>
      </div>
    </div>
  </div>
}
