import { join } from 'node:path'
import { Notification } from 'electron'
import {
  currentVersion, type FinancialProviderRouter, type PersonalCommand, type PersonalSnapshot,
  type ResearchReport, type SupportedLocale, type ResearchJob,
} from '@finagent/core'
import { JsonFileStore, type ResearchService, type OutcomeRepository } from '@finagent/shared'
import { applyActions, Companion } from './bridge.ts'
import { mutate, staleCheck, tickDeadlines } from './commands.ts'
import { continuityIssue, DataGap, FactReader, MINUTE } from './facts.ts'
import {
  initialState, check, InvalidCommand, type Ledger, canInterrupt, queue, dayKey,
  nextWeekly, recordObservation, buildDigest, log, unresolved,
} from './policy.ts'
import { localAnalysis, specialist, specialists } from './research.ts'

interface Dependencies {
  directory: string
  router: FinancialProviderRouter
  demo: boolean
  modelAvailable: boolean
  research: ResearchService
  outcomes: OutcomeRepository
  evaluateDue: () => Promise<unknown>
  locale: () => Promise<SupportedLocale>
  prompt: (content: string, signal: AbortSignal) => Promise<string>
  reveal: (tab:'inbox'|'diary', id:string) => void
}

const active = (m: ResearchJob) => !m.cancelled && ['pending', 'running', 'waiting'].includes(m.status)
const filename = 'personal-ledger.v1.json'

/** The Electron main process is the sole owner. Network calls never run under the write lock. */
export class PersonalService {
  private readonly store: JsonFileStore
  private readonly companion: Companion
  private readonly ready: Promise<void>
  private ledger!: Ledger
  private writes: Promise<unknown> = Promise.resolve()
  private stop = new AbortController()
  private timer?: ReturnType<typeof setInterval>
  private notifications = new Map<string, Notification>()
  private busy = new Set<string>()
  private teamAbort = new Map<string, AbortController>()
  private retryBridgeAt = 0
  private failure?: string

  constructor(private deps: Dependencies) {
    this.store = new JsonFileStore(deps.directory)
    this.companion = new Companion(join(deps.directory, 'personal-link.json'))
    this.ready = this.load()
    void this.ready.catch(() => { this.failure = '无法读取个人记录，请保留原文件并检查存储目录' })
  }

  private async load() {
    const s = await this.store.read<Ledger>(filename, initialState())
    check(s.schema === 1 && Array.isArray(s.rules) && Array.isArray(s.reviews) && Array.isArray(s.jobs),
      '无法识别个人记录的版本')
    // Never blindly repeat a paid model role if the app exited between dispatch and commit.
    for (const job of s.jobs.filter(active)) {
      if (job.startedRole && !job.notes.some(n => n.role === job.startedRole)) {
        const r = s.reviews.find(x => x.id === job.reviewId)
        const v = s.rules.find(x => x.id === r?.ruleId)?.versions[(r?.version ?? 0) - 1]
        if (v && r) job.notes.push({ ...localAnalysis({ review: r, rule: v, role: job.startedRole, prior: job.notes }), mode: 'unavailable' })
      }
      job.startedRole = undefined
      job.status = job.runId ? 'waiting' : 'pending'
    }
    s.preferences.shareAnalysis ??= false
    this.ledger = s
  }
  async start() {
    await this.ready
    if (this.timer || this.stop.signal.aborted) return
    this.timer = setInterval(() => this.pump(), 12_000)
    this.pump()
  }
  get background() { return !!this.ledger?.preferences.background }

  async dispose() {
    clearInterval(this.timer)
    this.stop.abort()
    for (const controller of this.teamAbort.values()) controller.abort()
    for (const n of this.notifications.values()) n.close()
    this.notifications.clear()
    await this.writes.catch(() => undefined)
  }

  private write<T>(fn: (s: Ledger) => T): Promise<T> {
    const update = this.writes.then(async () => {
      const draft = structuredClone(this.ledger)
      const result = fn(draft)
      const toStop: ResearchJob[] = []
      for (const job of draft.jobs) {
        if (job.completedAt || job.cancelled) continue
        const target = draft.reviews.find(r => r.id === job.reviewId)
        if (target && unresolved(target)) continue
        job.cancelled = true
        job.status = 'failed'
        job.reason = '复核项已关闭或被新版替代，已停止后续研究'
        job.completedAt = Date.now()
        toStop.push(job)
      }
      await this.store.write(filename, draft)
      this.ledger = draft
      for (const job of toStop) {
        this.teamAbort.get(job.id)?.abort()
        if (job.runId) void this.deps.research.cancel(job.runId).catch(() => undefined)
      }
      for (const [id,n] of this.notifications) {
        if (draft.deliveries.some(d => d.id === id && d.cancelled)) {
          this.notifications.delete(id)
          n.close()
        }
      }
      return result
    })
    this.writes = update.catch(() => undefined)
    return update
  }
  private snapshot(): PersonalSnapshot {
    const { schema: _schema, receipts: _acks, lastCommandIds: _ids, lastAutomaticDigest: _digest, ...view } = this.ledger
    return { ...view, running: this.busy.has('scan'), now: Date.now(), demo: this.deps.demo,
      modelAvailable: this.deps.modelAvailable, serviceIssue: this.failure }
  }

  async command(raw: unknown): Promise<PersonalSnapshot> {
    await this.ready
    check(raw && typeof raw === 'object' && 'type' in raw && typeof raw.type === 'string', '请求格式错误')
    const c = raw as PersonalCommand
    if (c.type === 'snapshot') return this.snapshot()
    if (c.type === 'pair' || c.type === 'unpair' || c.type === 'sync') {
      check(!this.busy.has('link'), '正在与网页端通信，请稍后重试')
      this.busy.add('link')
      try {
        if (c.type === 'pair') {
          check(!this.ledger.bridge.paired, '请先断开当前连接')
          check(!this.deps.demo, '演示模式不接入个人收件箱')
          const paired = await this.companion.pair(c.port, c.code)
          await this.write(s => {
            s.bridge = paired
            s.preferences.sync = true
            s.preferences.shareDetails = s.preferences.shareAnalysis = false
            s.receipts = []
            log(s, '已连接网页端私有收件箱')
          })
          this.retryBridgeAt = 0
        } else if (c.type === 'unpair') {
          const revoked = await this.companion.disconnect(this.ledger.bridge.port)
          await this.write(s => {
            s.preferences.sync = s.preferences.shareDetails = s.preferences.shareAnalysis = false
            for (const d of s.deliveries) if (d.remote === 'waiting') d.remote = 'cancelled'
            for (const r of s.reviews) r.remoteFollowup = false
            s.bridge = { paired: false, port: s.bridge.port,
              issue: revoked ? undefined : '已移除本机凭据，网页端离线，请在其投研页撤销原连接' }
            s.receipts = []
            log(s, '已断开网页端')
          })
        } else {
          check(this.ledger.preferences.sync && this.ledger.bridge.paired, '请先开启同步')
          await this.sync()
        }
      } catch (e) {
        throw e instanceof InvalidCommand ? e : new InvalidCommand('无法连接本机网页端，请检查端口和配对状态')
      } finally { this.busy.delete('link') }
    } else if (c.type === 'digest') {
      check(!this.busy.has('digest'), '复盘正在生成')
      this.busy.add('digest')
      try { await this.digest(false) } finally { this.busy.delete('digest') }
    } else {
      await this.write(s => mutate(s, c, Date.now()))
      if (c.type === 'cancelResearch') {
        this.teamAbort.get(c.id)?.abort()
        const id = this.ledger.jobs.find(x => x.id === c.id)?.runId
        if (id) await this.deps.research.cancel(id).catch(() => undefined)
      }
      if (c.type === 'preferences') {
        if (!this.ledger.preferences.modelTeam) {
          for (const controller of this.teamAbort.values()) controller.abort()
        }
        this.retryBridgeAt = 0
      }
    }
    this.pump()
    return this.snapshot()
  }

  private task(key: string, run: () => Promise<void>) {
    if (this.busy.has(key) || this.stop.signal.aborted) return
    this.busy.add(key)
    void run().catch(() => {
      this.failure = '部分后台操作未完成，请检查本地存储或连接。系统保留上次有效记录。'
    }).finally(() => this.busy.delete(key))
  }
  private pump() {
    if (this.stop.signal.aborted || !this.ledger) return
    const s = this.ledger
    const now = Date.now()
    if (s.rules.some(m => (m.status === 'active' || m.status === 'paused') && currentVersion(m).until && currentVersion(m).until <= now) ||
        s.reviews.some(r => r.state === 'later' && r.dueAt && r.dueAt <= now)) {
      this.task('deadlines', () => this.write(draft => tickDeadlines(draft, now)))
    }
    if (s.rules.some(m => m.status === 'active' && m.nextAt <= now)) this.task('scan', () => this.scan())
    if (s.jobs.some(active) && !this.deps.demo) this.task('research', () => this.research())
    if (s.preferences.weeklyEnabled && s.nextDigest <= now && (s.rules.length || s.memories.length)) {
      this.task('digest', () => this.digest(true))
    }
    if (s.deliveries.some(d => !d.cancelled && !d.notifiedAt) && canInterrupt(s, now)) {
      this.task('deliver', () => this.deliver())
    }
    if (s.bridge.paired && (s.preferences.sync || s.bridge.pendingClear) && !this.deps.demo && this.retryBridgeAt <= now) {
      this.task('link', () => this.sync())
    }
  }

  private async scan() {
    const reader = new FactReader(this.deps.router, this.stop.signal)
    const due = this.ledger.rules.filter(m => m.status === 'active' && m.nextAt <= Date.now())
    const worker = async () => {
      for (let item = due.shift(); item && !this.stop.signal.aborted; item = due.shift()) {
        const version = currentVersion(item)
        if (version.until && version.until <= Date.now()) continue
        let result: Awaited<ReturnType<FactReader['read']>> | undefined
        let message: string | undefined
        try {
          if (this.deps.demo) throw new DataGap('当前处于演示模式，暂停真实监测和外发')
          result = await reader.read(item)
          const issue = continuityIssue(item, result)
          if (issue) { message = issue; result = undefined }
        } catch (e) {
          message = e instanceof DataGap ? e.message : '未取得可核对的数据，请检查提供方或稍后重试'
        }
        if (this.stop.signal.aborted) return
        await this.write(s => {
          const m = s.rules.find(x => x.id === item!.id)
          if (!m || m.status !== 'active' || currentVersion(m).number !== version.number ||
              (version.until && version.until <= Date.now())) return
          if (!result) {
            if (m.gap !== message) log(s, `${version.symbol} · ${message}`, m.id)
            staleCheck(m, message!, Date.now())
          } else {
            recordObservation(s, m, result)
          }
        })
      }
    }
    await Promise.all([worker(), worker(), worker()])
    this.task('deliver', () => this.deliver())
    this.task('research', () => this.research())
  }

  private async digest(automatic: boolean) {
    let refreshFailed = false
    if (!this.deps.demo) await this.deps.evaluateDue().catch(() => { refreshFailed = true })
    const data = await Promise.all([this.deps.outcomes.listOpinions(), this.deps.outcomes.listOutcomes()]).catch(() => null)
    await this.write(s => {
      const now = Date.now()
      if (automatic && (!s.preferences.weeklyEnabled || s.nextDigest > now)) return
      const digest = buildDigest(s, now, data?.[0] ?? [], data?.[1] ?? [], !data || refreshFailed)
      if (automatic) {
        s.nextDigest = nextWeekly(s.preferences, now)
        s.lastAutomaticDigest = now
        queue(s, 'weekly', digest.id)
      }
    })
  }

  private async deliver() {
    const delivery = await this.write(s => {
      const d = [...s.deliveries].reverse().find(x => !x.cancelled && !x.notifiedAt)
      if (!d || !canInterrupt(s, Date.now())) return
      d.notifiedAt = Date.now()
      d.desktop = s.preferences.desktop ? 'unavailable' : 'off'
      return d
    })
    if (!delivery) return
    if (delivery.desktop !== 'off' && Notification.isSupported()) {
      try {
        if (this.stop.signal.aborted || this.ledger.deliveries.find(x => x.id === delivery.id)?.cancelled) return
        const notification = new Notification({ title: 'FinMate',
          body: { review: '有新的投资假设需要复核', reminder: '你安排的复核时间已到',
            research: '研究结果已可查看', weekly: '本周复盘已生成' }[delivery.kind] })
        notification.on('click', () => this.deps.reveal(delivery.kind === 'weekly' ? 'diary' : 'inbox', delivery.subjectId))
        notification.once('close', () => this.notifications.delete(delivery.id))
        this.notifications.set(delivery.id,notification)
        notification.show()
        await this.write(s => {
          const row = s.deliveries.find(d => d.id === delivery.id)
          if (row) row.desktop = 'sent'
        })
      } catch { /* The review remains available locally. */ }
    }
    this.retryBridgeAt = 0
  }

  private async sync() {
    if (this.deps.demo || !this.ledger.bridge.paired) return
    this.retryBridgeAt = Date.now() + 24_000
    try {
      if (this.ledger.bridge.pendingClear) {
        await this.companion.pause(this.ledger.bridge.port)
        await this.write(s => {
          s.bridge.pendingClear = false
          s.bridge.issue = undefined
          s.bridge.lastSync = undefined
          s.receipts = []
        })
      }
      if (!this.ledger.preferences.sync) return
      const batch = await this.companion.exchange(this.ledger, this.ledger.receipts)
      await this.write(s => {
        if (!s.preferences.sync) return
        for (const d of s.deliveries) if (batch.accepted.includes(d.id) && d.remote === 'waiting') {
          d.remote = 'sent'
          d.attempts++
        }
        s.receipts = applyActions(s, batch.actions, Date.now())
        s.bridge.issue = undefined
        s.bridge.lastSync = Date.now()
      })
      if (batch.actions.length || this.ledger.bridge.pendingClear) this.retryBridgeAt = 0
    } catch (e) {
      this.retryBridgeAt = Date.now() + 60_000
      await this.write(s => {
        s.bridge.issue = e instanceof InvalidCommand ? e.message : '网页端暂时离线，已保留待同步记录'
        for (const d of s.deliveries) if (d.remote === 'waiting' && d.notifiedAt) d.attempts++
      })
    }
  }

  private async research() {
    if (this.deps.demo || this.stop.signal.aborted) return
    const s = this.ledger
    const now = Date.now()
    const used = s.jobs.filter(x => x.deep && x.reservedAt && dayKey(x.reservedAt) === dayKey(now)).length
    // A pending provider run can take minutes. Let local evidence checks pass it in the queue.
    const pending = [...s.jobs].reverse().filter(active)
    const job = pending.find(j => !j.deep) ??
      pending.find(j => j.reservedAt || used < s.preferences.researchLimit)
    if (!job) return
    const review = s.reviews.find(x => x.id === job.reviewId)
    const rule = s.rules.find(x => x.id === review?.ruleId)?.versions[(review?.version ?? 0) - 1]
    if (!review || !rule || !unresolved(review)) {
      await this.finish(job.id, 'failed', '复核项已关闭或有更新版本')
      return
    }
    const update = async (fn: (j: ResearchJob) => void) => this.write(state => {
      const live = state.jobs.find(j => j.id === job.id)
      if (!live || !active(live)) return false
      fn(live)
      return true
    })
    let report: ResearchReport | undefined
    try {
      if (!job.reservedAt && !(await update(j => { j.reservedAt = now; j.status = 'running' }))) return
      if (job.deep) {
        if (!this.ledger.jobs.some(j => j.id === job.id && active(j)) || this.stop.signal.aborted) return
        const run = !job.runId
          ? await this.deps.research.startForReview(job.id, job.symbol, job.strategy, await this.deps.locale())
          : job.status === 'pending'
            ? await this.deps.research.resume(job.runId)
            : await this.deps.research.getRun(job.runId)
        if (!run) { await this.finish(job.id, 'failed', '找不到关联研究运行'); return }
        if (!job.runId || job.status === 'pending') {
          const saved = await update(j => { j.runId = run.id; j.status = 'waiting' })
          if (!saved) { await this.deps.research.cancel(run.id).catch(() => undefined); return }
        }
        if (run.status === 'interrupted') {
          await update(j => { j.status = 'interrupted'; j.reason = '研究中断，可从已保存的检查点续跑' })
          return
        }
        if (run.status === 'failed' || run.status === 'cancelled') {
          await this.finish(job.id, 'failed', '研究未完成，请在研究页查看原因')
          return
        }
        if (!['completed', 'partial'].includes(run.status)) return
        if (run.reportId) report = await this.deps.research.getReport(run.reportId)
        if (!report || report.symbol !== job.symbol || report.strategyId !== job.strategy) {
          await this.finish(job.id, 'failed', '报告尚不可读或研究策略不匹配')
          return
        }
        const verified = report
        if (!(await update(j => {
          j.reportId = verified.id
          j.reportOutline = {
            generatedAt: verified.generatedAt,
            sections: verified.sections.slice(0, 16).map(x => ({ key: x.key.slice(0, 60), verdict: x.verdict, references: x.evidence.length })),
            sources: verified.capabilityRuns.slice(0, 32).map(x => ({ capability: x.capabilityId.slice(0, 80), status: x.status, asOf: x.marketTime ?? x.fetchedAt })),
          }
          j.status = 'running'
        }))) return
      }
      const controller = new AbortController()
      this.teamAbort.set(job.id, controller)
      for (const role of specialists) {
        const live = this.ledger.jobs.find(x => x.id === job.id)!
        if (this.stop.signal.aborted || !active(live)) return
        if (live.notes.some(n => n.role === role)) continue
        const input = { rule, review, role, prior: live.notes, report,
          related: role === '组合视角' ? this.ledger.rules : undefined }
        const useModel = live.team && this.ledger.preferences.modelTeam && this.deps.modelAvailable &&
          rule.metric !== 'news' && rule.metric !== 'weight' && role !== '组合视角'
        if (useModel && !(await update(j => { j.modelCalls++; j.startedRole = role }))) return
        const note = useModel ? await specialist(input, this.deps.prompt, controller.signal) : localAnalysis(input)
        if (!(await update(j => { j.notes.push(note); j.startedRole = undefined }))) return
      }
      const partial = report?.runStatus === 'partial' || this.ledger.jobs.find(x => x.id === job.id)?.notes.some(n => n.mode === 'unavailable')
      await this.finish(job.id, partial ? 'partial' : 'complete', partial ? '部分证据缺失或本地分析已接替模型' : undefined)
    } catch (e) {
      if (this.stop.signal.aborted) return
      if ((e as { code?: string })?.code === 'RESEARCH_RUN_ACTIVE') {
        await update(j => { j.reason = '同一标的已有研究，等待空闲' })
        return
      }
      await this.finish(job.id, 'failed', '研究任务无法继续，请检查提供方配置与研究页的运行记录')
    } finally { this.teamAbort.delete(job.id) }
  }

  private async finish(id: string, status: 'partial' | 'complete' | 'failed', reason?: string) {
    await this.write(s => {
      const job = s.jobs.find(j => j.id === id)
      if (!job || !active(job)) return
      job.completedAt = Date.now()
      job.status = status
      job.reason = reason
      const r = s.reviews.find(item => item.id === job.reviewId)
      if (r?.state === 'open' && status !== 'failed') queue(s, 'research', r.id, job.createdAt)
      log(s, `${job.symbol} · ${reason ?? '研究记录已保存'}`, r?.ruleId, job.reviewId)
    })
  }
}
