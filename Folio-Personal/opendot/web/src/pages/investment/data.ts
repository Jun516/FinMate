export interface Fact {
  id:string; label:string; field:string; provider:string; value:string; delayed:boolean; asOf:number; filedAt?:number;
}
export interface Review {
  id:string; ruleId:string; revision:number; version:number; openedAt:number; dueAt?:number; seenAt?:number;
  state:'open'|'later'|'decided'|'superseded'; symbol?:string; subject:string; value?:string; period?:string;
  facts:Fact[]; reportId?:string; changed:boolean; research?:string; evidenceRequested?:boolean;
  evidenceCheckedAt?:number;
}
export const commandName = { read:'标记已读', defer:'稍后再提醒', dismiss:'关闭本轮提醒', question:'请求补充证据' };
export const dispatchName = { inbox:'仅收件箱', pending:'等待私聊投递', sending:'正在投递', sent:'私聊已发送', uncertain:'私聊结果未知' };
export const kinds = { review:'新复核', weekly:'周复盘', research:'研究已更新', reminder:'跟进到期' };
export interface Operation {
  id:string; reviewId:string; kind:keyof typeof commandName; status:'ok'|'stale'|'pending';
  revision:number; createdAt:number; until?:number;
}
export interface Notice {
  id:string; subjectId:string; kind:keyof typeof kinds; createdAt:number;
  sentAt?:number; status:keyof typeof dispatchName;
}
export type Options = { workspaces:{jid:string;name:string;home:boolean}[];
  destinations:{jid:string;name:string;available:boolean}[] };
export type Linked = Options & {
  paired:true; workspace:string; pairedAt:number; syncedAt?:number; route:string|null; routeLost:boolean;
  reviews:Review[]; weekly:{ id:string; createdAt:number; headline:string }[]; actions:Operation[];
  symbols:string[]; mcp:boolean; notices:Notice[]; canQuery:boolean;
};
export type State = Linked | (Options & { paired:false; bindingLost?:boolean });
export type Call = <T = {ok:boolean}>(path:string,body:object,message?:string) => Promise<T | undefined>;
export const stamp = (at?:number|null) => at ? new Date(at).toLocaleString('zh-CN',{
  month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false,
}) : '未同步';
export function factSource(f:Fact) {
  const at = (value:number) => new Date(value).toLocaleDateString('zh-CN');
  const statement = ['GrossMgn','OperatingRevenue','CapEx'].includes(f.field);
  const label = statement ? '报告期末 ' + at(f.asOf) + ' · ' +
    (f.filedAt ? '披露 ' + at(f.filedAt) : '未提供披露日') : stamp(f.asOf);
  return [f.provider,f.field,label,...(f.delayed ? ['延迟'] : [])].join(' · ');
}
export function friendly(e:unknown) {
  const value = (e as {message?:string})?.message;
  return value && !['Network error','Request timeout'].includes(value) ? value : '暂时无法连接 FinMate，请稍后刷新。';
}
