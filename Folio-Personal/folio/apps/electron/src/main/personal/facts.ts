import { createHash } from 'node:crypto'
import {
  currentVersion, personalMetrics,
  type FinancialProviderRouter, type FinancialReport, type FinancialReportValue,
  type Mandate, type NewsItem, type Observation, type PersonalRule, type PortfolioSnapshot,
  type ProviderProvenance, type Quote, type SourceFact,
} from '@finagent/core'

export const DAY = 86_400_000
export const MINUTE = 60_000
export const factId = (...parts: unknown[]) =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32)
export class DataGap extends Error {}
const numeric = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const readable = (v: number) => v.toLocaleString('zh-CN', { maximumFractionDigits: 6 })
const marketZones: Record<string, string> = {
  US: 'America/New_York', HK: 'Asia/Hong_Kong', SG: 'Asia/Singapore',
  SZ: 'Asia/Shanghai', SH: 'Asia/Shanghai', HAS: 'Asia/Shanghai',
}
function tradingDay(symbol: string, time: number) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: marketZones[symbol.split('.')[1]!] }).format(time)
}
function requireFresh(time: number, now: number, max: number) {
  if (!numeric(time) || time > now + 5 * MINUTE || now - time > max) {
    throw new DataGap('缺少有效时间或数据已过期，等待数据源更新')
  }
}

export function matches(rule: PersonalRule, value: number) {
  if (!numeric(value)) return false
  if (rule.operator === 'abs') return Math.abs(value) >= rule.threshold
  if (rule.operator === 'lt') return value < rule.threshold
  if (rule.operator === 'gt') return value > rule.threshold
  return rule.operator === 'gte' ? value >= rule.threshold : value <= rule.threshold
}

function source(prov: ProviderProvenance, field: string, label: string, value: string, asOf: number,
                raw: unknown, filedAt?: number, url?: string): SourceFact {
  return { id: factId(prov.providerId, field, asOf, raw, filedAt), field, label, value,
    providerId: prov.providerId, instrumentId: prov.instrumentId,
    asOf, filedAt, url, provider: prov.providerName || prov.providerId, delayed: prov.delayed,
    fetchedAt: prov.fetchedAt }
}

function observation(rule: PersonalRule, value: number, period: string, facts: SourceFact[],
                     detail: string, checkedAt: number): Observation {
  if (!numeric(value)) throw new DataGap('指标无法计算')
  return { id: factId(rule.symbol, rule.metric, period, facts.map(x => x.id)),
    period, value: Number(value.toFixed(8)), facts, detail, checkedAt }
}

function quoteFact(rule: PersonalRule, q: Quote, p: ProviderProvenance, now: number) {
  if (q.symbol !== rule.symbol || !numeric(q.lastPrice) || q.lastPrice <= 0)
    throw new DataGap('报价缺失或证券代码不匹配')
  const time = q.timestamp * 1000
  requireFresh(time, now, 4 * DAY)
  const facts = [source(p, 'lastPrice', '最新价', readable(q.lastPrice), time, q.lastPrice)]
  const day = tradingDay(rule.symbol, time)
  if (rule.metric === 'price') {
    return observation(rule, q.lastPrice, day, facts, '采用该市场报价时点的最新价', now)
  }
  if (!numeric(q.prevClose) || q.prevClose <= 0) throw new DataGap('缺少前收价，不能计算涨跌幅')
  facts.push(source(p, 'prevClose', '前收价', readable(q.prevClose), time, q.prevClose))
  return observation(rule, 100 * (q.lastPrice / q.prevClose - 1), day, facts,
    `前收 ${readable(q.prevClose)}，最新 ${readable(q.lastPrice)}`, now)
}

function weightFact(rule: PersonalRule, data: PortfolioSnapshot, p: ProviderProvenance, now: number) {
  const time = data.marketTime ?? data.fetchedAt
  requireFresh(time, now, data.marketTime ? DAY * 4 : 30 * MINUTE)
  if (!numeric(data.totalAssets) || data.totalAssets <= 0 || !data.baseCurrency)
    throw new DataGap('账户没有可核对的总资产和基准货币')
  const rows = data.holdings.filter(row => row.symbol === rule.symbol)
  if (!rows.length) throw new DataGap('只读账户中没有该持仓，未将缺失数据当作零')
  let total = 0
  for (const row of rows) {
    const value = row.marketValueBase ?? (row.currency === data.baseCurrency ? row.marketValue : undefined)
    if (!numeric(value)) throw new DataGap('部分持仓缺少本币市值，不能跨币种相加')
    total += value
  }
  const pct = total / data.totalAssets * 100
  // The local evidence ledger retains the ratio, never the account id, cost, or absolute balance.
  return observation(rule, pct, tradingDay(rule.symbol, time), [
    source(p, 'marketValueBase/totalAssets', '组合权重', `${readable(pct)}%`, time, pct)
  ], `同币种市值合计 ÷ 账户总资产（${data.baseCurrency}）`, now)
}

function quarter(row: FinancialReportValue) {
  const match = /^Q([1-4])\s+(\d{4})$/i.exec(row.period.trim())
  if (!match || Number(match[2]) !== row.year) throw new DataGap('季度标签或财年不明确')
  return Number(match[1])
}

function statementFact(rule: PersonalRule, report: FinancialReport, p: ProviderProvenance, now: number) {
  if (report.symbol !== rule.symbol || report.report !== 'qf')
    throw new DataGap('报告所属标的或频率不一致')
  const statement = rule.metric === 'capex' ? report.statements.CF : report.statements.IS
  const field = personalMetrics[rule.metric].field
  const candidates = (statement?.indicators ?? []).flatMap(indicator =>
    indicator.accounts.filter(acc => acc.field === field).map(acc => ({ acc, currency: indicator.currency })))
  if (candidates.length !== 1) throw new DataGap(`缺少唯一可用的季度字段 ${field}`)
  const { acc, currency } = candidates[0]!
  const sorted = [...acc.values].sort((a, b) => b.fpEnd - a.fpEnd || (b.filedAt ?? 0) - (a.filedAt ?? 0))
  const current = sorted[0]
  if (!current || !numeric(current.value)) throw new DataGap('本期财报未披露或指标为空')
  const moreRecent = statement!.indicators.some(group => group.accounts.some(item =>
    item.values.some(row => row.fpEnd > current.fpEnd + 3 * 86400 && numeric(row.value))))
  if (moreRecent) throw new DataGap('有更新财期，但本指标尚未披露，保留之前的基准')
  const q = quarter(current)
  requireFresh(current.fpEnd * 1000, now, 190 * DAY)
  const old = sorted.find(row => row.year === current.year - 1 && quarter(row) === q)
  if (!old || !numeric(old.value) || Math.abs((current.fpEnd - old.fpEnd) / 86400 - 365) > 22)
    throw new DataGap('无法取得上年同一财季的可比数据')
  for (const row of [current, old]) {
    if (!numeric(row.fpEnd) || (row.filedAt != null && (row.filedAt < row.fpEnd || row.filedAt * 1000 > now)))
      throw new DataGap('财报日期尚未到达或时间不一致')
    if (sorted.some(other => other !== row && other.period === row.period && other.value !== row.value &&
        (other.filedAt ?? 0) >= (row.filedAt ?? 0))) throw new DataGap('同一财期存在冲突的数值，请先核对更正公告')
  }
  const margin = rule.metric === 'margin'
  if (margin && (acc.percent !== true || current.value > 100 || old.value > 100))
    throw new DataGap('毛利率单位不明确，无法按百分点比较')
  const before = rule.metric === 'capex' ? Math.abs(old.value) : old.value
  const after = rule.metric === 'capex' ? Math.abs(current.value) : current.value
  if (!margin && before <= 0) throw new DataGap('同期基数非正，不能计算可比增速')
  const unit = margin ? '%' : currency ? ` ${currency}` : '（同报表单位）'
  const facts = [old, current].map(row => ({
    ...source(p, field, row.period, `${readable(row.value!)}${unit}`, row.fpEnd * 1000,
      [row.value, unit, row.period], row.filedAt ? row.filedAt * 1000 : undefined),
    numericValue: row.value, unit, instrumentId: report.instrumentId ?? p.instrumentId,
  }))
  const value = margin ? after - before : 100 * (after / before - 1)
  const result = observation(rule, value, current.period, facts,
    `${old.period} ${facts[0]!.value} → ${current.period} ${facts[1]!.value}${rule.metric === 'capex' ? '，按支出绝对值比较' : ''}`, now)
  // A newly populated filing timestamp alone is not an economic restatement.
  result.id = factId(rule.symbol,rule.metric,p.providerId,unit,old.period,old.value,current.period,current.value)
  return result
}

export function continuityIssue(m:Mandate, next:Observation) {
  const prior = m.last
  if (!prior) return
  const metric = currentVersion(m).metric
  if (metric === 'news') return
  const previous = prior.facts.at(-1), newest = next.facts.at(-1)
  if (!previous || !newest) return '缺少可比的原始证据'
  if (previous.instrumentId && newest.instrumentId && previous.instrumentId !== newest.instrumentId)
    return '证券身份与上次检查不一致，请核对标的'
  if (newest.asOf + (['margin','revenue','capex'].includes(metric) ? 3 * DAY : 0) < previous.asOf)
    return '数据时点早于已有快照，保留较新的基准'
  if (['margin','revenue','capex'].includes(metric)) {
    if ((previous.providerId && previous.providerId !== newest.providerId) ||
        (previous.unit && previous.unit !== newest.unit)) return '财务来源或单位发生变化。请恢复原来源，或编辑确认新版本以重建基准'
    if (prior.period === next.period && next.facts.some((fact,i) => {
      const old = prior.facts[i]
      return !old || old.label !== fact.label || Math.abs(old.asOf - fact.asOf) > 3 * DAY ||
        (old.filedAt && fact.filedAt && old.filedAt > fact.filedAt)
    })) return '相同季度的日期或披露顺序出现冲突，请核对更正记录'
    if (next.period !== prior.period && newest.asOf <= previous.asOf) return '财务报告期不连续，请核实财季标签'
  }
}

function publicUrl(raw: string): string | undefined {
  try {
    const url = new URL(raw)
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href
  } catch { /* Absent link. */ }
  return undefined
}

// A per-pass cache keeps several independent, versioned mandates from fetching identical inputs.
export class FactReader {
  private pending = new Map<string, Promise<{ data: unknown; provenance: ProviderProvenance }>>()
  constructor(private readonly router: FinancialProviderRouter, private readonly stop: AbortSignal) {}

  private async get<T>(capability: string, input: object) {
    const key = JSON.stringify([capability, input])
    let promise = this.pending.get(key)
    if (!promise) {
      promise = (async () => {
        const signal = AbortSignal.any([this.stop, AbortSignal.timeout(40_000)])
        const result = await this.router.execute<unknown>(capability, input, signal)
        if (!result.ok) throw new DataGap(`${capability} 不可用 · ${result.error.code}，请核对数据连接及权限`)
        const p = result.provenance
        if (p.stale || !p.providerId || /demo|fixture|sample|mock/i.test(p.providerId))
          throw new DataGap('示例或已过期的数据不会用于个人复核')
        requireFresh(p.fetchedAt, Date.now(), DAY)
        return { data: result.data, provenance: p }
      })()
      this.pending.set(key, promise)
    }
    const result = await promise
    return { data: result.data as T, p: result.provenance }
  }

  async read(mandate: Mandate): Promise<Observation> {
    const rule = currentVersion(mandate)
    const { symbol, metric } = rule
    if (metric === 'price' || metric === 'move') {
      const { data, p } = await this.get<Quote>('market.quote', { symbol })
      return quoteFact(rule, data, p, Date.now())
    }
    if (metric === 'weight') {
      const { data, p } = await this.get<PortfolioSnapshot>('portfolio.summary', {})
      return weightFact(rule, data, p, Date.now())
    }
    if (metric === 'news') {
      const { data, p } = await this.get<NewsItem[]>('research.news', { symbol, count: 50 })
      const now = Date.now()
      if (!Array.isArray(data)) throw new DataGap('新闻来源未返回有效列表')
      const from = Math.max(now - 7 * DAY, (mandate.lastNewsAt ?? now - DAY) - 60 * MINUTE)
      const seen = new Set(mandate.lastNewsIds)
      const facts: SourceFact[] = []
      for (const item of [...data].sort((a, b) => b.timestamp - a.timestamp)) {
        const at = item.timestamp * 1000
        if (!numeric(at) || at < from || at > now || !item.title ||
            (item.symbols?.length && !item.symbols.includes(symbol)) ||
            !item.title.toLowerCase().includes(rule.keyword.toLowerCase())) continue
        const ref = source(p, 'research.news', '关联新闻', item.title.slice(0, 180), at,
          item.id || item.url || item.title, undefined, publicUrl(item.url))
        if (!seen.has(ref.id)) { facts.push(ref); seen.add(ref.id) }
      }
      return observation(rule, facts.length, tradingDay(symbol, now), facts,
        facts.length ? `${facts.length} 条新标题匹配，仅供进一步核对` : '当前返回范围内暂无匹配的新标题', now)
    }
    const { data, p } = await this.get<FinancialReport>('company.financials',
      { symbol, kind: metric === 'capex' ? 'CF' : 'IS', report: 'qf' })
    return statementFact(rule, data, p, Date.now())
  }
}
