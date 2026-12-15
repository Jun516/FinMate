import React, { useState } from 'react'
import { useAtomValue } from 'jotai'
import { ListChecks } from 'lucide-react'
import { personalMetrics, type Metric } from '@finagent/core'
import { watchlistAtom } from '../../atoms'
import { Field, Sheet, Toggle, useDesk } from './common'
import { blankRule } from './intent'

export function WatchChooser({ close }: {close:()=>void}) {
  const watch = useAtomValue(watchlistAtom)
  const [selection, set] = useState<string[]>([])
  const [metric,choose] = useState<Metric>('move')
  const [text, write] = useState('')
  const { showEditor } = useDesk()
  const choices = Array.from(new Set(watch))
  const prepare = () => {
    const initial = selection.map(symbol => ({
      ...blankRule(metric,symbol),
      hypothesis:text.trim() || `跟踪 ${symbol} 的${personalMetrics[metric].title}，达到条件时核对原始依据。`,
    }))
    close()
    showEditor({ initial })
  }
  return <Sheet title="从自选清单建立跟踪" close={close}>
    <div className="fp-dialog-body fp-stack">
      <small>仅复制你选择的标的代码，最多 30 个。以后更改自选清单不会影响已确认的委托。</small>
      <div className="fp-row">
        <h3>选择标的 · {selection.length} / {choices.length}</h3>
        <button className="fp-link" onClick={() => set(selection.length ? [] : choices.slice(0,30))}>
          {selection.length ? '清空' : choices.length > 30 ? '选前 30 个' : '全选'}</button>
      </div>
      <div className="fp-form">
        {!choices.length && <div className="fp-wide fp-callout">自选清单为空，可先前往证券工作台添加标的。</div>}
        {choices.map(symbol => <Toggle key={symbol} label={symbol} value={selection.includes(symbol)}
          disabled={selection.length >= 30 && !selection.includes(symbol)}
          set={on => set(on ? [...selection,symbol] : selection.filter(x => x !== symbol))}/>)}
      </div>
      <Field label="统一跟踪的指标">
        <select value={metric} onChange={e => choose(e.target.value as Metric)}>
          {Object.entries(personalMetrics).map(([k,v]) => <option key={k} value={k}>{v.title}</option>)}
        </select>
      </Field>
      <Field label="共同判断（可选）">
        <textarea rows={2} maxLength={1200} value={text} onChange={e => write(e.target.value)}
          placeholder="下一步可以逐条修改原因、阈值与期限"/>
      </Field>
    </div>
    <footer className="fp-actions">
      <button onClick={close}>取消</button>
      <button className="fp-primary" disabled={!selection.length} onClick={prepare}><ListChecks size={15}/>编辑 {selection.length} 条草稿</button>
    </footer>
  </Sheet>
}
