import { createHmac } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { hash, sha, type Patch } from '../src/sync/contract'
import { parsePatch, patchLimit, type ReviewState } from '../src/sync/patch'
import { inspect } from './validation'

const hour = 3600_000
export const limits = { origin: 20, task: 10, hourly: 12, daily: 40, ci: 40, queue: 20 }
export const target = 'dr-dimitri/probenmaker-redaktion'
export interface Challenge { success: boolean; hostname: string; action: string; challenge_ts: string }
export interface Policy {
  enabled: () => boolean
  now: () => number
  hostname: string
  salt: string
  verify: (token: string) => Promise<Challenge>
  state: () => ReviewState
  limits: typeof limits
  warn: (percent: number) => void
}

export function database(path: string) {
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL, patch TEXT NOT NULL, created INTEGER NOT NULL,
      state TEXT NOT NULL DEFAULT 'waiting', step TEXT NOT NULL DEFAULT 'start', pr INTEGER,
      attempts INTEGER NOT NULL DEFAULT 0, next INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS tickets (
      id TEXT PRIMARY KEY, job TEXT NOT NULL REFERENCES jobs(id), secret TEXT NOT NULL, digest TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS openings (id TEXT PRIMARY KEY, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS attempts (origin TEXT, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS proofs (proof TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS uses (origin TEXT, task TEXT, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS lock (id INTEGER PRIMARY KEY, owner TEXT, expires INTEGER, pause INTEGER);
    INSERT OR IGNORE INTO lock VALUES (1, '', 0, 0);
  `)
  return db
}

export function atomic<T>(db: DatabaseSync, callback: () => T) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = callback()
    db.exec('COMMIT')
    return result
  } catch (reason) {
    db.exec('ROLLBACK')
    throw reason
  }
}

class Failure extends Error {
  constructor(readonly status: number, readonly retry = 0) { super('Einreichung abgewiesen') }
}

async function body(request: Request) {
  if (!request.body || Number(request.headers.get('Content-Length')) > patchLimit) throw new Failure(413)
  const reader = request.body.getReader()
  const data = []
  let length = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.length
    if (length > patchLimit) {
      await reader.cancel()
      throw new Failure(413)
    }
    data.push(value)
  }
  return Buffer.concat(data)
}

const headers = { 'Cache-Control': 'no-store' }
function status(db: DatabaseSync, id: string, secret: string) {
  const row = db.prepare(`SELECT jobs.id, jobs.state, tickets.digest FROM tickets JOIN jobs ON tickets.job=jobs.id
    WHERE tickets.id=? AND tickets.secret=?`).get(id, secret)
  if (row) return { id: row.id, state: row.state, digest: row.digest }
}

function sameJob(db: DatabaseSync, patch: Patch, secret: string) {
  const existing = status(db, patch.proposalId, secret)
  if (existing && existing.digest === hash(patch)) return existing
  if (db.prepare('SELECT 1 FROM tickets WHERE id=?').get(patch.proposalId)) throw new Failure(409)
}

function reserve(db: DatabaseSync, policy: Policy, address: string, patch: Patch, secret: string, proof: string) {
  const now = policy.now()
  if (!policy.enabled()) throw new Failure(503)
  const known = sameJob(db, patch, secret)
  if (known) return known
  db.prepare('DELETE FROM proofs WHERE expires<=?').run(now)
  db.prepare('DELETE FROM uses WHERE at<=?').run(now - hour)
  if (db.prepare('SELECT 1 FROM proofs WHERE proof=?').get(proof)) throw new Failure(403)
  const { taskId, create, changes, proposalId } = patch
  const digest = hash({ taskId, create, changes: [...changes].sort((a, b) => a.path < b.path ? -1 : 1) })
  const job = db.prepare('SELECT id FROM jobs WHERE digest=?').get(digest)
  const origin = createHmac('sha256', policy.salt).update(address).digest('hex')
  const count = (query: string, value: string | number) => Number(db.prepare(query).get(value)?.n)
  const limits = policy.limits
  if (count('SELECT count(*) n FROM uses WHERE origin=?', origin) >= limits.origin ||
      count('SELECT count(*) n FROM uses WHERE task=?', taskId) >= limits.task) throw new Failure(429, 60)
  if (!job) {
    const daily = count('SELECT count(*) n FROM jobs WHERE created>?', now - 24 * hour)
    const cap = Math.min(limits.ci, limits.daily)
    if (daily >= cap || count('SELECT count(*) n FROM jobs WHERE created>?', now - hour) >= limits.hourly ||
        count('SELECT count(*) n FROM jobs WHERE state=?', 'waiting') >= limits.queue) throw new Failure(429, 60)
    if (daily + 1 >= .8 * cap) policy.warn(Math.floor((daily + 1) * 100 / cap))
    db.prepare('INSERT INTO jobs(id,digest,patch,created) VALUES(?,?,?,?)')
      .run(proposalId, digest, JSON.stringify(patch), now)
  }
  db.prepare('INSERT INTO proofs VALUES(?,?)').run(proof, now + 300_000)
  db.prepare('INSERT INTO uses VALUES(?,?,?)').run(origin, taskId, now)
  db.prepare('INSERT INTO tickets VALUES(?,?,?,?)').run(proposalId, job?.id ?? proposalId, secret, hash(patch))
  return status(db, proposalId, secret)!
}

// The caller supplies the peer address from a trusted transport. No request
// field controls the repository, ref, filename, message or workflow.
export async function handle(db: DatabaseSync, policy: Policy, request: Request, address: string) {
  try {
    if (!address || !policy.salt || !policy.hostname) throw new Failure(503)
    const secret = sha.safeParse(request.headers.get('X-Status-Secret'))
    if (!secret.success) throw new Failure(400)
    const key = hash(secret.data)
    const url = new URL(request.url)
    if (request.method === 'GET') {
      const match = /^\/api\/status\/([0-9a-f-]{36})$/.exec(url.pathname)
      const row = match && status(db, match[1], key)
      if (!row) throw new Failure(404)
      return Response.json({ id: row.id, state: row.state }, { headers })
    }
    if (!policy.enabled()) throw new Failure(503, 60)
    if (request.method !== 'POST' || url.pathname !== '/api/proposals' ||
        request.headers.get('Content-Type') !== 'application/json') throw new Failure(400)
    // Bound even rejected attempts before allocating the body or invoking the bot provider.
    atomic(db, () => {
      const now = policy.now()
      const origin = createHmac('sha256', policy.salt).update(address).digest('hex')
      db.prepare('DELETE FROM attempts WHERE at<=?').run(now - 60_000)
      const n = db.prepare('SELECT count(*) n FROM attempts WHERE origin=?').get(origin)!.n
      if (Number(n) >= 80) throw new Failure(429, 60)
      db.prepare('INSERT INTO attempts VALUES(?,?)').run(origin, now)
    })
    const data = await body(request)
    let patch: Patch
    try { patch = parsePatch(JSON.parse(data.toString('utf8'))) }
    catch { throw new Failure(400) }
    const known = sameJob(db, patch, key)
    if (known) return Response.json({ id: known.id, state: known.state }, { headers })
    const token = z.string().min(1).max(2048).safeParse(request.headers.get('X-Turnstile'))
    if (!token.success) throw new Failure(403)
    const proof = await policy.verify(token.data)
    const age = policy.now() - Date.parse(proof.challenge_ts)
    if (proof.success !== true || proof.hostname !== policy.hostname || proof.action !== 'proposal' ||
      !Number.isFinite(age) || age < 0 || age >= 300_000) throw new Failure(403)
    const state = policy.state()
    try { await inspect(state, data) } catch { throw new Failure(400) }
    const row = atomic(db, () => reserve(db, policy, address, patch, key, hash(token.data)))
    return Response.json({ id: row.id, state: row.state }, { headers, status: 202 })
  } catch (reason) {
    const failure = reason instanceof Failure ? reason : new Failure(503, 60)
    return new Response(null, { status: failure.status,
      headers: failure.retry ? { ...headers, 'Retry-After': String(failure.retry) } : headers })
  }
}
