import { createHash } from 'node:crypto';
import { getRegisteredGroup, getUserById, getChannelAccountForUser, getGroupsByOwner } from '../db.js';
import { resolveChannelConversationKind } from '../channel-conversation-kind.js';
import { canAccessGroup } from '../web-context.js';
import { isDemoOpenEnabled } from '../demo-open.js';
import { imManager } from '../im-manager.js';
import { getLink, routesWaiting, takeNotice, recordDelivery, wakeDue, configureRoute, type PairRequest } from './store.js';
import type { RegisteredGroup } from '../types.js';

export function activeOwner(id:string) {
  const user = getUserById(id);
  return user && !user.deleted_at && user.status === 'active' && !user.must_change_password ? user : undefined;
}
function binding(g:RegisteredGroup & { jid:string }) {
  return createHash('sha256').update(JSON.stringify([g.created_by,g.jid,g.folder,g.added_at,g.channel_account_id])).digest('hex');
}
export function workspace(owner:string, jid:string) {
  const user = activeOwner(owner), group = getRegisteredGroup(jid);
  if (user && group && group.created_by === owner && jid.startsWith('web:') && canAccessGroup(user,group)) {
    return { jid, name: (group.name || '个人工作区').slice(0,120), binding: binding(group), home: !!group.is_home };
  }
}
export function authorized(link:PairRequest) {
  return workspace(link.owner,link.workspace)?.binding === link.binding;
}
export function target(owner:string,jid:string) {
  const group = getRegisteredGroup(jid);
  if (!group || group.created_by !== owner || !group.channel_account_id ||
    resolveChannelConversationKind(jid, group) !== 'direct') return;
  const account = getChannelAccountForUser(group.channel_account_id,owner);
  if (!account?.enabled || !jid.startsWith(account.provider+':')) return;
  return { jid, binding:binding(group), name:`${account.name} · ${group.name || account.provider} · …${jid.slice(-6)}`,
    available: imManager.isChannelAvailableForJid(jid) };
}
export function choices(owner:string) {
  const workspaces = [], destinations = [];
  for (const group of getGroupsByOwner(owner)) {
    if (group.jid.startsWith('web:')) {
      const value = workspace(owner,group.jid);
      if (value) workspaces.push({jid:value.jid,name:value.name,home:value.home});
    } else {
      const value = target(owner,group.jid);
      if (value) destinations.push({jid:value.jid,name:value.name,available:value.available});
    }
  }
  workspaces.sort((a,b) => Number(b.home)-Number(a.home));
  return {workspaces,destinations};
}
const sending = new Set<string>();
const messages = {
  review:'有新的复核事项', reminder:'你安排的跟进时间到了', research:'研究记录已更新', weekly:'本周复盘已生成',
};
export function pumpFolio() {
  if (isDemoOpenEnabled()) return;
  wakeDue(Date.now());
  for (const { owner } of routesWaiting()) {
    if (sending.has(owner)) continue;
    const link = getLink(owner);
    if (!link?.route || !authorized(link)) continue;
    const selected = target(owner,link.route);
    if (!selected || selected.binding !== link.route_binding) {
      configureRoute(owner,null,null);
      continue;
    }
    if (!selected.available) continue;
    const notice = takeNotice(link,Date.now());
    if (!notice) continue;
    sending.add(owner);
    // Resolve the account again at dispatch. No symbols or personal information in the IM body.
    void imManager.sendMessage(link.route,`FinMate · ${messages[notice.kind]}。请登录网页端查看投研收件箱。`)
      .then(() => recordDelivery(link,notice.id,true), () => recordDelivery(link,notice.id,false))
      .catch(() => { /* shutdown after dispatch leaves status uncertain, never silently replay */ })
      .finally(() => sending.delete(owner));
  }
}
