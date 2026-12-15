import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useAtom, useSetAtom } from 'jotai'
import { ArrowRight, ArrowUpRight, BookOpen, Check, ChevronRight, CircleAlert,
  Moon, Plus, RefreshCw, Sun, X } from 'lucide-react'
import { conditionLabel, currentVersion, observedValue, type PersonalCommand, type PersonalSnapshot } from '@finagent/core'
import { activeSymbolAtom, activeViewAtom, navSectionAtom, settingsTabAtom } from '../../atoms'
import { useFinagentClient } from '../../client'
import { useTheme } from '../layout/ThemeProvider'
import { Desk, deskTabAtom, deskFocusAtom, Empty, incomingThesis, incomingIntent, Panel, ruleFor, tabs, Trend, useDesk, when,
  type Editor, type Tab } from './common'
import { RuleEditor } from './RuleEditor'
import { WatchChooser } from './WatchChooser'
import { Briefing, isQuestion, queryKind } from './Briefing'
import { Memory, Rules, Diary, ThesisChooser } from './Library'
import { Preferences } from './Preferences'
import { Reviews } from './Reviews'
import { blankRule, symbolsIn } from './intent'
import './personal.css'

const examples = ['NVDA.US 毛利率同比下降 2 个百分点时提醒我', 'MSFT.US 单日跌幅达到 5% 时提醒我', '跟踪 600519.SH 营收同比增长低于 5%']
function ArchiveSearch({ query }: { query: string }) {
  const { state, go } = useDesk()
  const keys = symbolsIn(query)
  const text = query.replace(/(帮我|回顾|查看|我的|记忆|最近|当初|半年|以前|过去|为什么|对|的|判断|变化|发生了什么|哪些|[？?])/g,'').trim().toLowerCase()
  const since = /半年/.test(query) ? Date.now() - 183 * 86400000 : /本周|一周/.test(query) ? Date.now() - 7 * 86400000 : 0
  const rows = [
    ...state.rules.flatMap(m => m.versions.map(v => ({ symbol:v.symbol, at:v.savedAt, id:m.id, kind:'rules' as Tab,
      line:`V${v.number} · ${v.hypothesis}（${v.reason}）` }))),
    ...state.reviews.filter(r => r.decision).map(r => ({ symbol:ruleFor(state,r).symbol, at:r.decision!.at,
      id:r.id, kind:'inbox' as Tab, line:r.decision!.note || '关闭本次提醒' })),
    ...state.memories.map(m => ({ symbol:m.symbol ?? '', at:m.createdAt, id:m.id, kind:'memory' as Tab, line:m.body })),
  ].filter(r => r.at >= since && (keys.length ? keys.includes(r.symbol) : (r.line+r.symbol).toLowerCase().includes(text)))
    .sort((a,b) => b.at-a.at)
  return <Panel title={`本地检索 · ${rows.length} 条相关记录`} action={<button className="fp-link" onClick={() => go('memory')}>全部记忆</button>}>
    {!rows.length && <p className="fp-pad">暂未匹配。试试单个证券代码、公司名称或关键词。</p>}
    {rows.slice(0,8).map((x,i) => <button className="fp-list-button" key={i} onClick={() => go(x.kind,x.id)}>
      <small>{x.symbol} · {when(x.at,true)}</small><span>{x.line}</span></button>)}
  </Panel>
}
function Home() {
  const { state:s, go, showEditor, connect } = useDesk()
  const [intent, set] = useState('')
  const [question, ask] = useState('')
  const [chooser, choose] = useState(false)
  const [watch, pick] = useState(false)
  const live = s.rules.filter(m => m.status === 'active')
  const gaps = live.filter(m => m.gap)
  const open = s.reviews.filter(r => r.state === 'open')
  const later = s.reviews.filter(r => r.state === 'later').sort((a,b) => a.dueAt! - b.dueAt!)
  const day = new Date(s.now)
  const prefs = s.preferences
  const next = live.length ? Math.min(...live.map(m => m.nextAt)) : 0
  const submit = () => {
    if (isQuestion(intent)) ask(intent)
    else showEditor({ text: intent.trim() })
  }
  return <div className="fp-stack">
    <section className="fp-hero">
      <div className="fp-row"><div>
        <div className="fp-kicker">{day.toLocaleDateString('zh-CN',{ month:'long', day:'numeric', weekday:'long'})} · 个人投研</div>
        <h1>{open.length ? `${open.length} 项判断等你复核` : live.length ? '今天的跟踪进展' : '有什么想持续关注？'}</h1>
      </div><div className="fp-orbit" aria-hidden="true"><i/><b/><span/></div></div>
      <div className="fp-compose">
        <textarea aria-label="描述跟踪委托或回顾个人记录" rows={2} maxLength={1200}
          placeholder="例如，未来两个季度，跟踪英伟达和微软的毛利率，同比下降 2 个百分点时提醒我。"
          value={intent} onChange={e => set(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit() }}/>
        <div className="fp-row fp-wrap">
          <div className="fp-actions">
            <button onClick={() => choose(true)}><BookOpen size={15}/>从投资逻辑导入</button>
            <button onClick={() => pick(true)}>从自选导入</button>
            <button onClick={() => intent.trim() ? ask(intent) : go('memory')}>查我的记录</button>
          </div>
          <button className="fp-primary" onClick={submit}>{intent.trim() ? isQuestion(intent) ? '查询记录' : '预览委托' : '建立委托'}<ArrowRight size={15}/></button>
        </div>
      </div>
      {!live.length && <div className="fp-examples"><small>试试</small>{examples.map((e,i) =>
        <button key={i} onClick={() => set(e)}>{['毛利率变化','股价波动','营收增长'][i]}</button>)}</div>}
      {!!live.length && <div className="fp-examples"><small>问助手</small>
        {['最近数据变了多少？','哪些委托缺数据？','还有哪些待复核？','持仓权重达到条件了吗？'].map(x =>
          <button key={x} onClick={() => ask(x)}>{x}</button>)}</div>}
    </section>
    {question && <div className="fp-stack-sm"><div className="fp-row">
      <b>{question}</b><button aria-label="关闭查询" className="fp-icon" onClick={() => ask('')}><X size={14}/></button></div>
      {queryKind(question) ? <Briefing query={question}/> : <ArchiveSearch query={question}/>}</div>}
    <div className="fp-metrics">
      {([
        ['跟踪中', live.length, 'rules'], ['待复核', open.length, 'inbox'],
        ['待补数据', gaps.length, 'rules'], ['近七日已处理', s.reviews.filter(x => x.decision && x.decision.at >= s.now-604800000).length, 'diary']
      ] as const).map(([label,n,dest],i) => <button key={label} onClick={() => go(dest, i === 2 ? gaps[0]?.id : undefined)}>
        <span>{label}</span><strong className={n && i === 2 ? 'fp-amber' : ''}>{n}</strong><ChevronRight size={14}/>
      </button>)}
    </div>
    <div className="fp-columns">
      <div className="fp-stack">
        {open.length > 0 && <Panel title="现在值得看" action={<button className="fp-link" onClick={() => go('inbox')}>全部复核</button>}>
          {open.slice(0,4).map(r => {
            const v = ruleFor(s,r)
            return <button key={r.id} className="fp-entry" onClick={() => go('inbox',r.id)}>
              <div><b>{v.symbol}</b><span>{conditionLabel(v)}</span><small>{r.observation.period} · {r.reason === 'revision' ? '原始数据有修订' : when(r.openedAt)}</small></div>
              <strong>{observedValue(v,r.observation)}</strong><ChevronRight size={15}/>
            </button>
          })}
        </Panel>}
        <Panel title="跟踪清单" action={<button className="fp-link" onClick={() => go('rules')}>管理委托 <ArrowUpRight size={14}/></button>}>
          {!live.length && <Empty title="还没有正在跟踪的委托"><p>选择一个指标，留下你想验证的判断。助手会按约定检查，并标记无法核实的数据。</p>
            <button onClick={() => showEditor({})}>添加第一条</button></Empty>}
          {live.slice(0,7).map(m => {
            const v = currentVersion(m)
            return <button key={m.id} className="fp-entry" onClick={() => go('rules',m.id)}>
              <div><b>{v.symbol}</b><span>{conditionLabel(v)}</span>
                <small>{m.gap ? '待补数据' : m.last ? when(m.lastSuccess) : '等待首次取数'}</small></div>
              <Trend rule={m}/><strong>{m.gap ? '—' : m.last ? observedValue(v,m.last) : '…'}</strong>
              <ChevronRight size={15}/>
            </button>
          })}
        </Panel>
        {gaps.length > 0 && <div className="fp-warning"><CircleAlert size={15}/> {gaps.length} 项检查缺少必要数据。
          <button className="fp-link" onClick={connect}>管理数据连接</button></div>}
      </div>
      <div className="fp-stack">
        <Panel title="接下来"><div className="fp-pad fp-timeline">
          {!!next && <div><small>{next <= s.now ? '即将检查' : when(next)}</small><p>下一轮指标检查</p></div>}
          {later.slice(0,3).map(r => <div key={r.id}><small>{when(r.dueAt)}</small>
            <button className="fp-link" onClick={() => go('inbox',r.id)}>{ruleFor(s,r).symbol} · 延期复核</button></div>)}
          <div><small>{prefs.weeklyEnabled ? when(s.nextDigest) : '已暂停'}</small>
            <button className="fp-link" onClick={() => go('diary')}>个人研究周复盘</button></div>
          <div><small>跨设备</small><button className="fp-link" onClick={() => go('settings')}>
            {s.bridge.paired ? (s.bridge.issue ? '连接待恢复' : prefs.sync ? '已配对网页端' : '同步已暂停') : '连接网页收件箱'} <ArrowUpRight size={13}/></button></div>
        </div></Panel>
        <Panel title="研究偏好" action={<button className="fp-link" onClick={() => go('settings')}>编辑</button>}>
          <div className="fp-pad fp-stack-sm"><p>{prefs.focus || '记录你最常关注的行业、指标与风险。'}</p>
            {prefs.horizon && <small>{prefs.horizon}</small>}{prefs.constraints && <div className="fp-callout">{prefs.constraints}</div>}
          </div>
        </Panel>
      </div>
    </div>
    {chooser && <ThesisChooser close={() => choose(false)}/>}
    {watch && <WatchChooser close={() => pick(false)}/>}
  </div>
}

export function PersonalDesk() {
  const client = useFinagentClient()
  const [state, set] = useState<PersonalSnapshot>()
  const [pending, lock] = useState(false)
  const [error, warn] = useState('')
  const [toast, show] = useState('')
  const [tab, select] = useAtom(deskTabAtom)
  const [incoming, clear] = useAtom(incomingThesis)
  const [intent, clearIntent] = useAtom(incomingIntent)
  const [focusId, focus] = useAtom(deskFocusAtom)
  const [editor, edit] = useState<Editor>()
  const theme = useTheme()
  const navigate = useSetAtom(navSectionAtom)
  const activate = useSetAtom(activeSymbolAtom)
  const view = useSetAtom(activeViewAtom)
  const settings = useSetAtom(settingsTabAtom)
  const ticket = useRef(0)
  const busy = useRef(false)
  const scroll = useRef<HTMLDivElement>(null)
  const send = useCallback(async (action: PersonalCommand, success?: string) => {
    if (!client.personal) { warn('请通过 FinMate 桌面应用打开投研助手。'); return false }
    const passive = action.type === 'snapshot'
    if (busy.current) return false
    if (!passive) { busy.current = true; lock(true); warn('') }
    const n = ++ticket.current
    try {
      const result = await client.personal.command(action)
      if (n !== ticket.current) return false
      if (!result.ok) { warn(result.error.message); return false }
      set(result.data)
      if (success) show(success)
      return true
    } catch { warn('与个人投研服务的连接中断，请稍后刷新。'); return false }
    finally { if (!passive) { busy.current = false; lock(false) } }
  }, [client])
  useEffect(() => {
    void send({ type:'snapshot' })
    const timer = setInterval(() => { if (!document.hidden) void send({ type:'snapshot' }) }, 7000)
    const onFocus = () => void send({type:'snapshot'})
    window.addEventListener('focus', onFocus)
    return () => { clearInterval(timer); window.removeEventListener('focus', onFocus) }
  }, [send])
  useEffect(() => {
    if (intent === null) return
    edit({text:intent})
    clearIntent(null)
  },[intent,clearIntent])
  useEffect(() => {
    if (!incoming) return
    edit({ initial: [{ ...blankRule('margin',incoming.symbol), hypothesis: incoming.summary.slice(0,1200),
      originThesisId: incoming.id, originUpdatedAt: incoming.updatedAt }] })
    clear(null)
  }, [incoming,clear])
  useEffect(() => {
    if (!toast) return
    const timeout = setTimeout(() => show(''), 2900)
    return () => clearTimeout(timeout)
  }, [toast])
  const go = (next: Tab, id?: string) => {
    focus(id)
    select(next)
    scroll.current?.scrollTo({ top:0 })
  }
  const openSymbol = (symbol: string) => { activate(symbol); view('chart'); navigate('watchlist') }
  const connect = () => { settings('connections'); navigate('settings') }
  const Pages = { home: Home, rules: Rules, inbox: Reviews, memory: Memory, diary: Diary, settings: Preferences }
  const Page = Pages[tab]
  const count = state?.reviews.filter(x => x.state === 'open').length ?? 0
  const alert = error || state?.serviceIssue
  return <main className="fp" aria-label="个人投研助手">
    <header className="fp-top fp-row">
      <nav>{(Object.keys(tabs) as Tab[]).map(k => <button key={k} onClick={() => go(k)} aria-current={k === tab ? 'page' : undefined}>
        {tabs[k]}{k === 'inbox' && count > 0 && <span>{count}</span>}</button>)}</nav>
      <div className="fp-actions">
        <button className="fp-icon" aria-label="刷新状态" title="刷新本地状态" onClick={() => { warn(''); void send({ type:'snapshot' }, '状态已更新') }}><RefreshCw size={15}/></button>
        <button className="fp-icon" aria-label="切换明暗主题" title="明暗主题" onClick={() => theme.setMode(document.documentElement.classList.contains('dark') ? 'light' : 'dark')}>
          {theme.mode === 'dark' ? <Sun size={16}/> : <Moon size={16}/>}</button>
        <button className="fp-primary" disabled={!state} onClick={() => edit({})}><Plus size={15}/>新建委托</button>
      </div>
    </header>
    <div className="fp-scroll" ref={scroll}><div className="fp-inner">
      {alert && <div className="fp-warning fp-row" role="alert">{alert}<button onClick={() => warn('')}><X size={14}/></button></div>}
      {state?.demo && <div className="fp-warning">演示模式 · 已暂停个人数据监测、研究与同步。</div>}
      {state ? <Desk.Provider value={{ state, pending, error, send, go, focusId, openSymbol, connect, showEditor:edit }}>
        {tab !== 'home' && <div className="fp-page-heading"><span className="fp-kicker">FinMate</span><h1>{tabs[tab]}</h1></div>}
        <Page key={tab + (focusId ?? '')}/>
        {editor && <RuleEditor data={editor} close={() => edit(undefined)}/>}
      </Desk.Provider> : !alert && <p>正在读取本地记录…</p>}
    </div></div>
    {toast && <div className="fp-toast" role="status"><Check size={16}/>{toast}</div>}
  </main>
}
