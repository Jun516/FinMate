import { personalMetrics, type PersonalRule, type Metric } from '@finagent/core'

// This local interpreter only prepares editable drafts. It cannot schedule, call providers or persist.
const aliases: Record<string, string> = {
  英伟达: 'NVDA.US', 微软: 'MSFT.US', 苹果: 'AAPL.US', 特斯拉: 'TSLA.US',
  博通: 'AVGO.US', 亚马逊: 'AMZN.US', 谷歌: 'GOOGL.US', 腾讯: '0700.HK',
  贵州茅台: '600519.SH', 茅台: '600519.SH', 宁德时代: '300750.SZ', 中芯国际: '688981.SH',
}
export function blankRule(metric: Metric = 'margin', symbol = ''): PersonalRule {
  return { symbol, metric, keyword: '', hypothesis: '', threshold: personalMetrics[metric].limit,
    operator: metric === 'weight' || metric === 'news' || metric === 'capex' ? 'gte' : 'lte',
    intervalMinutes: ['margin','revenue','capex'].includes(metric) ? 1440 : 60,
    until: 0, firstHit: !['margin','revenue','capex','news'].includes(metric), autoResearch: false }
}
const patterns: [Metric, RegExp][] = [
  ['margin', /毛利率|gross margin/i], ['revenue', /营收|营业收入|revenue/i],
  ['capex', /资本开支|资本支出|capex/i], ['weight', /权重|持仓占比|仓位/],
  ['move', /涨跌|涨幅|跌幅|波动|日内|单日|(?:股价|价格)(?:上涨|下跌|涨了|跌了)[^，。]{0,8}\d+(?:\.\d+)?\s*[%％]/], ['price', /股价|最新价|价格|报价/],
  ['news', /新闻|报道|消息/],
]

export function symbolsIn(raw: string) {
  const text = raw.toUpperCase()
  const symbols: string[] = [...(text.match(/\b[A-Z0-9]{1,6}\.(US|HK|SG|SZ|SH|HAS)\b/g) ?? [])]
  for (const [name, value] of Object.entries(aliases)) {
    if (raw.includes(name) || new RegExp('\\b' + value.split('.')[0] + '\\b(?!\\.)').test(text)) symbols.push(value)
  }
  return [...new Set(symbols)]
}
const bareMove = /(?:上涨|下跌|涨了|跌了)[^，。]{0,8}\d+(?:\.\d+)?\s*[%％]/
function extract(raw: string) {
  const clauses = raw.split(/[，,。；;\n]/).filter(s => s.trim() && !/不需要|不必|不用|忽略|不要|不关注/.test(s))
  const metrics = patterns.filter(([, re]) => clauses.some(s => re.test(s)))
  if (!metrics.length && clauses.some(s => bareMove.test(s))) metrics.push(['move', bareMove])
  // “股价下跌 3%” is one change rule. Keep a separate explicitly requested price rule.
  if (metrics.some(([key]) => key === 'move') && !clauses.some(s =>
    /股价|最新价|价格|报价/.test(s) && !/涨跌|涨幅|跌幅|波动|日内|单日/.test(s) && !bareMove.test(s))) {
    const duplicate = metrics.findIndex(([key]) => key === 'price')
    if (duplicate !== -1) metrics.splice(duplicate, 1)
  }
  return { clauses, metrics }
}
export function draftWarnings(raw: string) {
  const warnings: string[] = []
  const { clauses, metrics } = extract(raw)
  const symbols = symbolsIn(clauses.join(' '))
  if (!symbols.length) warnings.push('没有识别到明确的代码。请核对当前选中的证券，或手动输入带市场后缀的代码。')
  if (!metrics.length) warnings.push('未识别出支持的指标，请手动选择指标与阈值。')
  if (symbols.length > 1 || metrics.length > 1) warnings.push('请逐条核对标的和条件。不同标的需要不同阈值时，可分句填写并手动调整。')
  if (metrics.some(([key]) => key === 'news') && !/[“「"']([^”」"']{1,80})[”」"']/.test(raw))
    warnings.push('没有识别到引号内的新闻关键词。留空会跟踪该标的所有新增标题。')
  if (/毛利率/.test(raw) && !/同比|百分点|较去年|比去年|上年同期/.test(raw))
    warnings.push('毛利率委托跟踪与上年同季的百分点变化。请勿把毛利率本身的百分比作为变化阈值。')
  if (/季度|个月/.test(raw)) warnings.push('期限按自然月折算。等待指定次数的财报披露时，请确认截止日已覆盖披露窗口。')
  if (/每周|周末|周日|静默|频率|汇总/.test(raw)) warnings.push('这句话不会自动修改全局偏好。每周复盘与静默时间请在偏好页设置。')
  return warnings
}

export function interpret(raw: string, active?: string | null): PersonalRule[] {
  const { clauses, metrics } = extract(raw)
  const symbols = symbolsIn(clauses.join(' '))
  if (!symbols.length) symbols.push(active ?? '')
  const expiry = /([一二两三四五六七八九十]|\d{1,3})个?(月|季度|周|天)/.exec(raw)
  let until = 0
  if (expiry) {
    const n = Number(expiry[1]) || ('一二三四五六七八九十'.indexOf(expiry[1]!.replace('两', '二')) + 1)
    const d = new Date()
    if (['月', '季度'].includes(expiry[2]!)) {
      const day = d.getDate()
      d.setDate(1)
      d.setMonth(d.getMonth() + n * (expiry[2] === '季度' ? 3 : 1))
      d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()))
    }
    else d.setDate(d.getDate() + n * (expiry[2] === '周' ? 7 : 1))
    until = d.setHours(23, 59, 59, 999)
  }
  const namedClauses = clauses.filter(s => symbolsIn(s).length && metrics.some(([,re]) => re.test(s)))
  const separate = namedClauses.length > 1 && symbols.every(key => namedClauses.some(s => symbolsIn(s).includes(key)))
  return symbols.flatMap(symbol => metrics.flatMap(([metric, re]) => {
    const item = blankRule(metric, symbol)
    const eligible = clauses.filter(s => re.test(s) && (!separate || !symbolsIn(s).length || symbolsIn(s).includes(symbol)))
    const clause = eligible.find(s => symbolsIn(s).includes(symbol)) ?? eligible[0]
    if (!clause) return []
    const start = clause.search(re)
    // A separate clause often holds the threshold: “跟踪毛利率，同比下降 2 个百分点”。
    const next = clauses[clauses.indexOf(clause) + 1] ?? ''
    const rest = (clause.slice(Math.max(0,start)) + (patterns.some(([,pattern]) => pattern.test(next)) ? '' : next))
      .replace(/\s*([一二两三四五六七八九十])(?=个?百分点|%|％)/g, (_,digit:string) =>
        String('一二三四五六七八九十'.indexOf(digit.replace('两','二'))+1))
      .replaceAll('>=','≥').replaceAll('<=','≤')
    const amount = /(?:不低于|低于|高于|小于|大于|超过|达到|下跌|跌幅|下降|减少|上涨|上升|增幅|增长|跌破|涨至|突破|[<>≤≥])(?:至少|超过|了|为|到|至|约)?\s*([+-]?\d+(?:\.\d+)?)/.exec(rest)
      ?? /([+-]?\d+(?:\.\d+)?)\s*(?:%|％|个?百分点|美元|元)/.exec(rest)
    if (metric !== 'news') {
      if (amount) item.threshold = Number(amount[1])
      if (/不低于|大于或等于|≥|至少|以上/.test(rest)) item.operator = 'gte'
      else if (/不高于|不超过|小于或等于|≤|至多|以下/.test(rest)) item.operator = 'lte'
      else if (/超过|大于|高于|突破|>/.test(rest)) item.operator = 'gt'
      else if (/低于|小于|跌破|</.test(rest)) item.operator = 'lt'
      else if (/上涨|上升|涨至|涨幅|涨了|增长达到|增长至/.test(rest)) item.operator = 'gte'
      if (/下降|跌幅|下跌|减少|跌了/.test(rest) && ['margin','move','capex','revenue'].includes(metric)) {
        item.operator = /超过|大于|>/.test(rest) && !rest.includes('不超过') ? 'lt' : 'lte'
        item.threshold = -Math.abs(item.threshold)
      }
      if (/绝对|涨跌|波动/.test(rest) && metric === 'move') {
        item.operator = 'abs'
        item.threshold = Math.abs(item.threshold)
      }
    } else item.keyword = /[“「"']([^”」"']{1,80})[”」"']/.exec(separate ? clause : raw)?.[1] ?? ''
    if (/每周/.test(raw) && !/每周.{0,3}(汇总|总结|给我|复盘)/.test(raw)) item.intervalMinutes = 10080
    if (/每天|每日/.test(raw)) item.intervalMinutes = 1440
    if (/每小时/.test(raw)) item.intervalMinutes = 60
    return [{ ...item, hypothesis: raw.trim(), until }]
  }))
}
