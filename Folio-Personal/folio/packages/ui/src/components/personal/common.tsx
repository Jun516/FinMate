import React, { createContext, useContext, useEffect, useRef } from 'react'
import { atom } from 'jotai'
import { X, ArrowUpRight, CheckCircle2 } from 'lucide-react'
import { useFinagentClient } from '../../client'
import { currentVersion, type PersonalSnapshot, type PersonalCommand, type PersonalRule,
  type PersonalReview, type SourceFact, type Mandate, type InvestmentThesis } from '@finagent/core'

export const tabs = { home: '概览', rules: '跟踪委托', inbox: '待复核', memory: '投资记忆', diary: '周复盘', settings: '偏好与连接' }
export type Tab = keyof typeof tabs
export const deskTabAtom = atom<Tab>('home')
export const deskFocusAtom = atom<string | undefined>(undefined)
export const incomingThesis = atom<InvestmentThesis | null>(null)
export const incomingIntent = atom<string | null>(null)
export type Editor = { initial?: PersonalRule[]; rule?: Mandate; review?: PersonalReview; text?: string }
export interface DeskContext {
  state: PersonalSnapshot
  pending: boolean
  error: string
  send: (action: PersonalCommand, success?: string) => Promise<boolean>
  go: (tab: Tab, id?: string) => void
  showEditor: (data: Editor) => void
  focusId?: string
  openSymbol: (symbol: string) => void
  connect: () => void
}
export const Desk = createContext<DeskContext | null>(null)
export function useDesk() { return useContext(Desk)! }
export function when(ts?: number, full = false) {
  if (!ts) return '—'
  return new Date(ts).toLocaleString('zh-CN', { year: full ? 'numeric' : undefined, month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
}
export const dateOnly = (ts: number) => new Date(ts).toLocaleDateString('zh-CN')
export const h = (v: number) => String(v).padStart(2, '0') + ':00'
export function inputDate(at: number) {
  const d = new Date(at)
  return at ? new Date(at - d.getTimezoneOffset() * 60000).toISOString().slice(0,10) : ''
}
export function pendingReview(r: PersonalReview) { return r.state === 'open' || r.state === 'later' }
export const statusName = { active: '跟踪中', paused: '已暂停', expired: '到期', archived: '已归档' }
export function ruleFor(s: PersonalSnapshot, r: PersonalReview) {
  const mandate = s.rules.find(m => m.id === r.ruleId)!
  return mandate.versions[r.version - 1] ?? currentVersion(mandate)
}
export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className="fp-empty"><CheckCircle2 size={23}/><strong>{title}</strong>{children}</div>
}
export function Panel({ title, action, children }: React.PropsWithChildren<{ title: string; action?: React.ReactNode }>) {
  return <section className="fp-panel"><div className="fp-row fp-head"><h2>{title}</h2>{action}</div>{children}</section>
}
export function Field({ label, children, wide }: React.PropsWithChildren<{ label: string; wide?: boolean }>) {
  return <label className={wide ? 'fp-field fp-wide' : 'fp-field'}><span>{label}</span>{children}</label>
}
export function Toggle({ label, value, set, disabled = false }: {
  label: string; value: boolean; disabled?: boolean; set: (next: boolean) => void
}) {
  return <label className="fp-toggle"><input type="checkbox" checked={value} disabled={disabled}
    onChange={e => set(e.currentTarget.checked)} />{label}</label>
}
export function Sheet({ title, close, children }: React.PropsWithChildren<{ title: string; close: () => void }>) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return <dialog ref={ref} className="fp-dialog" aria-label={title} onCancel={e => { e.preventDefault(); close() }}>
    <div className="fp-row fp-head"><h2>{title}</h2><button className="fp-icon" aria-label="关闭" onClick={close}><X size={17}/></button></div>
    {children}
  </dialog>
}
export function Evidence({ facts }: { facts: SourceFact[] }) {
  const client = useFinagentClient()
  return <div className="fp-evidence">{facts.map(f => <div key={f.id}>
    <div className="fp-row"><b>{f.label}</b><strong>{f.value}</strong></div>
    <div className="fp-meta">{f.provider} · {f.field} {f.delayed ? '· 延迟' : ''}</div>
    <div className="fp-meta">时点 {when(f.asOf, true)} {f.filedAt ? '· 披露 ' + dateOnly(f.filedAt) : f.numericValue !== undefined ? '· 来源未提供披露日' : ''} · 获取 {when(f.fetchedAt)}</div>
    <div className="fp-row"><code>{f.id.slice(0, 12)}</code>
      {f.url && client.openExternal && <button className="fp-link" onClick={() => void client.openExternal!(f.url!)}>查看原文 <ArrowUpRight size={13}/></button>}</div>
  </div>)}</div>
}
export function Trend({ rule }: { rule: Mandate }) {
  const values = rule.trend?.map(p => p.value) ?? []
  if (values.length < 2) return null
  const max = Math.max(...values), min = Math.min(...values)
  return <svg role="img" aria-label={`最近 ${values.length} 次观察，最小 ${min}，最大 ${max}`}
    className="fp-line" viewBox="0 0 96 30"><polyline fill="none" stroke="currentColor" strokeWidth="1.6"
    strokeLinejoin="round" points={values.map((n,i) => `${i * 94 / (values.length - 1) + 1},${max === min ? 15 : 27 - 24 * (n - min) / (max - min)}`).join(' ')}/></svg>
}
