/** The user owns the mandate. Facts, model notes and review decisions are separate records. */
export const personalMetrics = {
  margin: { title: '季度毛利率同比变化', unit: '个百分点', limit: -2, field: 'GrossMgn' },
  revenue: { title: '季度营收同比增长', unit: '%', limit: 0, field: 'OperatingRevenue' },
  capex: { title: '季度资本开支同比增长', unit: '%', limit: 0, field: 'CapEx' },
  weight: { title: '单一持仓占总资产', unit: '%', limit: 20, field: 'marketValueBase' },
  move: { title: '相对前收涨跌幅', unit: '%', limit: -5, field: 'prevClose' },
  price: { title: '最新价', unit: '', limit: 100, field: 'lastPrice' },
  news: { title: '新增关联新闻', unit: '条', limit: 1, field: 'research.news' },
} as const
export type Metric = keyof typeof personalMetrics
export type Operator = 'lte' | 'gte' | 'lt' | 'gt' | 'abs'
export type PersonalRule = {
  symbol: string
  hypothesis: string
  metric: Metric
  operator: Operator
  threshold: number
  keyword: string
  intervalMinutes: number
  until: number
  firstHit: boolean
  autoResearch: boolean
  originThesisId?: string
  originUpdatedAt?: number
}
export type RuleVersion = PersonalRule & { number: number; savedAt: number; reason: string }

export interface SourceFact {
  id: string
  provider: string
  providerId?: string
  instrumentId?: string
  numericValue?: number
  unit?: string
  field: string
  label: string
  value: string
  asOf: number
  fetchedAt: number
  delayed?: boolean
  filedAt?: number
  url?: string
}
export interface Observation {
  id: string
  /** The fiscal period or market session being compared, independent of fetch time. */
  period: string
  checkedAt: number
  value: number
  facts: SourceFact[]
  detail: string
}
export interface Mandate {
  id: string
  versions: RuleVersion[]
  status: 'active' | 'paused' | 'expired' | 'archived'
  nextAt: number
  lastCheck?: number
  lastSuccess?: number
  last?: Observation
  trend?: { at: number; value: number }[]
  gap?: string
  lastHit?: boolean
  lastNewsAt?: number
  lastNewsIds?: string[]
  deliveredFacts: string[]
}
export interface PersonalReview {
  id: string
  ruleId: string
  version: number
  observation: Observation
  /** Baseline recorded at the time of the event; a later refresh cannot mutate it. */
  previous?: Observation
  openedAt: number
  reason: 'threshold' | 'revision' | 'new-period' | 'manual'
  state: 'open' | 'later' | 'decided' | 'superseded'
  dueAt?: number
  remoteFollowup?: boolean
  seenAt?: number
  /** Changes on every user action. Reject stale mobile or desktop decisions. */
  revision: number
  decision?: { at: number; kind: 'keep' | 'revise' | 'dismiss'; note: string; nextVersion?: number }
  useful?: boolean
  feedbackAt?: number
  needsEvidenceAt?: number
  lastEvidenceCheckAt?: number
  deferredCount?: number
}
export interface ResearchNote {
  role: '核对数据' | '反向审查' | '组合视角' | '研究汇总'
  text: string
  refs: string[]
  relatedFacts?: SourceFact[]
  mode: 'local' | 'model' | 'unavailable'
}
export interface ResearchJob {
  id: string
  reviewId: string
  symbol: string
  createdAt: number
  status: 'pending' | 'running' | 'waiting' | 'complete' | 'partial' | 'failed' | 'interrupted'
  completedAt?: number
  runId?: string
  reportId?: string
  reportOutline?: {
    generatedAt: number
    sections: { key: string; verdict: string; references: number }[]
    sources: { capability: string; status: string; asOf?: number }[]
  }
  notes: ResearchNote[]
  reason?: string
  deep: boolean
  team: boolean
  modelCalls: number
  reservedAt?: number
  startedRole?: ResearchNote['role']
  cancelled?: boolean
  strategy: 'earnings' | 'risk-review' | 'event-driven' | 'technical'
}
export interface PersonalPreferences {
  horizon: string
  focus: string
  constraints: string
  quietFrom: number
  quietTo: number
  dailyLimit: number
  researchLimit: number
  weeklyDay: number
  weeklyHour: number
  weeklyEnabled: boolean
  desktop: boolean
  background: boolean
  /** Opt in to model-backed, role-separated research over public numeric facts. */
  modelTeam: boolean
  /** Extra consent for sharing the symbol and public indicator with the paired OpenDot owner. */
  shareDetails: boolean
  /** Separate opt-in for anonymized risk totals and structured research queries. */
  shareAnalysis: boolean
  sync: boolean
}
export const personalDefaults: PersonalPreferences = {
  horizon: '', focus: '', constraints: '', quietFrom: 22, quietTo: 8, dailyLimit: 4,
  researchLimit: 2, weeklyDay: 0, weeklyHour: 10, weeklyEnabled: true,
  desktop: true, background: false, modelTeam: false, shareDetails: false, shareAnalysis: false, sync: false,
}
export interface PersonalMemory {
  id: string
  reviewId?: string
  symbol?: string
  body: string
  createdAt: number
  kind: '判断' | '复盘' | '偏好' | '待核实'
}
export interface PersonalLog {
  id: string
  time: number
  label: string
  ruleId?: string
  reviewId?: string
}
export interface Digest {
  id: string
  createdAt: number
  since: number
  headline: string
  lines: string[]
  reviewIds: string[]
  completed: number
  evaluated: number
  correct: number
  gaps: number
}
export interface Delivery {
  id: string
  kind: 'review' | 'reminder' | 'weekly' | 'research'
  subjectId: string
  createdAt: number
  notifiedAt?: number
  desktop?: 'sent' | 'unavailable' | 'off'
  remote: 'waiting' | 'sent' | 'off' | 'cancelled'
  cancelled?: boolean
  attempts: number
}
export interface PersonalSnapshot {
  rules: Mandate[]
  reviews: PersonalReview[]
  jobs: ResearchJob[]
  digests: Digest[]
  preferences: PersonalPreferences
  memories: PersonalMemory[]
  log: PersonalLog[]
  deliveries: Delivery[]
  bridge: { port: number; name?: string; paired: boolean; lastSync?: number; issue?: string; pendingClear?: boolean }
  nextDigest: number
  running: boolean
  demo: boolean
  modelAvailable: boolean
  serviceIssue?: string
  now: number
}
export type PersonalCommand =
  | { type: 'snapshot' | 'checkAll' | 'digest' | 'unpair' | 'sync' }
  | { type: 'create'; rules: PersonalRule[] }
  | { type: 'update'; id: string; version: number; rule: PersonalRule; reason: string }
  | { type: 'status'; id: string; version: number; status: 'active' | 'paused' | 'archived' }
  | { type: 'check' | 'manual' | 'forget' | 'resumeResearch' | 'cancelResearch'; id: string }
  | { type: 'read'; id: string; revision: number }
  | { type: 'resolveEvidence'; id: string; revision: number; requestedAt: number }
  | { type: 'defer'; id: string; revision: number; until: number }
  | { type: 'decide'; id: string; revision: number; kind: 'keep' | 'dismiss' | 'revise'; note: string; rule?: PersonalRule }
  | { type: 'feedback'; id: string; useful: boolean }
  | { type: 'research'; id: string; deep: boolean; team: boolean }
  | { type: 'preferences'; value: PersonalPreferences }
  | { type: 'remember'; symbol?: string; kind: PersonalMemory['kind']; body: string }
  | { type: 'pair'; port: number; code: string }

export function currentVersion(mandate: Mandate): RuleVersion {
  return mandate.versions[mandate.versions.length - 1]!
}
export function conditionLabel(rule: PersonalRule): string {
  const { title, unit } = personalMetrics[rule.metric]
  if (rule.metric === 'news') return rule.keyword ? `新增新闻含“${rule.keyword}”` : '出现新关联新闻'
  const comparator = {abs:'绝对值 ≥',lte:'≤',gte:'≥',lt:'<',gt:'>'}[rule.operator]
  return `${title} ${comparator} ${rule.threshold}${unit}`
}
export function observedValue(rule: PersonalRule, obs: Observation): string {
  return `${Number(obs.value.toFixed(4))}${personalMetrics[rule.metric].unit}`
}
