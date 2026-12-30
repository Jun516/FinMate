import { randomUUID } from 'node:crypto';
import { finmateDatabase } from '../folio/store.js';
export type Row = Record<string, any>;
let bound: ReturnType<typeof finmateDatabase> | undefined;
export function db() {
  const database = finmateDatabase();
  if (database !== bound) {
    database.exec(`CREATE TABLE IF NOT EXISTS fm_data(
   owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL,
   id TEXT NOT NULL, at INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(owner,kind,id)
  );
  CREATE INDEX IF NOT EXISTS fm_recent ON fm_data(owner,kind,at DESC);
  CREATE TABLE IF NOT EXISTS fm_notifications(
   owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL, channel TEXT NOT NULL, binding TEXT NOT NULL,
   kind TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, at INTEGER NOT NULL, changed INTEGER NOT NULL,
   PRIMARY KEY(owner,id,channel)
  );`);
    bound = database;
  }
  return database;
}
export function get<T = Row>(
  owner: string,
  kind: string,
  id = 'main',
): T | undefined {
  const r = db()
    .prepare('SELECT body FROM fm_data WHERE owner=? AND kind=? AND id=?')
    .get(owner, kind, id) as Row | undefined;
  return r ? JSON.parse(r.body) : undefined;
}
export function list(owner: string, kind: string, n = 50): Row[] {
  return db()
    .prepare(
      'SELECT body FROM fm_data WHERE owner=? AND kind=? ORDER BY at DESC LIMIT ?',
    )
    .all(owner, kind, n)
    .map((r) => JSON.parse((r as Row).body));
}
export function put(owner: string, kind: string, value: unknown, id = 'main') {
  db()
    .prepare(
      'INSERT INTO fm_data(owner,kind,id,at,body) VALUES(?,?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET body=excluded.body,at=excluded.at',
    )
    .run(owner, kind, id, Date.now(), JSON.stringify(value));
}
export function remove(owner: string, kind: string, id: string) {
  db()
    .prepare('DELETE FROM fm_data WHERE owner=? AND kind=? AND id=?')
    .run(owner, kind, id);
}
export function threadList(owner: string) {
  return db()
    .prepare(
      `SELECT id,json_extract(body,'$.title') AS title,json_extract(body,'$.at') AS at,
   COALESCE(json_extract(body,'$.pinned'),0) AS pinned FROM fm_data WHERE owner=? AND kind='thread'
   ORDER BY pinned DESC, at DESC LIMIT 100`,
    )
    .all(owner);
}
export function settings(owner: string) {
  return {
    watch: ['NVDA.US', 'AAPL.US', 'MSFT.US', 'VOO.US', 'QQQ.US'],
    dailyHour: 8,
    dailyMinute: 30,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    closeEnabled: false,
    closeHour: 17,
    closeMinute: 0,
    lossThreshold: 3,
    limit: 20,
    ...get<Row>(owner, 'settings'),
  } as Row;
}
export function channelLog(
  owner: string,
  jid: string,
  text: string,
  out: boolean,
  source: string,
  thread?: string,
) {
  const id = randomUUID();
  put(
    owner,
    'chat',
    { id, jid, text, out, source, thread, at: Date.now() },
    id,
  );
}
export function enabledOwner() {
  return (
    db()
      .prepare(
        "SELECT owner FROM fm_data WHERE kind='owner' AND id='main' LIMIT 1",
      )
      .get() as Row | undefined
  )?.owner as string | undefined;
}
export function enqueue(
  owner: string,
  id: string,
  kind: string,
  text: string,
  jid?: string,
) {
  for (const r of list(owner, 'route', 100)) {
    if ((jid && r.jid !== jid) || (!jid && !r[kind])) continue;
    db()
      .prepare(
        'INSERT OR IGNORE INTO fm_notifications VALUES(?,?,?,?,?,?,?,?,?)',
      )
      .run(
        owner,
        id,
        r.jid,
        r.binding,
        kind,
        text,
        'queued',
        Date.now(),
        Date.now(),
      );
  }
}
export function history(owner: string) {
  return db()
    .prepare(
      'SELECT id,channel,kind,status,at,changed FROM fm_notifications WHERE owner=? ORDER BY changed DESC LIMIT 50',
    )
    .all(owner) as Row[];
}
