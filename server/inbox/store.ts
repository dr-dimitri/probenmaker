import { hash, type Patch } from '../../src/sync/contract'

export interface Statement {
  bind(...args: (string | number | null | ArrayBuffer)[]): Statement
  first<T>(): Promise<T | null>
  all<T>(): Promise<{ results: T[] }>
}
export interface Database {
  prepare(sql: string): Statement
  batch(statements: Statement[]): Promise<{meta: {changes: number}}[]>
}

export class Denied extends Error {
  constructor(readonly status: number) { super('Anfrage abgelehnt') }
}

const hour = 3600_000
const day = 24 * hour
const daily = 40
const hourly = 12

export async function throttle(db: Database, origin: string, now: number) {
  const minute = Math.floor(now / 60_000)
  const [, local, global] = await db.batch([
    db.prepare('DELETE FROM attempts WHERE minute<?').bind(minute),
    ...[origin, '*'].map(key => db.prepare(`INSERT INTO attempts VALUES(?,?,1)
      ON CONFLICT(origin,minute) DO UPDATE SET count=count+1 WHERE count<?`)
      .bind(key, minute, key === '*' ? 400 : 80)),
  ])
  if (!local.meta.changes || !global.meta.changes) throw new Denied(429)
}

export async function status(db: Database, id: string, secret: string, digest?: string) {
  const row = await db.prepare(`SELECT jobs.id, jobs.state, tickets.digest FROM tickets
    JOIN jobs ON jobs.id=tickets.job WHERE tickets.id=? AND tickets.secret=?`)
    .bind(id, secret).first<{ id: string; state: string; digest: string }>()
  if (row && digest !== undefined && digest !== row.digest) throw new Denied(409)
  return row ? { id: row.id, state: row.state } : undefined
}

// D1 batch is one SQLite transaction. The first conditional insert reserves
// capacity for the whole transaction, even when two isolates race on one ID.
export async function admit(db: Database, patch: Patch, payload: Uint8Array, origin: string,
  secret: string, proof: string, now: number) {
  const { proposalId: id, taskId, create, changes } = patch
  const digest = hash(patch)
  const identity = hash({ taskId, create, changes: [...changes].sort((a, b) => a.path < b.path ? -1 : 1) })
  const before = now - hour
  const statements = [
    db.prepare('UPDATE tickets SET origin=NULL,task=NULL WHERE created<=? AND origin IS NOT NULL').bind(before),
    db.prepare(`INSERT OR IGNORE INTO tickets(id,job,secret,digest,proof,origin,task,created)
      SELECT ?,coalesce((SELECT id FROM jobs WHERE digest=?),?),?,?,?,?,?,?
      WHERE (SELECT count(*) FROM tickets WHERE origin=? AND created>?) < 20
        AND (SELECT count(*) FROM tickets WHERE task=? AND created>?) < 10
        AND (SELECT count(*) FROM tickets WHERE created>?) < 120
        AND (EXISTS (SELECT 1 FROM jobs WHERE digest=?) OR (
          (SELECT count(*) FROM jobs WHERE state='waiting') < 20 AND
          (SELECT count(*) FROM jobs WHERE created>?) < ? AND
          (SELECT count(*) FROM jobs WHERE created>?) < ?))`)
      .bind(id, identity, id, secret, digest, proof, origin, taskId, now, origin, before, taskId, before,
        before, identity, before, hourly, now - day, daily),
    db.prepare(`INSERT OR IGNORE INTO jobs(id,digest,created,updated)
      SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM tickets WHERE id=? AND job=? AND proof=?)`)
      .bind(id, identity, now, now, id, id, proof),
  ]
  // A D1 row is limited to 2 MB. Split bytes, preserving UTF-8 boundaries on reassembly.
  const part = 768 * 1024
  for (let i = 0; i < payload.length; i += part) {
    statements.push(db.prepare(`INSERT OR IGNORE INTO parts
      SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM jobs JOIN tickets ON jobs.id=tickets.id
        WHERE jobs.id=? AND tickets.proof=? AND jobs.state='waiting')`)
      .bind(id, i / part, Uint8Array.from(payload.subarray(i, i + part)).buffer, id, proof))
  }
  const result = await db.batch(statements)
  const row = await status(db, id, secret, digest)
  if (!row) {
    if (await db.prepare('SELECT 1 FROM tickets WHERE id=?').bind(id).first()) throw new Denied(409)
    if (await db.prepare('SELECT 1 FROM tickets WHERE proof=?').bind(proof).first()) throw new Denied(403)
    throw new Denied(429)
  }
  if (result[2].meta.changes) {
    const used = await db.prepare('SELECT count(*) n FROM jobs WHERE created>?').bind(now - day).first<{n: number}>()
    if (used && used.n >= daily * .8) console.warn('Mindestens 80 Prozent des Tageslimits erreicht')
  }
  return row
}

export async function pending(db: Database, now: number) {
  await db.batch([
    db.prepare('UPDATE tickets SET origin=NULL,task=NULL WHERE created<=? AND origin IS NOT NULL').bind(now - hour),
    db.prepare(`DELETE FROM tickets WHERE job IN (SELECT id FROM jobs
      WHERE state IN ('merged','rejected') AND updated<?)`).bind(now - 90 * day),
    db.prepare("DELETE FROM jobs WHERE state IN ('merged','rejected') AND updated<?").bind(now - 90 * day),
  ])
  return (await db.prepare(`SELECT id,state,pr FROM jobs WHERE state='waiting'
    ORDER BY created ASC LIMIT 20`).all()).results
}

export async function reserveOpening(db: Database, id: string, now: number) {
  const [reservation] = await db.batch([db.prepare(`UPDATE jobs SET opened=? WHERE id=? AND state='waiting'
    AND (SELECT count(*) FROM jobs WHERE opened>? AND id<>?) < ?
    AND (SELECT count(*) FROM jobs WHERE opened>? AND id<>?) < ?`)
    .bind(now, id, now - hour, id, hourly, now - day, id, daily)])
  if (!reservation.meta.changes) throw new Denied(429)
}

export async function finish(db: Database, id: string, state: 'review' | 'merged' | 'rejected',
  pr: number | null, now: number) {
  const [updated] = await db.batch([
    db.prepare(`UPDATE jobs SET state=?, pr=?, updated=? WHERE id=? AND state IN ('waiting','review')
      AND (pr IS NULL OR pr=?)`).bind(state, pr, now, id, pr),
    db.prepare(`DELETE FROM parts WHERE job=? AND EXISTS
      (SELECT 1 FROM jobs WHERE id=? AND state<>'waiting')`).bind(id, id),
  ])
  if (!updated.meta.changes) {
    // A lost response after a durable decision must not block issue closure.
    const same = await db.prepare('SELECT 1 FROM jobs WHERE id=? AND state=? AND pr IS ?')
      .bind(id, state, pr).first()
    if (!same) throw new Denied(409)
  }
}
