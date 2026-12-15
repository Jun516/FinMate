import { currentVersion, personalMetrics, observedValue, type PersonalReview, type SourceFact } from '@finagent/core'
import { CredentialStore } from '../credentialStore.ts'
import { mutate } from './commands.ts'
import { flag, integer, check, string, InvalidCommand, type Ledger, unresolved, defer, log } from './policy.ts'

type Action = { id: string; kind: 'read' | 'defer' | 'question' | 'dismiss'; reviewId: string; revision: number; until?: number }
type Receipt = { id: string; result: 'ok' | 'stale' }
type Batch = { accepted: string[]; actions: Action[] }

// A narrow wire format. Never serialize the ledger, a raw report or a research prompt.
function projectFact(f: SourceFact) {
  return {
    id: f.id, label: f.label.slice(0, 80), field: f.field.slice(0, 80), value: f.value.slice(0, 100),
    provider: f.provider.slice(0, 90), asOf: f.asOf, filedAt: f.filedAt, delayed: Boolean(f.delayed),
  }
}
function projectReview(s: Ledger, item: PersonalReview) {
  const rule = s.rules.find(r => r.id === item.ruleId)!.versions[item.version - 1]!
  const show = s.preferences.shareDetails && rule.metric !== 'weight'
  const obs = item.observation
  const job = s.jobs.find(j => j.reviewId === item.id && !j.cancelled)
  return {
    id: item.id, revision: item.revision, state: item.state, ruleId: item.ruleId, version: item.version,
    openedAt: item.openedAt, dueAt: item.dueAt, seenAt: item.seenAt,
    symbol: show ? rule.symbol : undefined,
    subject: show ? personalMetrics[rule.metric].title : '个人投资复核',
    value: show ? observedValue(rule, obs) : undefined,
    period: show ? obs.period : undefined,
    facts: show && rule.metric !== 'news' ? obs.facts.slice(0, 4).map(projectFact) : [],
    evidenceRequested: Boolean(item.needsEvidenceAt),
    evidenceCheckedAt: item.lastEvidenceCheckAt,
    reportId: show ? job?.reportId : undefined,
    research: job?.status,
    changed: item.reason === 'revision',
  }
}
function analysisSnapshot(s: Ledger) {
  if (!s.preferences.shareAnalysis || !s.preferences.shareDetails) return undefined
  const active = s.rules.filter(m => m.status === 'active')
  const weights = active.filter(m => currentVersion(m).metric === 'weight')
  return {
    risk: { watched: weights.length, missing: weights.filter(m => m.gap || !m.last).length,
      triggered: weights.filter(m => !m.gap && m.lastHit).length },
    rules: active.filter(m => !['weight','news'].includes(currentVersion(m).metric)).map(m => {
      const v = currentVersion(m)
      return { id: m.id, version: v.number, symbol: v.symbol, metric: v.metric,
        title: personalMetrics[v.metric].title, unit: personalMetrics[v.metric].unit,
        operator: v.operator, threshold: v.threshold, until: v.until, gap: !!m.gap || !m.last,
        trend: m.trend?.slice(-2) ?? [], lastSuccess: m.lastSuccess,
        facts: m.last?.facts.slice(0, 4).map(projectFact) ?? [] }
    }),
    reports: s.jobs.flatMap(job => {
      if (!job.completedAt || !job.reportId || !job.reportOutline || !['partial','complete'].includes(job.status)) return []
      const r = s.reviews.find(x => x.id === job.reviewId)
      const m = active.find(x => x.id === r?.ruleId)
      if (!r || !m || r.version !== currentVersion(m).number || ['weight','news'].includes(currentVersion(m).metric)) return []
      return [{ id: job.reportId, symbol: job.symbol, reviewId: r.id, ruleId: r.ruleId,
        strategy: job.strategy, status: job.status, ...job.reportOutline }]
    }).slice(0, 30),
  }
}
function project(s: Ledger, receipts: Receipt[]) {
  const notices = s.deliveries.filter(d => d.notifiedAt && d.remote === 'waiting' && !d.cancelled).slice(-25)
  const subjects = new Set(notices.map(n => n.subjectId))
  const recent = s.reviews.filter(r => subjects.has(r.id) || unresolved(r))
    .sort((a,b) => Number(b.state === 'later') - Number(a.state === 'later') || b.openedAt-a.openedAt).slice(0, 300)
  const selected = new Map([...recent, ...s.reviews.filter(r => subjects.has(r.id))].map(r => [r.id, r]))
  return {
    notices: notices.map(d => ({ id: d.id, kind: d.kind, subjectId: d.subjectId, createdAt: d.createdAt })),
    reviews: [...selected.values()].map(r => projectReview(s, r)),
    weekly: s.digests.slice(0, 1).map(d => ({ id: d.id, headline: d.headline, createdAt: d.createdAt })),
    symbols: s.preferences.shareDetails ? [...new Set(s.rules.filter(m => m.status === 'active')
      .map(currentVersion).filter(x => x.metric !== 'weight').map(x => x.symbol))] : [],
    analysis: analysisSnapshot(s),
    receipts, policy: { quietFrom: s.preferences.quietFrom, quietTo: s.preferences.quietTo,
      limit: s.preferences.dailyLimit, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
  }
}
function action(raw: unknown): Action {
  const obj = raw as Action
  check(obj && ['read','defer','question','dismiss'].includes(obj.kind), '无效的收件箱请求')
  return { id: string(obj.id, 64, true), reviewId: string(obj.reviewId, 64, true),
    revision: integer(obj.revision, 1, 1e9), kind: obj.kind,
    until: obj.kind === 'defer' ? integer(obj.until, 0, Number.MAX_SAFE_INTEGER) : undefined }
}

export function applyActions(s: Ledger, actions: Action[], now: number): Receipt[] {
  const results: Receipt[] = []
  for (const command of actions) {
    if (s.lastCommandIds.includes(command.id)) { results.push({ id: command.id, result: 'ok' }); continue }
    const r = s.reviews.find(x => x.id === command.reviewId)
    if (!r || !unresolved(r) || command.revision !== r.revision ||
        (command.kind === 'defer' && (!command.until || command.until > now + 365 * 86400000))) {
      results.push({ id: command.id, result: 'stale' })
      continue
    }
    if (command.kind === 'defer') {
      if (command.until! > now) {
        defer(s, r, command.until!, now)
        r.remoteFollowup = true
      } else {
        // The companion already woke up while this desktop was offline.
        r.state = 'open'
        r.seenAt = undefined
        r.deferredCount = (r.deferredCount ?? 0) + 1
        r.dueAt = undefined
        r.remoteFollowup = false
        // Account for both the snooze and the wake-up, just as tickDeadlines does.
        r.revision += 2
        log(s, '网页端的跟进时间已到', r.ruleId, r.id)
      }
    } else if (command.kind === 'dismiss') {
      mutate(s, { type: 'decide', kind: 'dismiss', id: r.id, revision: r.revision, note: '在网页端关闭本次提醒' }, now)
    } else if (command.kind === 'read') {
      mutate(s, { type:'read', id:r.id, revision:r.revision },now)
    } else if (!r.needsEvidenceAt) {
      // Aggregate repeated requests until the desktop owner resolves this gap.
      r.needsEvidenceAt = now
      s.memories.unshift({ id: command.id, reviewId: r.id, kind: '待核实', createdAt: now,
        symbol: currentVersion(s.rules.find(x => x.id === r.ruleId)!).symbol,
        body: '在网页端请求补充证据。请在待复核事项里对照原始来源并决定是否启动深度研究。' })
      log(s, '网页端请求补充证据', r.ruleId, r.id)
    }
    s.lastCommandIds.unshift(command.id)
    s.lastCommandIds = s.lastCommandIds.slice(0, 600)
    results.push({ id: command.id, result: 'ok' })
  }
  return results
}

export class Companion {
  private readonly vault: CredentialStore
  constructor(file: string) { this.vault = new CredentialStore(file) }

  private async post(port: number, path: 'pair' | 'exchange' | 'disconnect' | 'pause', payload: object) {
    const token = path === 'pair' ? undefined : await this.vault.getCredential('inbox')
    if (!token && path !== 'pair') throw new InvalidCommand('配对凭据不可用，请重新连接')
    const res = await fetch(`http://127.0.0.1:${integer(port, 1, 65535)}/api/folio/${path}`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(payload),
    })
    if (!res.ok) throw new InvalidCommand(res.status === 401 || res.status === 403
      ? path === 'pair' ? '配对码已失效或不属于可用工作区，请重新生成' : '本机配对已失效或被撤销，请重新配对'
      : '网页端未接受请求，请检查服务及工作区')
    return await res.json() as Record<string, unknown>
  }

  async pair(port: number, input: string) {
    check(this.vault.isEncryptionAvailable(), '系统安全存储不可用，无法保存配对凭据')
    const code = string(input, 64, true).toUpperCase().replace(/[\s-]/g, '')
    check(/^[A-F0-9]{16}$/.test(code), '请输入网页端提供的 16 位配对码')
    const response = await this.post(port, 'pair', { code })
    const token = string(response.token, 128, true)
    const name = string(response.name, 150, true)
    check(/^[a-f0-9]{64}$/.test(token), '配对凭据格式异常')
    await this.vault.setCredential('inbox', token)
    return { name, port, paired: true }
  }
  async pause(port: number) {
    check((await this.post(port, 'pause', {})).ok === true, '未能清除远端快照')
  }
  async disconnect(port: number) {
    let revoked = false
    try { revoked = flag((await this.post(port, 'disconnect', {})).ok) } catch { /* Revoke locally even if unreachable. */ }
    await this.vault.removeCredential('inbox')
    return revoked
  }
  async exchange(s: Ledger, receipts: Receipt[]): Promise<Batch> {
    const packet = project(s, receipts)
    const res = await this.post(s.bridge.port, 'exchange', packet)
    check(Array.isArray(res.accepted) && Array.isArray(res.actions) && res.actions.length <= 50, '网页端响应无效')
    const accepted = packet.notices.filter(n => (res.accepted as unknown[]).includes(n.id)).map(n => n.id)
    return { accepted, actions: res.actions.map(action) }
  }
}
