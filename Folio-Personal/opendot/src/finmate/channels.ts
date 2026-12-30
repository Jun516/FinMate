import { randomInt, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { imManager } from '../im-manager.js';
import { activeOwner, target, choices } from '../folio/access.js';
import { isDemoOpenEnabled } from '../demo-open.js';
import { getEarliestActiveAdmin, getRegisteredGroup } from '../db.js';
import { ask, savePlan, syncGoal } from './agent.js';
import { buildBrief, type BriefMode } from './briefs.js';
import { kernel, online, personal } from './kernel.js';
import { refreshMarks } from './paper.js';
import { refreshTheses } from './theses.js';
import {
  channelLog,
  db,
  enabledOwner,
  enqueue,
  get,
  list,
  put,
  remove,
  settings,
  type Row,
} from './store.js';
const providers = /^(qq|feishu|wechat):/;
export function allowed(owner: string) {
  return (
    online() &&
    !isDemoOpenEnabled() &&
    activeOwner(owner)?.role === 'admin' &&
    getEarliestActiveAdmin()?.id === owner
  );
}
function valid(owner: string, jid: string) {
  if (!providers.test(jid) || !allowed(owner)) return;
  const r = get(owner, 'route', jid),
    dest = target(owner, jid);
  if (dest && r && r.binding === dest.binding) return r;
}
export function channelState(owner: string) {
  return choices(owner)
    .destinations.filter((d) => providers.test(d.jid))
    .map((d) => ({
      jid: d.jid,
      name: d.name,
      available: d.available,
      provider: d.jid.split(':')[0],
      route: valid(owner, d.jid) || null,
    }));
}
const schema = z.strictObject({
  jid: z.string().min(1).max(600),
  enabled: z.boolean(),
  risk: z.boolean(),
  brief: z.boolean(),
  briefDetails: z.boolean().default(false),
  weekly: z.boolean(),
  trade: z.boolean(),
  reply: z.boolean(),
});
export function configure(owner: string, input: Row) {
  const { jid, enabled, ...prefs } = schema.parse(input),
    dest = target(owner, jid);
  if (!prefs.brief) prefs.briefDetails = false;
  if (!dest || !providers.test(jid))
    throw Error('需要由本人完成配对的 QQ、飞书或微信私聊');
  db().transaction(() => {
    if (enabled) {
      const prior = valid(owner, jid);
      const since = Object.fromEntries(
        Object.keys(prefs).map((key) => [
          key,
          prior?.[key] ? prior.since?.[key] || prior.createdAt : Date.now(),
        ]),
      );
      put(
        owner,
        'route',
        {
          ...prefs,
          jid,
          binding: dest.binding,
          createdAt: prior?.createdAt || Date.now(),
          since,
        },
        jid,
      );
    } else remove(owner, 'route', jid);
    if (!enabled || !prefs.reply) {
      remove(owner, 'draft', jid);
      remove(owner, 'context', jid);
    }
    const waiting = db()
      .prepare(
        "SELECT id,kind FROM fm_notifications WHERE owner=? AND channel=? AND status='queued'",
      )
      .all(owner, jid) as Row[];
    for (const row of waiting)
      if (
        !enabled ||
        (row.kind !== 'share' && !(prefs as Row)[row.kind]) ||
        (row.id.startsWith('brief:private:') && !prefs.briefDetails)
      )
        finish(owner, jid, row.id, 'cancelled');
  })();
  return true;
}
function finish(owner: string, jid: string, id: string, status: string) {
  db()
    .prepare(
      'UPDATE fm_notifications SET status=?,changed=? WHERE owner=? AND id=? AND channel=?',
    )
    .run(status, Date.now(), owner, id, jid);
}
export function share(owner: string, jid: string, text: string) {
  if (!valid(owner, jid)) throw Error('请先启用本人的私聊渠道');
  enqueue(owner, 'share:' + randomUUID(), 'share', text, jid);
}
const pending = new Set<string>();
export async function fromIM(
  jid: string,
  raw: string,
  sender?: string,
): Promise<string> {
  const group = getRegisteredGroup(jid),
    owner = group?.created_by;
  if (
    !owner ||
    !sender ||
    group?.owner_im_id !== sender ||
    !valid(owner, jid)?.reply ||
    enabledOwner() !== owner
  )
    return 'FinMate 仅处理已授权的本人私聊。请在消息渠道启用私聊问答。';
  if (pending.has(jid)) return '上一条请求仍在处理。';
  pending.add(jid);
  try {
    const text = raw.trim().slice(0, 1500);
    if (!text || text === '帮助')
      return '使用 /fm 苹果和微软的持仓对比、/fm 模拟账户复盘、/fm 苹果波动 1% 提醒我。带条件的任务需再次确认。';
    if (!(await kernel(owner, 'status')).bound) return '本机投研资料未关联。';
    channelLog(owner, jid, text, false, '指令');
    let body = '',
      thread: string | undefined;
    const last = get(owner, 'draft', jid);
    if (/^确认/.test(text)) {
      if (
        !last ||
        last.until < Date.now() ||
        last.binding !== valid(owner, jid)?.binding ||
        text !== '确认 ' + last.code
      )
        return '确认码无效或已过期，请重新发起请求。';
      remove(owner, 'draft', jid);
      if (last.kind === 'memory')
        await personal(owner, 'remember', { kind: '偏好', body: last.body });
      else if (last.kind === 'limit')
        put(owner, 'settings', { ...settings(owner), limit: last.limit });
      else await savePlan(owner, { rule: last.rule });
      body =
        last.kind === 'limit'
          ? '已更新个人仓位参考线，不改变现有提醒。'
          : last.kind === 'memory'
            ? '已存入投资记忆。'
            : '已建立跟踪计划。可在 FinMate 查看与调整。';
    } else if (text === '取消') {
      remove(owner, 'draft', jid);
      body = '已清除本次草稿。';
    } else {
      const limit = text.match(
        /(?:单股|仓位).*?上限.*?(\d+(?:\.\d+)?)\s*[%％]/,
      );
      const code = String(randomInt(100000, 1000000));
      const token = {
        code,
        binding: valid(owner, jid)?.binding,
        until: Date.now() + 300000,
      };
      let draft: Row | undefined;
      if (limit && +limit[1] > 0 && +limit[1] <= 100) {
        draft = { kind: 'limit', limit: Number(limit[1]) };
        body = '将个人仓位参考线设为 ' + limit[1] + '%，已创建的计划不变。';
      } else {
        const prev = get(owner, 'context', jid);
        const t = await ask(owner, text, prev?.id, false, jid.split(':')[0]);
        const answer = t.turns.at(-1);
        thread = t.id;
        put(owner, 'context', { id: t.id }, jid);
        body =
          answer.title +
          '\n' +
          answer.summary +
          (answer.weight != null
            ? '\n下跌 ' +
              answer.drop +
              '% 时组合预计变化 ' +
              ((-answer.weight * answer.drop) / 100).toFixed(2) +
              '%。'
            : '');
        if (answer.draft?.threshold != null)
          draft = { kind: 'track', rule: answer.draft };
        if (answer.kind === 'memory') {
          draft = { kind: 'memory', body: text };
          body = '记下偏好「' + text + '」';
        }
      }
      remove(owner, 'draft', jid);
      if (draft) {
        put(owner, 'draft', { ...token, ...draft }, jid);
        body += '\n5 分钟内回复 /fm 确认 ' + code + ' 生效，或回复 /fm 取消。';
      }
    }
    if (!valid(owner, jid)?.reply) return '私聊授权已更改。';
    const reply = body.slice(0, 1800);
    channelLog(owner, jid, reply, true, '回复内容', thread);
    return reply;
  } catch {
    return '暂时无法完成此请求，请在本机 FinMate 检查跟踪条件、数据来源或操作记录。';
  } finally {
    pending.delete(jid);
  }
}
const words: Row = {
  review: '有新的投资判断需要复核',
  research: '研究报告已更新',
  reminder: '延期复核已到期',
  weekly: '每周复盘已生成',
};
function deliveryClock(timeZone: string, now: number) {
  const dates = new Intl.DateTimeFormat('sv-SE', { timeZone });
  const [hour, minute] = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  })
    .format(now)
    .split(':')
    .map(Number);
  const day = dates.format(now);
  return {
    hour,
    minute,
    day,
    isToday: (at: number) => dates.format(at) === day,
  };
}

function isQuiet(p: Row, hour: number) {
  return p.quietFrom < p.quietTo
    ? hour >= p.quietFrom && hour < p.quietTo
    : p.quietFrom > p.quietTo && (hour >= p.quietFrom || hour < p.quietTo);
}

// On a late restart only the most recent scheduled edition is still relevant.
function dueEdition(cfg: Row, minutes: number): BriefMode | undefined {
  const morning = cfg.dailyHour * 60 + cfg.dailyMinute;
  const close = cfg.closeHour * 60 + cfg.closeMinute;
  if (
    cfg.closeEnabled &&
    minutes >= close &&
    (minutes < morning || close >= morning)
  )
    return 'close';
  if (minutes >= morning) return 'morning';
}

async function scheduleBrief(
  owner: string,
  s: Row,
  cfg: Row,
  clock: ReturnType<typeof deliveryClock>,
) {
  const mode = dueEdition(cfg, clock.hour * 60 + clock.minute);
  if (!mode || isQuiet(s.preferences, clock.hour)) return;
  const marker = mode === 'morning' ? 'brief' : 'closeBrief';
  const last = get(owner, marker)?.day;
  if (last === clock.day || (typeof last === 'number' && clock.isToday(last)))
    return;
  const digest = await buildBrief(owner, mode, cfg.timezone, s);
  const current = settings(owner);
  const ready = deliveryClock(current.timezone, Date.now());
  if (
    current.timezone !== cfg.timezone ||
    ready.day !== clock.day ||
    dueEdition(current, ready.hour * 60 + ready.minute) !== mode
  )
    return;
  db().transaction(() => {
    for (const r of list(owner, 'route', 100)) {
      if (!r.brief || !valid(owner, r.jid)) continue;
      const id =
        (r.briefDetails ? 'brief:private:' : 'brief:') + mode + ':' + clock.day;
      enqueue(
        owner,
        id,
        'brief',
        r.briefDetails ? digest.text : digest.publicText,
        r.jid,
      );
    }
    put(owner, marker, { day: clock.day });
  })();
}

let working = false,
  previous = 0,
  lastReview = 0;
export async function pumpFinMate() {
  if (working || !online() || isDemoOpenEnabled()) return;
  working = true;
  try {
    const owner = enabledOwner();
    if (!owner || !allowed(owner)) return;
    const s = await personal(owner),
      now = Date.now(),
      cfg = settings(owner),
      p = s.preferences;
    const routes = list(owner, 'route', 100);
    for (const r of routes) {
      for (const d of s.deliveries) {
        const kind = d.kind === 'weekly' ? 'weekly' : 'risk';
        if (
          !r[kind] ||
          d.cancelled ||
          !d.notifiedAt ||
          d.createdAt < (r.since?.[kind] || r.createdAt) ||
          d.createdAt < now - 7 * 86400000
        )
          continue;
        const review = s.reviews.find((v: Row) => v.id === d.subjectId);
        if (review && ['superseded', 'decided'].includes(review.state))
          continue;
        const mandate = s.rules.find((m: Row) => m.id === review?.ruleId);
        const detail =
          mandate &&
          p.shareDetails &&
          mandate.versions.at(-1)?.metric !== 'weight'
            ? ' · ' + mandate.versions.at(-1)?.symbol
            : '';
        enqueue(
          owner,
          'event:' + d.id,
          kind,
          words[d.kind] + detail + '。请在 FinMate 中查看。',
          r.jid,
        );
      }
    }
    for (const item of s.rules)
      if (get(owner, 'goalRequest', item.id)) syncGoal(owner, item);
    if (now - previous >= 60000) {
      previous = now;
      await refreshMarks(owner);
    }
    if (now - lastReview >= 15 * 60000) {
      lastReview = now;
      await refreshTheses(owner, {}, s.rules);
    }
    if (routes.some((r) => r.brief))
      await scheduleBrief(
        owner,
        s,
        cfg,
        deliveryClock(cfg.timezone, Date.now()),
      );
    const database = db();
    database
      .prepare(
        "UPDATE fm_notifications SET status='unknown' WHERE owner=? AND status='sending' AND changed<?",
      )
      .run(owner, now - 120000);
    const todo = database
      .prepare(
        "SELECT * FROM fm_notifications WHERE owner=? AND status='queued' ORDER BY at LIMIT 100",
      )
      .all(owner) as Row[];
    for (const x of todo) {
      const current = settings(owner);
      const clock = deliveryClock(current.timezone, Date.now());
      const { hour, minute } = clock;
      const r = valid(owner, x.channel);
      const stale =
        (x.kind === 'brief' &&
          (!clock.isToday(x.at) ||
            (x.id.startsWith('brief:private:') && !r?.briefDetails) ||
            !x.id.endsWith(
              ':' + dueEdition(current, hour * 60 + minute) + ':' + clock.day,
            ))) ||
        (x.id.startsWith('event:') &&
          !s.deliveries.some(
            (d: Row) =>
              'event:' + d.id === x.id &&
              !d.cancelled &&
              !s.reviews.some(
                (v: Row) =>
                  v.id === d.subjectId &&
                  ['decided', 'superseded'].includes(v.state),
              ),
          ));
      if (
        !r ||
        r.binding !== x.binding ||
        stale ||
        x.at < now - 7 * 86400000 ||
        (x.kind !== 'share' && !r[x.kind])
      ) {
        finish(owner, x.channel, x.id, 'cancelled');
        continue;
      }
      if (x.kind !== 'share') {
        if (isQuiet(p, hour)) continue;
        // Compare calendar dates, not 24-hour windows: DST days may have 23 or 25 hours.
        const attempts = database
          .prepare(
            "SELECT changed FROM fm_notifications WHERE owner=? AND channel=? AND status IN ('sent','unknown','sending') AND changed>=? AND kind<>'share'",
          )
          .all(owner, x.channel, Date.now() - 2 * 86400000) as Row[];
        if (
          attempts.filter((a) => clock.isToday(a.changed)).length >=
          p.dailyLimit
        )
          continue;
      }
      if (!target(owner, x.channel)?.available) continue;
      finish(owner, x.channel, x.id, 'sending');
      try {
        await imManager.sendMessage(x.channel, 'FinMate · ' + x.body);
        finish(owner, x.channel, x.id, 'sent');
        channelLog(owner, x.channel, x.body, true, '已提交至渠道');
      } catch {
        finish(owner, x.channel, x.id, 'unknown');
      }
    }
  } finally {
    working = false;
  }
}
