import { randomUUID } from 'node:crypto'
import {
  currentVersion, personalDefaults, personalMetrics, observedValue, conditionLabel,
  type Delivery, type Digest, type Mandate, type Metric, type Observation,
  type PersonalPreferences, type PersonalReview, type PersonalRule, type PersonalSnapshot,
  type ResearchJob, type ResearchOpinion, type ResearchOutcome,
} from '@finagent/core'
import { DAY, MINUTE, factId, matches } from './facts.ts'

export class InvalidCommand extends Error {}
export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new InvalidCommand(message)
}
export function string(value: unknown, max: number, required = false) {
  check(typeof value === 'string' && value.length <= max && (!required || value.trim()), '文字为空或超出长度限制')
  return value.trim()
}
export function symbolOf(value: unknown) {
  const symbol = string(value, 14, true).toUpperCase()
  check(/^[A-Z0-9]{1,6}\.(US|HK|SG|SH|SZ|HAS)$/.test(symbol), '请输入带市场后缀的代码，如 600519.SH')
  return symbol
}
export function integer(value: unknown, min: number, max: number) {
  check(typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max,
    `请输入 ${min} 到 ${max} 之间的整数`)
  return value
}
export function flag(value: unknown) {
  check(typeof value === 'boolean', '开关值无效')
  return value
}
export function preferences(input: PersonalPreferences): PersonalPreferences {
  check(input && typeof input === 'object', '偏好格式有误')
  return {
    horizon: string(input.horizon, 100), focus: string(input.focus, 500),
    constraints: string(input.constraints, 800), quietFrom: integer(input.quietFrom, 0, 23),
    quietTo: integer(input.quietTo, 0, 23), dailyLimit: integer(input.dailyLimit, 0, 25),
    researchLimit: integer(input.researchLimit, 0, 10), weeklyDay: integer(input.weeklyDay, 0, 6),
    weeklyHour: integer(input.weeklyHour, 0, 23), weeklyEnabled: flag(input.weeklyEnabled),
    desktop: flag(input.desktop), background: flag(input.background), modelTeam: flag(input.modelTeam),
    shareDetails: flag(input.sync) && flag(input.shareDetails), sync: flag(input.sync),
    shareAnalysis: input.sync && input.shareDetails && flag(input.shareAnalysis),
  }
}
export function validateRule(input: PersonalRule, now: number): PersonalRule {
  check(input && typeof input === 'object', '请补全跟踪内容')
  const { metric, operator, threshold } = input
  check(Object.hasOwn(personalMetrics, metric), '暂不支持该指标')
  check(['lte', 'gte', 'lt', 'gt', 'abs'].includes(operator), '比较条件无效')
  check(Number.isFinite(threshold) && Math.abs(threshold) <= 1e10, '请输入有限的阈值')
  if (operator === 'abs') check(threshold > 0 && !['price','weight','news'].includes(metric), '绝对变化阈值必须大于零')
  if (metric === 'weight') check(threshold >= 0 && threshold <= 100, '权重应在 0 到 100 之间')
  if (metric === 'price') check(threshold > 0, '价格必须大于零')
  if (metric === 'news') check(operator === 'gte' && threshold === 1, '新闻条件应为新增一条以上')
  const intervalMinutes = integer(input.intervalMinutes, 15, 7 * 1440)
  const until = integer(input.until, 0, now + 3653 * DAY)
  check(until === 0 || until > now, '截止日期应晚于现在')
  const symbol = symbolOf(input.symbol)
  return { symbol, metric, operator, threshold, intervalMinutes, until,
    firstHit: flag(input.firstHit), autoResearch: flag(input.autoResearch),
    hypothesis: string(input.hypothesis, 1200, true),
    keyword: metric === 'news' ? string(input.keyword, 80) : '',
    ...(input.originThesisId ? { originThesisId: string(input.originThesisId, 128, true),
      originUpdatedAt: input.originUpdatedAt === undefined ? undefined : integer(input.originUpdatedAt,0,Number.MAX_SAFE_INTEGER) } : {}) }
}

export type Ledger = Omit<PersonalSnapshot, 'now' | 'running' | 'demo' | 'modelAvailable'> & {
  schema: 1
  lastCommandIds: string[]
  receipts: { id: string; result: 'ok' | 'stale' }[]
  lastAutomaticDigest?: number
}
export function nextWeekly(p: PersonalPreferences, now: number) {
  const d = new Date(now)
  d.setDate(d.getDate() + (p.weeklyDay - d.getDay() + 7) % 7)
  d.setHours(p.weeklyHour, 0, 0, 0)
  if (d.getTime() <= now) d.setDate(d.getDate() + 7)
  return d.getTime()
}
export function initialState(): Ledger {
  const port = Number(process.env.FOLIO_INBOX_PORT)
  return { schema: 1, rules: [], reviews: [], log: [], jobs: [], memories: [], digests: [],
    preferences: { ...personalDefaults }, nextDigest: nextWeekly(personalDefaults, Date.now()),
    deliveries: [], bridge: { port: Number.isInteger(port) && port > 0 && port < 65536 ? port : 3000, paired: false }, lastCommandIds: [], receipts: [] }
}
export function log(s: Ledger, label: string, ruleId?: string, reviewId?: string) {
  s.log.unshift({ id: randomUUID(), time: Date.now(), label, ruleId, reviewId })
  s.log.length = Math.min(s.log.length, 750)
}
export function dayKey(at: number) {
  const date = new Date(at)
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-')
}
export function canInterrupt(s: Ledger, now: number) {
  const { quietFrom: a, quietTo: b, dailyLimit } = s.preferences
  const hour = new Date(now).getHours()
  const muted = a < b ? hour >= a && hour < b : a > b && (hour >= a || hour < b)
  return !muted && s.deliveries.filter(x => x.notifiedAt && dayKey(x.notifiedAt) === dayKey(now)).length < dailyLimit
}
export function queue(s: Ledger, kind: Delivery['kind'], subjectId: string, revision = 0) {
  const id = factId(kind, subjectId, revision)
  if (s.deliveries.some(x => x.id === id)) return
  s.deliveries.unshift({ id, kind, subjectId, createdAt: Date.now(),
    remote: s.preferences.sync && s.bridge.paired ? 'waiting' : 'off', attempts: 0 })
}
export function cancelNotices(s: Ledger, reviewId: string) {
  for (const row of s.deliveries) {
    if (row.subjectId !== reviewId || row.kind === 'weekly') continue
    row.cancelled = true
    if (row.remote === 'waiting') row.remote = 'cancelled'
  }
}
export const unresolved = (r: PersonalReview) => r.state === 'open' || r.state === 'later'
export function retire(s: Ledger, ruleId: string) {
  for (const r of s.reviews.filter(x => x.ruleId === ruleId && unresolved(x))) {
    r.state = 'superseded'
    r.revision++
    cancelNotices(s, r.id)
  }
}
export function revise(s: Ledger, m: Mandate, rule: PersonalRule, reason: string, now: number) {
  const last = currentVersion(m)
  check(last.symbol === rule.symbol, '更换标的请新建委托')
  retire(s, m.id)
  m.versions.push({ ...rule, number: last.number + 1, reason, savedAt: now })
  m.gap = undefined
  m.last = undefined
  m.trend = []
  m.lastHit = undefined
  m.lastCheck = m.lastSuccess = m.lastNewsAt = undefined
  m.lastNewsIds = []
  m.deliveredFacts = []
  m.nextAt = now
  if (m.status === 'expired') m.status = 'active'
  log(s, `${rule.symbol} · 用户确认第 ${last.number + 1} 版判断`, m.id)
}
export function scheduleResearch(s: Ledger, review: PersonalReview, deep: boolean, team: boolean) {
  check(unresolved(review), '该复核项已经结束')
  check(!s.jobs.some(j => j.reviewId === review.id && ['pending', 'running', 'waiting','interrupted'].includes(j.status)),
    '该项已有研究在进行')
  const rule = currentVersion(s.rules.find(x => x.id === review.ruleId)!)
  const strategy: ResearchJob['strategy'] = rule.metric === 'weight' ? 'risk-review' :
    rule.metric === 'news' ? 'event-driven' : ['price', 'move'].includes(rule.metric) ? 'technical' : 'earnings'
  const job: ResearchJob = { id: randomUUID(), reviewId: review.id, symbol: rule.symbol,
    createdAt: Date.now(), deep, team, strategy, status: 'pending', notes: [], modelCalls: 0 }
  s.jobs.unshift(job)
  log(s, `${rule.symbol} · 已排入${deep ? '深度研究' : '证据复核'}`, review.ruleId, review.id)
}
const periodic = (m: Metric) => ['margin','revenue','capex'].includes(m)
export function openReview(s: Ledger, m: Mandate, obs: Observation, reason: PersonalReview['reason']) {
  const rule = currentVersion(m)
  // Chain corrections to the preceding event. A restatement can return to an earlier
  // reported number without being a duplicate of the original disclosure.
  const previousEvent = reason === 'revision' ? s.reviews.find(x => x.ruleId === m.id &&
    x.version === rule.number && x.observation.period === obs.period && x.reason !== 'manual') : undefined
  const key = reason === 'manual' ? randomUUID() :
    reason === 'revision' ? ['revision', previousEvent?.id, m.last?.id] : 'auto'
  const id = factId(m.id, rule.number, obs.id, key)
  if (s.reviews.some(x => x.id === id)) return
  const review: PersonalReview = {
    id, ruleId: m.id, version: rule.number, observation: obs, openedAt: Date.now(),
    previous: m.last && m.last.id !== obs.id && rule.metric !== 'news' ? m.last : undefined,
    reason, state: 'open', revision: 1,
  }
  s.reviews.unshift(review)
  if (reason !== 'manual') {
    queue(s, 'review', review.id)
    if (rule.autoResearch && s.preferences.researchLimit > 0) scheduleResearch(s, review, true, s.preferences.modelTeam)
    else if (rule.autoResearch) log(s, `${rule.symbol} · 研究额度为零，未安排自动研究`, m.id, review.id)
  }
  log(s, `${rule.symbol} · ${reason === 'revision' ? '原始数据已修订' : reason === 'manual' ? '发起复核' : '达到复核条件'}`, m.id, review.id)
}
export function recordObservation(s: Ledger, m: Mandate, obs: Observation) {
  const rule = currentVersion(m)
  const prior = m.last
  const hit = matches(rule, obs.value)
  const first = prior === undefined
  const financial = periodic(rule.metric)
  const newPeriod = prior?.period !== obs.period
  const correction = !first && financial && !newPeriod && prior.id !== obs.id
  const crossed = hit && (first ? rule.firstHit : !m.lastHit || rule.metric === 'news' || (financial && newPeriod))
  // A continuously breached price/weight limit stays quiet, even on another day.
  // Financial restatements may matter in either direction.
  if (correction) {
    for (const item of s.reviews.filter(x => x.ruleId === m.id && unresolved(x) && x.observation.period === obs.period)) {
      item.state = 'superseded'
      item.revision++
      cancelNotices(s, item.id)
    }
  }
  if (obs.facts.length && (correction || (crossed && !m.deliveredFacts.includes(obs.id)))) {
    openReview(s, m, obs, correction ? 'revision' : financial && !first ? 'new-period' : 'threshold')
    m.deliveredFacts.unshift(obs.id)
    m.deliveredFacts = m.deliveredFacts.slice(0, 500)
  }
  if (rule.metric === 'news') {
    m.lastNewsAt = obs.checkedAt
    m.lastNewsIds = [...obs.facts.map(f => f.id), ...(m.lastNewsIds ?? [])].slice(0, 600)
  }
  if (m.gap) log(s, `${rule.symbol} · 数据恢复`, m.id)
  if (!prior || prior.id !== obs.id) {
    m.trend = [...(m.trend ?? []), { at: obs.checkedAt, value: obs.value }].slice(-40)
  }
  m.last = obs
  m.lastHit = hit
  m.lastCheck = m.lastSuccess = obs.checkedAt
  m.nextAt = obs.checkedAt + rule.intervalMinutes * MINUTE
  m.gap = undefined
}
export function defer(s: Ledger, review: PersonalReview, until: number, receivedAt?: number) {
  check(unresolved(review), '这项复核已经结束')
  const now = receivedAt ?? Date.now()
  review.dueAt = integer(until, now + (receivedAt === undefined ? MINUTE : 1), now + 365 * DAY)
  review.state = 'later'
  review.deferredCount = (review.deferredCount ?? 0) + 1
  review.revision++
  cancelNotices(s, review.id)
  log(s, `延至 ${new Date(until).toLocaleString('zh-CN')} 再提醒`, review.ruleId, review.id)
}
export function buildDigest(s: Ledger, now: number, opinions: ResearchOpinion[], outcomes: ResearchOutcome[], unavailable: boolean) {
  const since = now - DAY * 7
  const live = s.rules.filter(x => x.status === 'active')
  const gaps = live.filter(x => x.gap || !x.lastSuccess)
  const recent = s.reviews.filter(x => x.openedAt >= since)
  const decided = s.reviews.filter(x => x.decision && x.decision.at >= since)
  const backlog = s.reviews.filter(unresolved)
  const tracked = new Set(s.rules.map(m => currentVersion(m).symbol))
  const ids = new Set(opinions.filter(x => tracked.has(x.symbol)).map(x => x.id))
  const measured = outcomes.filter(x => x.evaluatedAt >= since && ids.has(x.opinionId) &&
    x.status === 'evaluated' && x.directionCorrect !== undefined)
  const correct = measured.filter(x => x.directionCorrect).length
  const notes = s.memories.filter(x => x.createdAt >= since && x.kind === '待核实' && !x.reviewId)
  const assessed = s.reviews.filter(r => r.feedbackAt && r.feedbackAt >= since && r.useful !== undefined)
  const research = s.jobs.filter(j => j.createdAt >= since)
  const followups = backlog.filter(r => r.needsEvidenceAt)
  const digest: Digest = { id: randomUUID(), createdAt: now, since, gaps: gaps.length,
    headline: `本周新增 ${recent.length} 项，完成 ${decided.length} 项，仍有 ${backlog.length} 项待复核`,
    completed: decided.length, evaluated: measured.length, correct, reviewIds: [...new Set([...recent, ...decided, ...backlog].map(r => r.id))],
    lines: [
      ...(s.preferences.horizon ? [`研究期限 · ${s.preferences.horizon}`] : []),
      ...(s.preferences.focus ? [`本周关注 · ${s.preferences.focus}`] : []),
      ...(s.preferences.constraints ? [`个人约束 · ${s.preferences.constraints}`] : []),
      ...(assessed.length ? [`本周评价 ${assessed.length} 条，${assessed.filter(r => r.useful).length} 条有用。${assessed.some(r => !r.useful) ? '可检查低价值提醒的阈值或频率。' : ''}`] : []),
      ...(research.length ? [`研究任务 ${research.length} 个，已完成 ${research.filter(j => j.status === 'complete').length} 个，附加角色模型请求 ${research.reduce((n,j) => n+j.modelCalls,0)} 次。`] : []),
      ...(followups.length ? [`还有 ${followups.length} 条跨端补证据请求待处理。`] : []),
      ...recent.slice(0, 20).map(item => {
        const rule = s.rules.find(x => x.id === item.ruleId)!.versions[item.version - 1]!
        return `${rule.symbol} · ${conditionLabel(rule)}，观察到 ${observedValue(rule, item.observation)}`
      }),
      ...live.filter(m => currentVersion(m).metric === 'weight' && m.last && !m.gap)
        .map(m => `${currentVersion(m).symbol} · 最新账户权重 ${observedValue(currentVersion(m), m.last!)}`),
      ...decided.filter(r => r.decision?.kind === 'revise').map(r => `修订判断 · ${r.decision!.note}`),
      ...gaps.map(m => `待补数据 · ${currentVersion(m).symbol} · ${m.gap || '尚未取得有效快照'}`),
      ...notes.map(n => `下周核实 · ${n.body}`),
      unavailable ? '未能更新或读取历史观点评估，统计可能不完整' : measured.length
        ? `本周到期的研究观点中，${correct} / ${measured.length} 与观察方向一致。仅作观察，不代表收益。`
        : '暂无已到期且可以评估的关联研究观点。',
      `下周继续跟踪 ${live.length} 条委托，其中 ${backlog.filter(r => r.state === 'later').length} 项复核已延期。`,
    ] }
  s.digests.unshift(digest)
  if (s.digests.length > 104) s.digests.length = 104
  log(s, '已保存本周复盘')
  return digest
}
