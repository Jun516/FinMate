import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { ActionRequest, Packet, Projection } from './protocol.js';

interface Database {
  exec(sql: string): void;
  prepare(sql:string): {
    get(...params:unknown[]):unknown;
    all(...params:unknown[]):unknown[];
    run(...params:unknown[]):{ changes:number };
  };
  transaction<T>(fn:()=>T):()=>T;
}
let database: Database | null = null;
export function finmateDatabase() { return db() }
function db() {
  if (!database) throw new Error('FinMate storage is offline');
  return database;
}
export function bindFolioDatabase(value: Database | null) {
  database = value;
  if (!value) return;
  value.exec(`
    CREATE TABLE IF NOT EXISTS folio_codes (
      owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      workspace TEXT NOT NULL, binding TEXT NOT NULL, digest TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS folio_links (
      owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      workspace TEXT NOT NULL, binding TEXT NOT NULL, token_hash TEXT UNIQUE NOT NULL,
      mcp_hash TEXT UNIQUE, paired_at INTEGER NOT NULL, synced_at INTEGER,
      projection TEXT, route TEXT, route_binding TEXT
    );
    CREATE TABLE IF NOT EXISTS folio_notifications (
      owner TEXT NOT NULL REFERENCES folio_links(owner) ON DELETE CASCADE,
      id TEXT NOT NULL, subject_id TEXT NOT NULL, kind TEXT NOT NULL,
      created_at INTEGER NOT NULL, status TEXT NOT NULL, sent_at INTEGER, attempted_at INTEGER,
      PRIMARY KEY(owner,id)
    );
    CREATE INDEX IF NOT EXISTS folio_delivery_queue ON folio_notifications(status,created_at);
    CREATE TABLE IF NOT EXISTS folio_actions (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES folio_links(owner) ON DELETE CASCADE,
      review_id TEXT NOT NULL, revision INTEGER NOT NULL, kind TEXT NOT NULL, due_at INTEGER,
      created_at INTEGER NOT NULL, status TEXT NOT NULL, resolved_at INTEGER, wake_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS folio_actions_pending ON folio_actions(owner,status,created_at);
    CREATE INDEX IF NOT EXISTS folio_actions_due ON folio_actions(wake_at);
  `);
  // Do not re-send a message whose provider may have received it before a crash.
  value.prepare("UPDATE folio_notifications SET status='uncertain' WHERE status='sending'").run();
}
export interface Link {
  owner: string;
  workspace: string;
  binding: string;
  paired_at: number;
  synced_at: number | null;
  projection: string | null;
  token_hash: string;
  mcp_hash: string | null;
  route: string | null;
  route_binding: string | null;
}
export interface PairRequest { owner: string; workspace: string; binding:string }
export interface Notice {
  id:string; subjectId:string; kind:'review'|'research'|'weekly'|'reminder';
  status:'inbox'|'pending'|'sending'|'sent'|'uncertain'|'cancelled';
  createdAt:number; sentAt:number|null;
}
export interface Action {
  id:string; kind:ActionRequest['kind']; reviewId:string; revision:number;
  until:number|null; status:'pending'|'ok'|'stale'; createdAt:number; resolvedAt:number|null;
}
const hash = (s:string) => createHash('sha256').update(s).digest('hex');
export function getLink(owner:string) {
  return db().prepare('SELECT * FROM folio_links WHERE owner=?').get(owner) as Link | undefined;
}
export function byToken(token:string, type:'desktop'|'mcp') {
  if (!/^[a-f0-9]{64}$/.test(token)) return;
  const sql = type === 'desktop' ? 'SELECT * FROM folio_links WHERE token_hash=?' :
    'SELECT * FROM folio_links WHERE mcp_hash=?';
  return db().prepare(sql).get(hash(token)) as Link | undefined;
}
export function snapshot(link:Link):Projection | undefined {
  return link.projection ? JSON.parse(link.projection) as Projection : undefined;
}
export function newCode(owner:string, workspace:string, binding:string) {
  const code = randomBytes(8).toString('hex').toUpperCase();
  const expires = Date.now() + 300000;
  db().prepare('INSERT OR REPLACE INTO folio_codes (owner,workspace,binding,digest,expires) VALUES(?,?,?,?,?)')
    .run(owner,workspace,binding,hash(code),expires);
  return { code, expires };
}
export function cancelCode(owner:string) {
  db().prepare('DELETE FROM folio_codes WHERE owner=?').run(owner);
}
export function redeem(code:string, authorize:(pair:PairRequest)=>boolean) {
  return db().transaction(() => {
    const pair = db().prepare('SELECT owner,workspace,binding FROM folio_codes WHERE digest=? AND expires>?')
      .get(hash(code),Date.now()) as PairRequest|undefined;
    if (!pair || !authorize(pair) || getLink(pair.owner)) return;
    const token = randomBytes(32).toString('hex');
    db().prepare('DELETE FROM folio_codes WHERE owner=?').run(pair.owner);
    db().prepare('INSERT INTO folio_links(owner,workspace,binding,token_hash,paired_at) VALUES(?,?,?,?,?)')
      .run(pair.owner,pair.workspace,pair.binding,hash(token),Date.now());
    return { pair, token };
  })();
}
export function unlink(owner:string) {
  db().transaction(() => {
    for (const table of ['folio_codes','folio_actions','folio_notifications','folio_links']) {
      db().prepare('DELETE FROM ' + table + ' WHERE owner=?').run(owner);
    }
  })();
}
export function setMcp(owner:string, enabled:boolean) {
  const token = enabled ? randomBytes(32).toString('hex') : null;
  db().prepare('UPDATE folio_links SET mcp_hash=? WHERE owner=?').run(token ? hash(token) : null, owner);
  return token;
}
export function configureRoute(owner:string, jid:string|null, binding:string|null) {
  db().transaction(() => {
    // A new destination never inherits queued messages intended for the previous one.
    db().prepare("UPDATE folio_notifications SET status='inbox' WHERE owner=? AND status='pending'").run(owner);
    db().prepare('UPDATE folio_links SET route=?,route_binding=? WHERE owner=?').run(jid,binding,owner);
  })();
}
export function suspend(owner:string) {
  db().transaction(() => {
    db().prepare('UPDATE folio_links SET projection=NULL,mcp_hash=NULL,synced_at=NULL WHERE owner=?').run(owner);
    db().prepare("UPDATE folio_notifications SET status='cancelled' WHERE owner=? AND status='pending'").run(owner);
    db().prepare(`UPDATE folio_actions SET status=CASE WHEN status='pending' THEN 'stale' ELSE status END,
      resolved_at=COALESCE(resolved_at,?),wake_at=NULL WHERE owner=?`).run(Date.now(),owner);
  })();
}
const actionColumns = `SELECT id,kind,review_id as reviewId,revision,due_at as until_time,
  status,created_at as createdAt,resolved_at as resolvedAt FROM folio_actions`;
function actions(owner:string, onlyPending=false) {
  const rows = db().prepare(actionColumns + (onlyPending
    ? " WHERE owner=? AND status='pending' ORDER BY created_at,rowid LIMIT 50"
    : " WHERE owner=? ORDER BY (status='pending') DESC,created_at DESC,rowid DESC LIMIT 100"))
    .all(owner) as (Omit<Action,'until'> & { until_time:number|null })[];
  return rows.map(({until_time,...row}):Action => ({ ...row, until:until_time }));
}
export function inbox(owner:string) {
  return {
    actions: actions(owner),
    notices: db().prepare(`SELECT id,subject_id as subjectId,kind,status,created_at as createdAt,sent_at as sentAt
      FROM folio_notifications WHERE owner=? AND status!='cancelled' ORDER BY created_at DESC LIMIT 80`)
      .all(owner) as Notice[],
  };
}
export function requestAction(link: Link, input:ActionRequest) {
  return db().transaction(() => {
    const { owner } = link;
    const review = snapshot(link)?.reviews.find(r => r.id === input.reviewId && r.revision === input.revision);
    if (!review || (review.state !== 'open' && review.state !== 'later')) return false;
    if (input.kind === 'question' && review.evidenceRequested) return false;
    const now = Date.now();
    const until = input.hours ? now + input.hours * 3600000 : null;
    const pending = actions(owner,true);
    if (pending.length >= 50 || pending.some(x => x.reviewId === review.id &&
      (x.kind === input.kind || x.kind === 'defer' || x.kind === 'dismiss'))) return false;
    if (input.kind === 'read') {
      db().prepare(`UPDATE folio_notifications SET status='inbox'
        WHERE owner=? AND subject_id=? AND status='pending' AND kind IN ('review','reminder')`).run(owner,review.id);
    }
    if (input.kind === 'defer' || input.kind === 'dismiss') {
      db().prepare('UPDATE folio_actions SET wake_at=NULL WHERE owner=? AND review_id=?').run(owner,review.id);
      db().prepare("UPDATE folio_notifications SET status='cancelled' WHERE owner=? AND subject_id=? AND status='pending'")
        .run(owner,review.id);
    }
    db().prepare(`INSERT INTO folio_actions(id,owner,review_id,revision,kind,due_at,created_at,status,wake_at)
      VALUES(?,?,?,?,?,?,?,'pending',?)`).run(randomUUID(),owner,review.id,review.revision,input.kind,until,now,until);
    return true;
  })();
}
function insertNotice(link: Link, id:string, subject:string, kind:string, created:number) {
  db().prepare(`INSERT OR IGNORE INTO folio_notifications(owner,id,subject_id,kind,created_at,status)
    VALUES(?,?,?,?,?,?)`).run(link.owner,id,subject,kind,created,link.route ? 'pending' : 'inbox');
}
export function exchange(link:Link, packet:Packet) {
  return db().transaction(() => {
    const { notices, receipts, ...view } = packet;
    const owner = link.owner;
    const now = Date.now();
    const live = new Map(view.reviews.filter(r => r.state === 'open' || r.state === 'later').map(r => [r.id, r]));
    db().prepare(`UPDATE folio_links SET projection=?, synced_at=?,
      mcp_hash=CASE WHEN ?=1 THEN mcp_hash ELSE NULL END WHERE owner=?`)
      .run(JSON.stringify(view),now,view.analysis ? 1 : 0,owner);
    for (const receipt of receipts) {
      db().prepare(`UPDATE folio_actions SET status=?,resolved_at=?,wake_at=CASE WHEN ?='ok' THEN wake_at ELSE NULL END
        WHERE id=? AND owner=? AND status='pending'`).run(receipt.result,now,receipt.result,receipt.id,owner);
    }
    // Mirror desktop-origin snoozes too. An acknowledgement can race the due date,
    // so both processes derive the same reminder identity from the reopened revision.
    for (const r of live.values()) {
      if (r.state !== 'later' || !r.dueAt || r.revision < 2) continue;
      const existing = db().prepare(`SELECT id FROM folio_actions WHERE owner=? AND review_id=?
        AND revision=? AND kind='defer' AND due_at=? AND status!='stale' LIMIT 1`)
        .get(owner,r.id,r.revision-1,r.dueAt);
      if (existing) continue;
      const id = 'local-' + hash(JSON.stringify([owner,r.id,r.revision,r.dueAt])).slice(0,40);
      db().prepare(`INSERT OR IGNORE INTO folio_actions(id,owner,review_id,revision,kind,due_at,created_at,status,wake_at,resolved_at)
        VALUES(?,?,?,?,'defer',?,?,'ok',?,?)`).run(id,owner,r.id,r.revision-1,r.dueAt,now,r.dueAt,now);
    }
    const scheduled = db().prepare(`SELECT id,review_id,revision,due_at,status FROM folio_actions
      WHERE owner=? AND wake_at IS NOT NULL`).all(owner) as {
        id:string; review_id:string; revision:number; due_at:number; status:string;
      }[];
    for (const row of scheduled) {
      const r = live.get(row.review_id);
      // Preserve a wake-up when the desktop already reopened the item on its own timer.
      if (r && ((row.status === 'pending' && r.revision === row.revision) ||
        (r.state === 'later' && r.dueAt === row.due_at && r.revision === row.revision+1) ||
        (r.state === 'open' && now >= row.due_at && r.revision <= row.revision+2))) continue;
      db().prepare('UPDATE folio_actions SET wake_at=NULL WHERE id=? AND owner=?').run(row.id,owner);
    }
    for (const n of notices) {
      if (n.kind === 'weekly' || live.get(n.subjectId)?.state === 'open') {
        insertNotice(link,n.id,n.subjectId,n.kind,n.createdAt);
      }
    }
    const pending = actions(owner,true);
    const blocked = new Set(pending.filter(a => a.kind === 'dismiss' || (a.kind === 'defer' && a.until! > now)).map(a => a.reviewId));
    const queue = db().prepare("SELECT id,subject_id,kind FROM folio_notifications WHERE owner=? AND status='pending' AND kind!='weekly'")
      .all(owner) as { id:string; subject_id:string; kind:Notice['kind'] }[];
    for (const n of queue) {
      const review = live.get(n.subject_id);
      if (!review || blocked.has(n.subject_id) || (review.state === 'later' && (review.dueAt ?? Infinity) > now)) {
        db().prepare("UPDATE folio_notifications SET status='cancelled' WHERE owner=? AND id=?").run(owner,n.id);
      } else if (n.kind !== 'research' && review.seenAt && review.seenAt >= (review.dueAt ?? review.openedAt)) {
        // A desktop read can arrive while private-message dispatch is still quiet.
        db().prepare("UPDATE folio_notifications SET status='inbox' WHERE owner=? AND id=?").run(owner,n.id);
      }
    }
    return {
      accepted: notices.map(n => n.id),
      actions: pending.map(({id,kind,reviewId,revision,until}) => ({ id,kind,reviewId,revision,until:until ?? undefined })),
    };
  })();
}
export function wakeDue(now:number) {
  db().transaction(() => {
    db().prepare('DELETE FROM folio_codes WHERE expires<=?').run(now);
    const rows = db().prepare(`SELECT id,owner,review_id,revision FROM folio_actions
      WHERE wake_at<=? AND status!='stale' ORDER BY wake_at LIMIT 200`)
      .all(now) as {id:string;owner:string;review_id:string;revision:number}[];
    for (const row of rows) {
      const link = getLink(row.owner);
      if (!link) continue;
      const r = snapshot(link)?.reviews.find(x => x.id === row.review_id);
      if (r && (r.state === 'later' || (r.state === 'open' && !(r.seenAt && r.revision >= row.revision + 2)))) {
        const noticeId = hash(JSON.stringify(['reminder',row.review_id,row.revision+2])).slice(0,32);
        insertNotice(link,noticeId,row.review_id,'reminder',now);
      }
      db().prepare('UPDATE folio_actions SET wake_at=NULL WHERE id=?').run(row.id);
    }
    db().prepare("UPDATE folio_notifications SET status='inbox' WHERE status='pending' AND created_at<?").run(now-7*86400000);
    db().prepare('DELETE FROM folio_actions WHERE resolved_at<? AND wake_at IS NULL').run(now-90*86400000);
  })();
}
export function routesWaiting() {
  return db().prepare(`SELECT DISTINCT owner FROM folio_notifications WHERE status='pending'`)
    .all() as {owner:string}[];
}
export function takeNotice(link:Link, now:number) {
  const policy = snapshot(link)?.policy;
  if (!policy || !link.route || policy.limit === 0) return;
  const fmt = new Intl.DateTimeFormat('sv-SE',{timeZone:policy.timezone,year:'numeric',month:'2-digit',day:'2-digit'});
  const hour = Number(new Intl.DateTimeFormat('en-GB',{timeZone:policy.timezone,hour:'2-digit',hourCycle:'h23'}).format(now));
  const { quietFrom:a, quietTo:b } = policy;
  if (a !== b && (a < b ? hour >= a && hour < b : hour >= a || hour < b)) return;
  return db().transaction(() => {
    const attempts = db().prepare(`SELECT attempted_at FROM folio_notifications WHERE owner=? AND attempted_at>=?`)
      .all(link.owner,now-2*86400000) as { attempted_at:number }[];
    if (attempts.filter(row => fmt.format(row.attempted_at) === fmt.format(now)).length >= policy.limit) return;
    const notice = db().prepare(`SELECT id,kind FROM folio_notifications
      WHERE owner=? AND status='pending' ORDER BY created_at,rowid LIMIT 1`).get(link.owner) as Pick<Notice,'id'|'kind'>|undefined;
    if (notice && db().prepare(`UPDATE folio_notifications SET status='sending', attempted_at=?
      WHERE owner=? AND id=? AND status='pending'`).run(now,link.owner,notice.id).changes === 1) return notice;
  })();
}
export function recordDelivery(link:Link, id:string, sent:boolean) {
  db().prepare(`UPDATE folio_notifications SET status=?,sent_at=? WHERE owner=? AND id=? AND status='sending'
    AND EXISTS (SELECT 1 FROM folio_links WHERE owner=? AND token_hash=?)`)
    .run(sent ? 'sent' : 'uncertain',sent ? Date.now() : null,link.owner,id,link.owner,link.token_hash);
}
