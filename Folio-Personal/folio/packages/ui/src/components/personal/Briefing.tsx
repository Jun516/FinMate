import React from 'react'
import { ArrowUpRight } from 'lucide-react'
import { conditionLabel, currentVersion, observedValue } from '@finagent/core'
import { Panel, pendingReview, ruleFor, useDesk, when, type Tab } from './common'
import { symbolsIn } from './intent'

const modes = [
  ['gap',/缺口|缺数|拿不到|待补|未更新|没[有拿到]+数据|没披露|未披露|数据源/],
  ['risk',/权重|持仓|仓位|集中度|风险暴露/],
  ['evidence',/证据|来源|依据是|(?:为什[么麽]|为何|怎么|何时).{0,8}提醒|触发原因|哪[几些]项触发/],
  ['later',/延期|稍后|什么时候|下一次|何时检查/],
  ['open',/待复核|未处理|待办|等我|还没看/],
  ['research',/研究报告|研报|研究进[度展]|整理了什么/],
  ['digest',/周复盘|周报|周总结/],
  ['recent',/读数|现在如何|怎么样了|进展|最新|哪些变化|变了多少|变动|怎么了|跟踪[了什的]|在关注/],
] as const
export const queryKind = (raw:string) => {
  if (/判断|观点|投资逻辑|笔记|记忆/.test(raw) && /历史|回顾|回看|原来|过去|当初|变化|改变|变过|修改|修订|之前/.test(raw)) return undefined
  return modes.find(([,re]) => re.test(raw))?.[0]
}
export const isQuestion = (raw:string) => {
  if (/(?:为什么|为何|怎么|何时).{0,8}提醒|上次.{0,8}提醒.{0,8}(?:原因|依据|为什么)/.test(raw)) return true
  if (/(?:超过|大于|等于|高于|低于|达到|跌破|突破|[<>≤≥])\s*[+-]?\d/.test(raw) &&
      !/有没有|哪些|多少|[吗呢？?]|是否/.test(raw)) return false
  if (/^(请|帮我)?(设定|设置|新建|持续跟踪|监测|监控|跟踪|盯住|关注)/.test(raw.trim()) ||
      /提醒我|时提醒|再提醒|请跟踪|帮我盯|持续关注/.test(raw)) return false
  return /为何|为什么|有没有|回顾|原来|之前|回看|过去|当初|追溯|记忆|历史|怎么|哪些|几条|多少|[吗呢？?]|查一下/.test(raw)
    || !!queryKind(raw)
}
type Entry = { id:string; tab:Tab; title:string; detail:string; line:string; at:number }
export function Briefing({query}:{query:string}) {
  const {state,go} = useDesk()
  const mode = queryKind(query)
  const keys = symbolsIn(query)
  const fits = (symbol:string) => !keys.length || keys.includes(symbol)
  const since = /半年/.test(query) ? state.now-183*86400000 :
    /本周|这周|最近一周|七天|7天/.test(query) ? state.now-7*86400000 :
    /今天/.test(query) ? new Date(state.now).setHours(0,0,0,0) : 0
  const live = state.rules.filter(m => m.status === 'active' && fits(currentVersion(m).symbol))
  const rows:Entry[] = []
  let summary = ''
  if (mode === 'gap' || mode === 'risk' || mode === 'recent') {
    const all = live.filter(m => mode !== 'risk' || currentVersion(m).metric === 'weight')
    const missing = all.filter(m => !!m.gap || !m.last)
    const hit = all.filter(m => !m.gap && m.lastHit)
    const selected = mode === 'gap' ? missing : all
    summary = `${all.length} 条跟踪中，${missing.length} 条缺少数据，${hit.length} 条最近一次达到条件。` +
      (mode === 'risk' ? '范围仅含已设置的单一持仓权重规则。' : '')
    for (const m of selected) {
      const v = currentVersion(m)
      const trend = m.trend ?? []
      const prior = trend.at(-2)
      const last = m.last
      const compare = prior && last && v.metric !== 'news'
        ? `上次 ${observedValue(v,{...last,value:prior.value})} → 本次 ` : ''
      rows.push({ id:m.id, tab:'rules', title:v.symbol+' · '+conditionLabel(v),
        line:m.gap ?? (last ? compare + observedValue(v,last) + ' · ' + last.detail : '等待首份有效数据'),
        at:m.lastCheck ?? v.savedAt,
        detail:m.gap ? '上次成功 '+when(m.lastSuccess) : `${last?.facts[0]?.provider ?? '尚无来源'} · ${when(m.lastSuccess)}` })
    }
  } else if (mode === 'open' || mode === 'evidence' || mode === 'later') {
    for (const r of state.reviews) {
      const v = ruleFor(state,r)
      if (!fits(v.symbol) || (mode === 'open' && r.state !== 'open') ||
          (mode === 'later' && r.state !== 'later')) continue
      const reading = observedValue(v,r.observation)
      rows.push({id:r.id,tab:'inbox',at:r.openedAt,
        title:v.symbol+' · '+conditionLabel(v), line:`观察值 ${reading}，${r.observation.detail}。`,
        detail:r.state === 'later' ? '再次提醒 '+when(r.dueAt) :
          `${r.reason === 'revision' ? '原始数据修订' : r.reason === 'manual' ? '用户发起' : '达到条件'} · ${when(r.openedAt)} · ${pendingReview(r) ? '待处理' : '已结束'}` })
    }
    if (mode === 'later') {
      const next = live.sort((a,b) => a.nextAt-b.nextAt)[0]
      summary = next ? `下一轮检查 · ${currentVersion(next).symbol} · ${when(next.nextAt)}。以下为延期提醒。` : '暂无定时检查。'
    }
  } else if (mode === 'research') {
    for (const job of state.jobs.filter(j => fits(j.symbol))) {
      const verdict = job.notes.find(x => x.role === '研究汇总')
      rows.push({ id:job.reviewId, tab:'inbox', at:job.createdAt, title:job.symbol+' · '+(job.deep ? '深度研究' : '本地核对'),
        line:verdict?.text || job.reason || '研究尚未完成', detail:when(job.createdAt)+' · '+(job.reportId ?? '未关联报告') })
    }
  } else if (mode === 'digest') {
    for (const d of state.digests) rows.push({ id:d.id, tab:'diary', title:when(d.createdAt,true),
      at:d.createdAt, line:d.headline, detail:`${d.gaps} 条待补数据 · ${d.evaluated} 条已评估观点` })
  }
  const sorted = rows.filter(x => x.at >= since).sort((a,b) => b.at-a.at)
  return <Panel title={`本机记录 · ${keys.join('、') || '全部标的'}`}
    action={<button className="fp-link" onClick={() => go('diary')}>看周复盘<ArrowUpRight size={14}/></button>}>
    <div className="fp-pad fp-stack-sm">
      {summary && <b>{summary}</b>}
      <small>{sorted.length ? `找到 ${sorted.length} 条，点击查看依据。` : '这个范围没有匹配的记录。缺少数据时无法判断是否达到条件。'}
        使用上次保存的快照，未调用外部模型或刷新行情。</small>
    </div>
    {sorted.slice(0,10).map((x,i) => <button key={x.id+i} className="fp-list-button" onClick={() => go(x.tab,x.id)}>
      <b>{x.title}</b><span>{x.line}</span><small>{x.detail}</small>
    </button>)}
  </Panel>
}
