import React, { useState } from 'react'
import { useAtomValue } from 'jotai'
import { Plus, Trash2, Wand2 } from 'lucide-react'
import { currentVersion, personalMetrics, conditionLabel, type PersonalRule, type Metric } from '@finagent/core'
import { activeSymbolAtom } from '../../atoms'
import { Field, inputDate, Sheet, Toggle, type Editor, useDesk } from './common'
import { blankRule, draftWarnings, interpret, symbolsIn } from './intent'

export function RuleFields({ rule, change, locked }: {
  rule: PersonalRule; change: (r: PersonalRule) => void; locked?: boolean
}) {
  const update = (value: Partial<PersonalRule>) => change({ ...rule, ...value })
  const unit = personalMetrics[rule.metric].unit
  return <div className="fp-form">
    <Field label="证券代码"><input required disabled={locked} value={rule.symbol} placeholder="如 600519.SH"
      onChange={e => update({ symbol: e.target.value.toUpperCase().trim() })}/></Field>
    <Field label="关注指标"><select value={rule.metric} onChange={e => {
      const metric = e.target.value as Metric
      const defaults = blankRule(metric)
      update({ metric, operator: defaults.operator, threshold: defaults.threshold, keyword: '',
        firstHit: defaults.firstHit, intervalMinutes: defaults.intervalMinutes })
    }}>{Object.entries(personalMetrics).map(([k,v]) => <option key={k} value={k}>{v.title}</option>)}</select></Field>
    <Field label="我的判断或需要验证的问题" wide>
      <textarea required maxLength={1200} value={rule.hypothesis} rows={3}
        placeholder="例如，规模扩大之后，毛利率应保持稳定。若同比下降两个百分点，我要核对产品结构。"
        onChange={e => update({ hypothesis: e.target.value })}/>
    </Field>
    {rule.metric === 'news' ?
      <Field label="标题关键词（可留空，最多检查最近 50 条）" wide><input value={rule.keyword}
        maxLength={80} onChange={e => update({ keyword: e.target.value })}/></Field> : <>
      <Field label="复核条件"><select value={rule.operator} onChange={e =>
        update({ operator: e.target.value as PersonalRule['operator'] })}>
        <option value="lte">小于或等于 ≤</option><option value="gte">大于或等于 ≥</option>
        <option value="lt">严格小于 &lt;</option><option value="gt">严格大于 &gt;</option>
        {!['weight','price'].includes(rule.metric) && <option value="abs">绝对值大于或等于</option>}
      </select></Field>
      <Field label={`阈值（${unit || '报价货币'}）`}><input required type="number" step="any"
        value={Number.isFinite(rule.threshold) ? rule.threshold : ''}
        onChange={e => update({ threshold: e.target.valueAsNumber })}/></Field>
    </>}
    <Field label="检查频率"><select value={rule.intervalMinutes} onChange={e => update({ intervalMinutes: +e.target.value })}>
      {[15, 60, 240, 720, 1440, 10080].map((v,i) => <option key={v} value={v}>{['每 15 分钟','每小时','每 4 小时','每 12 小时','每天','每周'][i]}</option>)}
    </select></Field>
    <Field label="跟踪至（留空持续跟踪）"><input type="date" min={inputDate(Date.now())} value={inputDate(rule.until)}
      onChange={e => update({ until: e.target.value ? new Date(e.target.value+'T23:59:59.999').getTime() : 0 })}/></Field>
    <div className="fp-wide fp-stack-sm">
      {rule.originThesisId && <small>已从投资逻辑导入{rule.originUpdatedAt ? ' · ' + new Date(rule.originUpdatedAt).toLocaleString('zh-CN') : ''}。草稿最多带入 1,200 字，后续编辑独立保存。</small>}
      <Toggle value={rule.firstHit} label="首次取得数据时，满足条件就提醒" set={firstHit => update({ firstHit })}/>
      <Toggle value={rule.autoResearch} label="命中后自动发起深度研究（可能调用付费数据和模型）" set={autoResearch => update({ autoResearch })}/>
      <div className="fp-callout">{conditionLabel(rule)}。{!rule.firstHit && '第一次检查仅建立基准。'}
        {rule.metric === 'margin' && ' 同比下降 2 个百分点请填 −2。'}
        {rule.metric === 'weight' && ' 使用已连接只读账户。手工组合和示例数据不参与计算。'}
        {['margin','capex','revenue'].includes(rule.metric) && ' 仅比较同一财季，原始数据修订时会单独提醒。'}
      </div>
    </div>
  </div>
}

export function RuleEditor({ data, close }: { data: Editor; close: () => void }) {
  const { send, pending, go, error, state } = useDesk()
  const symbol = useAtomValue(activeSymbolAtom)
  const [text, setText] = useState(data.text || '')
  const [parsed, setParsed] = useState(text.trim())
  const changed = !data.rule && !data.initial && !!text.trim() && text.trim() !== parsed
  const [rules, setRules] = useState<PersonalRule[]>(() => data.rule ? [currentVersion(data.rule)] :
    data.initial ?? (data.text ? interpret(data.text, symbol) : [blankRule('margin', symbol ?? '')]))
  const [reason, setReason] = useState(data.review ? data.text ?? '' : '')
  const [issue, setIssue] = useState('')
  const submit = async () => {
    if (changed) return setIssue('描述已经变化，请重新生成草稿，或清空描述后继续编辑现有条件。')
    if (!rules.length || rules.length > 30) return setIssue('一次最多确认 30 条，请精简委托。')
    const result = data.review ? await send({ type: 'decide', id: data.review.id, revision: data.review.revision,
      kind: 'revise', note: reason, rule: rules[0] }, '已保留旧版并保存新判断') :
      data.rule ? await send({ type: 'update', id: data.rule.id, version: currentVersion(data.rule).number,
        rule: rules[0]!, reason }, '跟踪条件已更新') :
        await send({ type: 'create', rules }, '已建立跟踪委托')
    if (result) { close(); go('rules', data.rule?.id) }
    else setIssue('未保存，请核对证券代码、截止日期、阈值与重复委托。')
  }
  return <Sheet title={data.rule ? '修订跟踪委托' : '新建跟踪委托'} close={close}>
    <form onSubmit={e => { e.preventDefault(); void submit() }}>
      <div className="fp-dialog-body fp-stack">
        {!data.rule && !data.initial && <div className="fp-stack-sm">
          <Field label="用一句话描述要跟踪的事情">
            <textarea rows={2} maxLength={1200} value={text} onChange={e => setText(e.target.value)}
              placeholder="未来两个季度，跟踪 NVDA.US 和 MSFT.US 的毛利率，同比下降至少 2 个百分点时提醒我。"/>
          </Field>
          <div className="fp-row"><small>本地按关键词拟稿。请核对标的、阈值和期限。</small>
            <button type="button" disabled={!text.trim()} onClick={() => {
              setRules(interpret(text, symbol)); setParsed(text.trim()); setIssue('')
            }}>
              <Wand2 size={15}/>生成草稿</button></div>
          {changed && <small role="status">文字已更改。请重新生成草稿以替换下方条件，或清空描述以保留现有条件。</small>}
          {text.trim() && draftWarnings(text).map(warning => <div key={warning} className="fp-warning">{warning}</div>)}
          {!rules.length && !changed && <Field label="手动指定跟踪指标">
            <select value="" onChange={e => {
              const keys = symbolsIn(text)
              setRules((keys.length ? keys : [symbol ?? '']).map(key => ({
                ...blankRule(e.target.value as Metric, key), hypothesis: text.trim(),
              })))
            }}>
              <option value="" disabled>请选择一个指标</option>
              {Object.entries(personalMetrics).map(([k,v]) => <option key={k} value={k}>{v.title}</option>)}
            </select>
          </Field>}
        </div>}
        {rules.length > 1 && <div className="fp-row fp-wrap">
          <small>可将第一条的阈值、比较方向、检查频率和截止日期复制给同类指标。</small>
          <button type="button" onClick={() => {
            const first = rules[0]!
            setRules(rules.map(r => r.metric !== first.metric ? r : { ...r, threshold:first.threshold,
              operator:first.operator, intervalMinutes:first.intervalMinutes, until:first.until }))
          }}>应用到同类指标</button>
        </div>}
        {rules.map((rule, i) => <div className="fp-stack-sm fp-edit-section" key={i}>
          {rules.length > 1 && <div className="fp-row"><strong>委托 {i+1} / {rules.length}</strong>
            <button className="fp-icon" type="button" aria-label="移除这条草稿" onClick={() => setRules(rules.filter((_,j) => j !== i))}><Trash2 size={15}/></button></div>}
          <RuleFields rule={rule} change={next => setRules(rules.map((x,j) => i === j ? next : x))} locked={!!data.rule}/>
        </div>)}
        {!data.rule && rules.length > 0 && rules.length < 30 && <button type="button" onClick={() => setRules([...rules, blankRule()])}><Plus size={15}/>再加一个指标</button>}
        {data.rule && <>
          <Field label="修订原因"><textarea value={reason} rows={2} required maxLength={600} onChange={e => setReason(e.target.value)}/></Field>
          <small>保存会保留旧版本，把旧版的待复核项标记为已替代，并重新建立基准。</small>
        </>}
        <div className="fp-callout">提醒方式 · 应用内{state.preferences.desktop ? '、系统通知' : ''}{state.preferences.sync ? '、网页收件箱' : ''}
          <div className="fp-meta">每日最多 {state.preferences.dailyLimit} 条 · {state.preferences.quietFrom === state.preferences.quietTo ? '不设静默' : `${state.preferences.quietFrom} 时至 ${state.preferences.quietTo} 时静默`}</div></div>
        {issue && <div role="alert" className="fp-warning">{error || issue}</div>}
      </div>
      <footer className="fp-actions"><button type="button" onClick={close}>取消</button>
        <button disabled={pending || changed || !rules.length} className="fp-primary" type="submit">{data.rule ? '确认修订' : rules.length ? `确认跟踪 ${rules.length} 项` : '请先选择指标'}</button></footer>
    </form>
  </Sheet>
}
