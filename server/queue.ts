import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { parsePatch } from '../src/sync/patch'
import { atomic, target, type Policy } from './gate'
import { checked, draft, Permanent, Retry, type Provider } from './draft'
export { checked, type Provider } from './draft'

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
    const repo = await request('')
    if (!repo.private || repo.full_name !== target || repo.default_branch !== 'main') throw new Permanent()
    const main = await request('/branches/main')
    if (!main.protected) throw new Permanent()
    const result = await draft(target, main.commit.sha, job, patch, request, () => {
      const now = policy.now()
      atomic(db, () => {
        const recent = (start: number) => Number(db.prepare('SELECT count(*) n FROM openings WHERE at>? AND id<>?')
          .get(start, job.id)!.n)
        if (recent(now - 3600_000) >= policy.limits.hourly ||
            recent(now - 86400_000) >= Math.min(policy.limits.ci, policy.limits.daily)) throw new Retry(now + 60_000)
        db.prepare('INSERT OR REPLACE INTO openings VALUES(?,?)').run(job.id, now)
      })
    }, checkpoint)
    renew()
    db.prepare("UPDATE jobs SET step='pr',state=?,pr=?,next=?,attempts=0 WHERE id=?")
      .run(result.state, result.pr, policy.now() + 15 * 60_000, job.id)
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
