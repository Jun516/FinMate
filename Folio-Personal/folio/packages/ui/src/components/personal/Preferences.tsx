import React, { useState } from 'react'
import { ExternalLink, LockKeyhole, RefreshCw } from 'lucide-react'
import { type PersonalPreferences } from '@finagent/core'
import { useFinagentClient } from '../../client'
import { Field, h, Panel, Toggle, useDesk, when } from './common'

const hours = Array.from({ length: 24 }, (_, n) => n)
function Pairing() {
  const { state, pending, send } = useDesk()
  const { bridge } = state
  const [port, setPort] = useState(bridge.port)
  const [code, set] = useState('')
  const client = useFinagentClient()
  const [disconnect, ask] = useState(false)
  const address = `http://127.0.0.1:${port}/investment`
  return <Panel title="网页端私有收件箱" action={<LockKeyhole size={16}/>}>
    <div className="fp-pad fp-stack">
      {bridge.paired ? <>
        <div className="fp-stack-sm">
          <b>{bridge.name}</b>
          {bridge.pendingClear && <small className="fp-warning">正在请求清除远端快照。清除完成前，旧快照仍可能可见。</small>}
          <small>{state.preferences.sync ? '最近同步 ' + when(bridge.lastSync, true) : '同步已暂停'} · {state.deliveries.filter(d => d.remote === 'waiting').length} 项等待传递</small>
        </div>
        <div className="fp-actions">
          <button disabled={pending || !state.preferences.sync} onClick={() => void send({ type:'sync' })}><RefreshCw size={14}/>立即同步</button>
          <button disabled={pending} onClick={() => ask(!disconnect)}>{disconnect ? '取消' : '断开'}</button>
          {disconnect && <button disabled={pending} onClick={async () => {
            if (await send({ type:'unpair' })) ask(false)
          }}>撤销本机配对</button>}
        </div>
      </> : <>
        <p>启动 FinMate 网页端，登录后进入“投研收件箱”，选择个人工作区并生成一次性配对码。</p>
        <Field label="网页端端口"><input type="number" min={1} max={65535} value={port || ''}
          onChange={e => setPort(+e.target.value)}/></Field>
        <Field label="一次性配对码"><input autoComplete="off" placeholder="16 位配对码" value={code} maxLength={32}
          onChange={e => set(e.target.value)}/></Field>
        <button className="fp-primary" disabled={state.demo || pending || !code.trim() || !Number.isInteger(port) || port < 1 || port > 65535}
          onClick={async () => { if (await send({ type:'pair', port, code }, '配对成功，已启用状态同步')) set('') }}>配对并启用状态同步</button>
      </>}
      {bridge.issue && <div className="fp-warning">{bridge.issue}</div>}
      <button className="fp-link" disabled={port < 1 || port > 65535 || !Number.isInteger(port)}
        onClick={() => void client.openExternal?.(address)}>打开网页端 <ExternalLink size={14}/></button>
      <small>默认同步脱敏的复核状态和周报计数。私聊提醒需在网页端单独开启，远端无法修改你的判断。</small>
    </div>
  </Panel>
}
function Options() {
  const { state, pending, send } = useDesk()
  const [value, set] = useState(state.preferences)
  const patch = (changes: Partial<PersonalPreferences>) => set(v => ({ ...v, ...changes }))
  const hour = (key: 'quietFrom'|'quietTo'|'weeklyHour') =>
    <select value={value[key]} onChange={e => patch({ [key]: +e.target.value })}>
      {hours.map(n => <option value={n} key={n}>{h(n)}</option>)}
    </select>
  const dirty = (Object.keys(value) as (keyof PersonalPreferences)[]).some(k => state.preferences[k] !== value[k])
  return <form className="fp-stack" onSubmit={e => {
    e.preventDefault()
    void send({ type:'preferences', value }, '偏好已保存')
  }}>
    <Panel title="个人投资档案"><div className="fp-pad fp-stack-sm">
      <Field label="研究期限"><input maxLength={100} value={value.horizon} onChange={e => patch({ horizon:e.target.value })} placeholder="例如，观察未来四个季度"/></Field>
      <Field label="行业、标的与研究偏好"><textarea maxLength={500} value={value.focus} rows={2}
        onChange={e => patch({ focus:e.target.value })} placeholder="我关注半导体、资本开支与客户集中度"/></Field>
      <Field label="希望自己遵守的约束"><textarea maxLength={800} rows={3} value={value.constraints}
        onChange={e => patch({ constraints:e.target.value })} placeholder="例如，区分财报事实和管理层预期，每次修改判断都记录反证。"/></Field>
      <small>档案只用于本地回顾。涉及阈值的要求请另建委托，文字偏好不会自动执行。</small>
    </div></Panel>
    <Panel title="提醒与运行"><div className="fp-pad fp-stack">
      <div className="fp-form">
        <Field label="静默开始">{hour('quietFrom')}</Field><Field label="静默结束">{hour('quietTo')}</Field>
        <Field label="每日提醒上限"><input type="number" required min={0} max={25}
          value={value.dailyLimit} onChange={e => patch({dailyLimit:+e.target.value})}/></Field>
        <Field label="每日深度研究上限"><input type="number" required min={0} max={10}
          value={value.researchLimit} onChange={e => patch({researchLimit:+e.target.value})}/></Field>
      </div>
      <small>按本地时间执行。静默起止相同表示全天可提醒。提醒上限为 0 时暂停投递。研究上限只计算本助手启动的深度研究，本地核对不占额度。已经启动的研究会继续运行。</small>
      <Toggle value={value.desktop} label="使用系统通知，隐藏标的和金额" set={desktop => patch({desktop})}/>
      <Toggle value={value.background} label="关闭窗口后保留到托盘，继续检查" set={background => patch({background})}/>
      <small>休眠和完全退出期间暂停取数，恢复后检查最新快照。盘中短暂越界可能无法补回。</small>
      <Toggle value={value.weeklyEnabled} label="每周自动生成复盘" set={weeklyEnabled => patch({ weeklyEnabled })}/>
      {value.weeklyEnabled && <div className="fp-form">
        <Field label="复盘日"><select value={value.weeklyDay} onChange={e => patch({weeklyDay:+e.target.value})}>
          {['日','一','二','三','四','五','六'].map((v,i) => <option value={i} key={v}>星期{v}</option>)}</select></Field>
        <Field label="时间">{hour('weeklyHour')}</Field>
      </div>}
    </div></Panel>
    <Panel title="模型与跨设备"><div className="fp-pad fp-stack-sm">
      <Toggle value={value.modelTeam} disabled={!state.modelAvailable && !value.modelTeam}
        label="允许模型分角色复核公开指标" set={modelTeam => patch({modelTeam})}/>
      <small>启用后，每次适用的深度研究最多增加 3 次模型请求。仅追加标的、公开指标、证据与分析摘要。组合权重和新闻触发项使用本地角色核对。</small>
      <Toggle value={value.sync} disabled={!state.bridge.paired} label="同步到已配对的网页端" set={sync => patch({sync, shareDetails: sync && value.shareDetails, shareAnalysis: sync && value.shareAnalysis})}/>
      <Toggle value={value.shareDetails} disabled={!state.bridge.paired || !value.sync}
        label="额外共享公开标的、指标与简化证据" set={shareDetails => patch({shareDetails, shareAnalysis: shareDetails && value.shareAnalysis})}/>
      <Toggle value={value.shareAnalysis} disabled={!value.shareDetails || !value.sync || !state.bridge.paired}
        label="允许查询跟踪条件、前后两次读数、报告结构与仓位规则汇总" set={shareAnalysis => patch({shareAnalysis})}/>
      <small>只读查询使用上次同步快照。第三方 MCP 客户端还需在网页端单独授权。默认仅同步复核状态与周复盘计数。</small>
      <small>不会共享持仓金额、账户、私人笔记或原始报告。暂停时请求清除远端快照和查询授权，断开配对会请求删除收件箱记录。</small>
    </div></Panel>
    <div className="fp-save fp-actions">
      <button type="button" disabled={!dirty || pending} onClick={() => set(state.preferences)}>撤销修改</button>
      <button className="fp-primary" disabled={pending || !dirty}>保存偏好</button>
    </div>
  </form>
}

export function Preferences() {
  const { state, connect } = useDesk()
  return <div className="fp-columns">
    <Options key={String(state.bridge.paired)}/>
    <div className="fp-stack">
      <Pairing/>
      <Panel title="数据与模型"><div className="fp-pad fp-stack-sm">
        <p>行情、报告和账户按你设置的优先级选择数据源。延迟报价会附带时间，财务字段缺失时会单独标出。</p>
        <button onClick={connect}>管理数据连接 <ExternalLink size={14}/></button>
        <small>本地工作区独立保存。请勿在个人笔记中输入凭据。</small>
      </div></Panel>
    </div>
  </div>
}
