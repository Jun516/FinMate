import {
  conditionLabel, observedValue, personalMetrics, type PersonalReview, type ResearchNote,
  type ResearchReport, type RuleVersion, type Mandate, currentVersion,
} from '@finagent/core'
import { INJECTION_DEFENSE_RULES } from '@finagent/shared'
import { matches } from './facts.ts'

export const specialists: ResearchNote['role'][] = ['核对数据', '反向审查', '组合视角', '研究汇总']
type Prompt = (prompt: string, signal: AbortSignal) => Promise<string>
type Input = {
  rule: RuleVersion
  review: PersonalReview
  report?: ResearchReport
  role: ResearchNote['role']
  prior: ResearchNote[]
  related?: Mandate[]
}

export function localAnalysis(input: Input): ResearchNote {
  const { rule, review, report, role } = input
  const obs = review.observation
  const evidence = obs.facts
  const refs = evidence.slice(0, 6).map(x => x.id)
  const relatedFacts: typeof evidence = []
  const label = observedValue(rule, obs)
  const met = matches(rule, obs.value)
  const data = evidence.some(x => x.delayed) ? '包含延迟数据。' : ''
  const missed = report?.capabilityRuns.filter(x => x.status !== 'success').map(x => x.capabilityId)
  const gap = missed?.length ? `研究缺口包括 ${missed.slice(0, 5).join('、')}。` : ''
  const peers = input.related?.filter(m => m.id !== review.ruleId && m.status === 'active' &&
    currentVersion(m).symbol === rule.symbol) ?? []
  const context = peers.slice(0,4).map(m => {
    const v = currentVersion(m)
    if (!m.last || m.gap) return `${personalMetrics[v.metric].title}待补数据`
    const fact = m.last.facts.at(-1)
    if (fact && !refs.includes(fact.id)) {
      refs.push(fact.id)
      relatedFacts.push(fact)
    }
    return `${personalMetrics[v.metric].title} ${observedValue(v,m.last)}（${m.lastHit ? '达到' : '未达到'}条件，${new Date(m.last.checkedAt).toLocaleDateString('zh-CN')}）`
  })
  const portfolio = [
    rule.metric === 'weight' ? `只读账户的权重为 ${label}，请核对资金进出和计价货币。` :
      '当前证据不包含持仓金额。',
    ...(context.length ? [`同标的其他跟踪记录 · ${context.join('，')}。各项检查时点可能不同。`] : ['未找到其他跟踪中的同标的规则。']),
    ...(!peers.some(m => currentVersion(m).metric === 'weight') && rule.metric !== 'weight' ?
      ['无法凭这条记录推断你是否持有该标的或组合集中度。'] : []),
  ].join('')
  const caution = {
    news: '标题命中关键词并不证明事实发生。请查阅原文、公告及发布时间。',
    weight: '权重变化可能来自分母变化、资金进出或汇率变动，需对照账户快照。',
    margin: '需要确认一次性成本、产品结构和会计口径变化，单季毛利率无法证明长期趋势。',
    revenue: '需核对并表、汇率和上年基数。合并收入变化未必代表同口径销量变化。',
    capex: '应核对项目进度、上期低基数和现金流量表口径，区分已支付支出与未来计划。',
    price: '报价本身无法说明基本面是否改变。请核对公司行动以及报价时点。',
    move: '请复核前收基准及除权除息，单日波动不足以验证原判断。',
  }[rule.metric]
  const text = {
    核对数据: `${conditionLabel(rule)}，本次为 ${label}。${obs.detail}。${data}${gap}`,
    反向审查: caution,
    组合视角: portfolio,
    研究汇总: `${review.reason === 'revision' ? '同一财期的来源数据已修订。' : ''}${met ? '观察值达到约定条件。' : '当前观察值未达到约定条件。'}${gap}${caution} 请核实后记录是否维持判断。`,
  }[role]
  return { role, text, refs, relatedFacts: relatedFacts.length ? relatedFacts : undefined, mode: 'local' }
}

// Each role runs in a separate internal Pi session. No personal text, holdings or original
// news text crosses the model boundary. The synthesis guard disables tools for these prompts.
export async function specialist(input: Input, prompt: Prompt, signal: AbortSignal): Promise<ResearchNote> {
  const { role, rule, review, prior } = input
  const fallback = localAnalysis(input)
  if (rule.metric === 'weight' || rule.metric === 'news' || role === '组合视角') return fallback
  const packet = {
    symbol: rule.symbol, metric: personalMetrics[rule.metric].title,
    observed: observedValue(rule, review.observation), period: review.observation.period,
    facts: review.observation.facts.slice(0, 6).map(x => ({
      id: x.id, label: x.label, value: x.value, time: x.asOf, field: x.field, delayed: Boolean(x.delayed),
    })),
    missing: input.report?.capabilityRuns.filter(c => c.status !== 'success').map(c => c.capabilityId),
    colleagues: role === '研究汇总' ? prior.filter(x => x.mode === 'model').map(x => x.text) : [],
  }
  const question = {
    核对数据: '核对指标、时点、口径和可比性。只陈述输入能验证的事实。',
    反向审查: '提出一个可能推翻表面解读的解释，以及需要补查的证据。清楚标注假设。',
    研究汇总: '汇总已核实事实和反向意见，给出一个供用户复核的问题。不得表态替用户确认。',
  }[role]
  try {
    const response = await prompt([
      '[FOLIO_CHECKPOINT_SYNTHESIS_V1]',
      INJECTION_DEFENSE_RULES,
      `你的独立角色是${role}。${question}`,
      '只使用附带数据，不使用工具。不得输出买卖指令、价格目标或猜测持仓。只输出 JSON，',
      '{"text":"120 字内的中文研究笔记","refs":["引用的事实 id"]}。引用只能来自 facts。',
      JSON.stringify(packet),
    ].join('\n'), signal)
    const result = JSON.parse(response.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '')) as Partial<ResearchNote>
    if (typeof result.text !== 'string' || !result.text.trim() || result.text.length > 360 ||
        /买入|卖出|加仓|减仓|下单|目标价|https?:/i.test(result.text) ||
        !Array.isArray(result.refs) || result.refs.length === 0 || result.refs.length > 6 ||
        result.refs.some(id => !fallback.refs.includes(id))) throw new Error('Invalid evidence binding')
    return { role, text: result.text.trim(), refs: [...new Set(result.refs)], mode: 'model' }
  } catch {
    return { ...fallback, mode: 'unavailable' }
  }
}
