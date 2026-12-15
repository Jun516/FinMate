import { randomUUID } from 'node:crypto'
import { currentVersion, type Mandate, type PersonalCommand, type PersonalReview } from '@finagent/core'
import { MINUTE } from './facts.ts'
import {
  check, string, flag, symbolOf, validateRule, preferences, nextWeekly,
  defer, revise, scheduleResearch, retire, openReview, cancelNotices, log, unresolved,
  type Ledger, InvalidCommand, queue,
} from './policy.ts'

export function findRule(s: Ledger, id: string, version?: number) {
  const m = s.rules.find(rule => rule.id === id)
  check(m, '委托不存在')
  check(version === undefined || currentVersion(m).number === version, '委托已更新，请重新打开')
  return m
}
function requireOpen(s: Ledger, id: string, revision: number): PersonalReview {
  const r = s.reviews.find(x => x.id === id)
  check(r && unresolved(r) && r.revision === revision, '复核项已变更，请刷新后重试')
  findRule(s, r.ruleId, r.version)
  return r
}

export function mutate(s: Ledger, c: PersonalCommand, now: number) {
  switch (c.type) {
    case 'create': {
      check(Array.isArray(c.rules) && c.rules.length > 0 && c.rules.length <= 30, '每次可建立 1 至 30 条委托')
      check(s.rules.filter(x => x.status !== 'archived').length + c.rules.length <= 150, '请先归档部分委托')
      for (const draft of c.rules) {
        const rule = validateRule(draft, now)
        check(!s.rules.filter(m => m.status === 'active').map(currentVersion).some(x =>
          x.symbol === rule.symbol && x.metric === rule.metric && x.keyword === rule.keyword &&
          x.hypothesis === rule.hypothesis && x.operator === rule.operator && x.threshold === rule.threshold),
          `${rule.symbol} 已有相同的跟踪条件`)
        const m: Mandate = { id: randomUUID(), nextAt: now, status: 'active', deliveredFacts: [],
          versions: [{ ...rule, number: 1, savedAt: now, reason: '首次确认' }] }
        s.rules.unshift(m)
        log(s, `${rule.symbol} · 已建立跟踪委托`, m.id)
      }
      return
    }
    case 'update': {
      check(Number.isInteger(c.version), '缺少委托版本')
      const m = findRule(s, c.id, c.version)
      check(m.status !== 'archived', '归档委托不可修改')
      revise(s, m, validateRule(c.rule, now), string(c.reason, 600, true), now)
      return
    }
    case 'status': {
      check(Number.isInteger(c.version) && ['active', 'paused', 'archived'].includes(c.status), '无效的状态')
      const m = findRule(s, c.id, c.version)
      check(m.status !== 'archived', '已归档')
      if (c.status === 'active') {
        check(!currentVersion(m).until || currentVersion(m).until > now, '委托已到期，请先编辑截止日期')
        m.nextAt = now
      }
      if (c.status === 'archived') retire(s, m.id)
      m.status = c.status
      log(s, `${currentVersion(m).symbol} · ${c.status === 'active' ? '恢复跟踪' : c.status === 'paused' ? '已暂停' : '已归档'}`, m.id)
      return
    }
    case 'check':
    case 'checkAll': {
      const rules = c.type === 'check' ? [findRule(s, c.id)] : s.rules
      for (const m of rules) if (m.status === 'active') m.nextAt = now
      return
    }
    case 'manual': {
      const m = findRule(s, c.id)
      check(m.last && !m.gap && m.last.facts.length && m.status !== 'archived', '请先取得有效的指标快照')
      check(!s.reviews.some(x => x.ruleId === m.id && unresolved(x) && x.observation.id === m.last!.id), '当前快照已有待复核事项')
      openReview(s, m, m.last, 'manual')
      return
    }
    case 'read': {
      requireOpen(s, c.id, c.revision).seenAt ??= now
      for (const d of s.deliveries) {
        if (d.subjectId !== c.id || d.kind === 'research' || d.kind === 'weekly' || d.remote === 'sent') continue
        if (!d.notifiedAt) d.cancelled = true
        if (d.remote === 'waiting') d.remote = 'cancelled'
      }
      return
    }
    case 'resolveEvidence': {
      const review = requireOpen(s, c.id, c.revision)
      check(review.needsEvidenceAt && review.needsEvidenceAt === c.requestedAt, '补证据请求已经更新')
      review.needsEvidenceAt = undefined
      review.lastEvidenceCheckAt = now
      log(s, '已核对网页端请求的证据，保留本轮复核', review.ruleId, review.id)
      return
    }
    case 'defer': {
      const review = requireOpen(s, c.id, c.revision)
      defer(s, review, c.until)
      review.remoteFollowup = false
      return
    }
    case 'decide': {
      const r = requireOpen(s, c.id, c.revision)
      const rule = findRule(s, r.ruleId, r.version)
      check(['keep', 'dismiss', 'revise'].includes(c.kind), '复核决定无效')
      const note = string(c.note, 600, c.kind !== 'dismiss')
      r.state = 'decided'
      r.seenAt ??= now
      r.revision++
      r.decision = { kind: c.kind, note, at: now }
      cancelNotices(s, r.id)
      if (c.kind === 'revise') {
        check(c.rule, '请补全修订内容')
        revise(s, rule, validateRule(c.rule, now), note, now)
        r.decision.nextVersion = currentVersion(rule).number
      }
      log(s, `${currentVersion(rule).symbol} · ${c.kind === 'keep' ? '维持观点' : c.kind === 'revise' ? '修订观点' : '关闭本次提醒'}`, rule.id, r.id)
      return
    }
    case 'feedback': {
      const r = s.reviews.find(x => x.id === c.id)
      check(r, '该项不存在')
      r.useful = flag(c.useful)
      r.feedbackAt = now
      return
    }
    case 'research': {
      const r = s.reviews.find(x => x.id === c.id)
      check(r, '该项不存在')
      check(!c.team || s.preferences.modelTeam, '请先允许多角色模型复核')
      check(!c.deep || s.preferences.researchLimit > 0, '今天的研究预算为零，请先调整偏好')
      check(!c.team || c.deep, '本地核对不调用模型')
      scheduleResearch(s, r, flag(c.deep), flag(c.team))
      return
    }
    case 'resumeResearch': {
      const job = s.jobs.find(x => x.id === c.id)
      check(job && job.status === 'interrupted' && job.runId && !job.cancelled, '该研究无法续跑')
      check(s.reviews.some(x => x.id === job.reviewId && unresolved(x)), '该复核已结束')
      job.status = 'pending'
      job.reason = undefined
      return
    }
    case 'cancelResearch': {
      const job = s.jobs.find(x => x.id === c.id)
      check(job && ['pending','waiting','running','interrupted'].includes(job.status), '此研究已结束')
      job.cancelled = true
      job.status = 'failed'
      job.reason = '用户取消'
      job.completedAt = now
      return
    }
    case 'preferences': {
      const next = preferences(c.value)
      check(!next.sync || s.bridge.paired, '请先连接网页端')
      if (!next.sync) {
        if (s.preferences.sync && s.bridge.paired) s.bridge.pendingClear = true
        for (const d of s.deliveries) if (d.remote === 'waiting') d.remote = 'cancelled'
        for (const r of s.reviews) r.remoteFollowup = false
      }
      if (!next.modelTeam) for (const job of s.jobs) if (!job.completedAt) job.team = false
      if (s.preferences.weeklyDay !== next.weeklyDay || s.preferences.weeklyHour !== next.weeklyHour ||
          !s.preferences.weeklyEnabled) s.nextDigest = nextWeekly(next, now)
      s.preferences = next
      log(s, '已更新个人偏好与提醒策略')
      return
    }
    case 'remember': {
      check(['判断', '复盘', '偏好', '待核实'].includes(c.kind), '请选择记忆类别')
      s.memories.unshift({ id: randomUUID(), createdAt: now, kind: c.kind,
        symbol: c.symbol ? symbolOf(c.symbol) : undefined, body: string(c.body, 2000, true) })
      return
    }
    case 'forget': {
      const forgotten = s.memories.find(x => x.id === c.id)
      check(forgotten, '这条笔记已移除')
      for (const digest of s.digests) digest.lines = digest.lines.filter(line => line !== '下周核实 · ' + forgotten.body)
      s.memories = s.memories.filter(x => x.id !== c.id)
      return
    }
    default: throw new InvalidCommand('无法识别此操作')
  }
}

export function tickDeadlines(s: Ledger, now: number) {
  for (const m of s.rules) {
    const v = currentVersion(m)
    if (v.until && v.until <= now && (m.status === 'active' || m.status === 'paused')) {
      m.status = 'expired'
      log(s, `${v.symbol} · 已到跟踪截止日`, m.id)
    }
  }
  for (const r of s.reviews) {
    if (r.state !== 'later' || !r.dueAt || r.dueAt > now) continue
    r.state = 'open'
    r.revision++
    r.seenAt = r.dueAt = undefined
    queueReminder(s, r)
    log(s, '跟进时间已到', r.ruleId, r.id)
  }
}
function queueReminder(s: Ledger, r: PersonalReview) {
  queue(s, 'reminder', r.id, r.revision)
  if (r.remoteFollowup) s.deliveries[0]!.remote = 'off'
  r.remoteFollowup = false
}

export function staleCheck(m: Mandate, message: string, now: number) {
  m.lastCheck = now
  m.gap = message
  m.nextAt = now + Math.min(currentVersion(m).intervalMinutes, 120) * MINUTE
}
