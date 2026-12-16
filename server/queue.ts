import { createHash, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { parsePatch } from '../src/sync/patch'
import { atomic, target, type Policy } from './gate'

export interface Provider {
  call(path: string, method?: 'GET' | 'POST' | 'PUT', body?: unknown): Promise<Response>
}

class Retry extends Error {
  constructor(readonly until: number, readonly global = false) { super('Wiederholung') }
}
class Permanent extends Error {}

export async function checked(response: Response, now: number, attempts: number, optional = false) {
  if (response.status === 404 && optional) return null
  const headers = response.headers
  const body = await response.json().catch(() => undefined)
  const retry = Number(headers.get('retry-after')) * 1000
  const reset = Number(headers.get('x-ratelimit-reset')) * 1000
  if (response.status === 429 || (response.status === 403 && (retry || headers.get('x-ratelimit-remaining') === '0' ||
      /rate limit/i.test(body?.message ?? '')))) {
    const until = Math.max(now + retry, reset)
    throw new Retry(until > now ? until : now + 60_000 * 2 ** Math.min(attempts, 6), true)
  }
  if (response.status >= 500) throw new Retry(now + Math.min(3600_000, 5000 * 2 ** attempts))
  if (!response.ok) throw new Permanent()
  if (!body) throw new Error('Antwort fehlt')
  return body
}

interface Job {
  id: string; patch: string; attempts: number; state: string; step: string; pr: number | null
}

function claim(db: DatabaseSync, now: number, owner: string) {
  return atomic(db, () => {
    const acquired = db.prepare('UPDATE lock SET owner=?,expires=? WHERE id=1 AND expires<=? AND pause<=?')
      .run(owner, now + 90_000, now, now)
    if (!acquired.changes) return
    const job = db.prepare(`SELECT * FROM jobs WHERE state IN ('waiting','review') AND next<=?
      ORDER BY next,created LIMIT 1`).get(now) as unknown as Job | undefined
    if (!job) db.prepare("UPDATE lock SET owner='',expires=0").run()
    return job
  })
}

// Every request, including discovery, is serialized by the shared lease.
// Resource names derive only from a validated UUID in the admitted queue.
export async function processOne(db: DatabaseSync, policy: Policy,
  connect: (attempts: number) => Promise<Provider>) {
  if (!policy.enabled()) return
  const owner = randomUUID()
  const job = claim(db, policy.now(), owner)
  if (!job) return
  const renew = () => {
    if (!policy.enabled() || !db.prepare('UPDATE lock SET expires=? WHERE owner=? AND expires>? AND pause<=?')
      .run(policy.now() + 90_000, owner, policy.now(), policy.now()).changes) throw new Error('Sperre abgelaufen')
  }
  const checkpoint = (step: string) => {
    renew()
    db.prepare('UPDATE jobs SET step=? WHERE id=?').run(step, job.id)
  }
  try {
    const patch = parsePatch(JSON.parse(job.patch))
    if (patch.proposalId !== job.id) throw new Permanent()
    renew()
    const api = await connect(job.attempts)
    const request = async (path: string, method: 'GET' | 'POST' | 'PUT' = 'GET', body?: unknown, optional = false) => {
      renew()
      const response = await api.call('/repos/' + target + path, method, body)
      return checked(response, policy.now(), job.attempts, optional)
    }
    const branch = 'vorschlag/' + job.id
    const path = 'inbox/' + job.id + '.json'
    const repo = await request('')
    if (!repo.private || repo.full_name !== target || repo.default_branch !== 'main') throw new Permanent()
    const main = await request('/branches/main')
    if (!main.protected) throw new Permanent()
    const find = '/pulls?state=all&base=main&head=' + encodeURIComponent('dr-dimitri:' + branch)
    const existing = job.pr ? [await request('/pulls/' + job.pr)] : await request(find)
    if (!Array.isArray(existing) || existing.length > 1) throw new Permanent()
    let pr = existing[0]
    if (!pr) {
      const ref = await request('/git/ref/heads/' + branch, 'GET', undefined, true)
      if (!ref) await request('/git/refs', 'POST', { ref: 'refs/heads/' + branch, sha: main.commit.sha })
      checkpoint('branch')
      const file = await request('/contents/' + path + '?ref=' + encodeURIComponent(branch), 'GET', undefined, true)
      const content = Buffer.from(JSON.stringify(patch, null, 2) + '\n')
      const sha = createHash('sha1').update('blob ' + content.length + '\0').update(content).digest('hex')
      if (file && file.sha !== sha) throw new Permanent()
      if (!file) await request('/contents/' + path, 'PUT', { message: 'Aufgabenvorschlag zur Prüfung',
        branch, content: content.toString('base64') })
      checkpoint('file')
      const diff = await request('/compare/main...' + encodeURIComponent(branch))
      if (diff.files?.length !== 1 || diff.files[0].filename !== path || diff.files[0].status !== 'added' ||
          diff.files[0].sha !== sha || diff.ahead_by !== 1) throw new Permanent()
      const now = policy.now()
      atomic(db, () => {
        const recent = (start: number) => Number(db.prepare('SELECT count(*) n FROM openings WHERE at>? AND id<>?')
          .get(start, job.id)!.n)
        if (recent(now - 3600_000) >= policy.limits.hourly ||
            recent(now - 86400_000) >= Math.min(policy.limits.ci, policy.limits.daily)) throw new Retry(now + 60_000)
        db.prepare('INSERT OR REPLACE INTO openings VALUES(?,?)').run(job.id, now)
      })
      pr = await request('/pulls', 'POST', { title: 'Aufgabenvorschlag zur Prüfung', head: branch, base: 'main',
        draft: true, body: 'Bitte die einzelne JSON-Datei prüfen. Die Freigabe erfolgt separat.' })
    }
    if (!Number.isSafeInteger(pr.number) || pr.head?.ref !== branch || pr.base?.ref !== 'main' ||
        pr.head?.repo?.full_name !== target) throw new Permanent()
    const state = pr.state === 'closed' ? pr.merged_at ? 'merged' : 'rejected' : 'review'
    renew()
    db.prepare("UPDATE jobs SET step='pr',state=?,pr=?,next=?,attempts=0 WHERE id=?")
      .run(state, pr.number, policy.now() + 15 * 60_000, job.id)
  } catch (reason) {
    atomic(db, () => {
      if (!db.prepare('SELECT 1 FROM lock WHERE owner=?').get(owner)) return
      if (reason instanceof Permanent) {
        db.prepare("UPDATE jobs SET state='rejected' WHERE id=?").run(job.id)
        return
      }
      const next = reason instanceof Retry ? reason.until : policy.now() + Math.min(3600_000, 5000 * 2 ** job.attempts)
      if (reason instanceof Retry && reason.global) db.prepare('UPDATE lock SET pause=max(pause,?)').run(next)
      db.prepare('UPDATE jobs SET attempts=attempts+1,next=? WHERE id=?').run(next, job.id)
    })
  } finally {
    db.prepare("UPDATE lock SET owner='',expires=0 WHERE owner=?").run(owner)
  }
}
