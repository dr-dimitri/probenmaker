import { createHash } from 'node:crypto'
import type { Patch } from '../src/sync/contract'
import { z } from 'zod'

export interface Provider {
  call(path: string, method?: 'GET' | 'POST' | 'PUT', body?: unknown): Promise<Response>
}

export class Retry extends Error {
  constructor(readonly until: number, readonly global = false) { super('Wiederholung') }
}
export class Permanent extends Error {}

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

export type GitHubCall = (path: string, method?: 'GET' | 'POST' | 'PUT', body?: unknown, optional?: boolean) => Promise<any>

// The repository, base, title and filenames are never taken from submitted data.
// An earlier attempt is looked up before creating a branch, file or PR.
export async function draft(target: 'dr-dimitri/probenmaker-redaktion',
  head: string, job: { id: string; pr: number | null }, patch: Patch | undefined, request: GitHubCall,
  reserve: () => void | Promise<void>, checkpoint: (step: string) => void = () => {}) {
  if (!z.uuidv4().safeParse(job.id).success) throw new Permanent()
  const branch = 'vorschlag/' + job.id
  const find = '/pulls?state=all&base=main&head=' + encodeURIComponent('dr-dimitri:' + branch)
  const existing = job.pr ? [await request('/pulls/' + job.pr)] : await request(find)
  if (!Array.isArray(existing) || existing.length > 1) throw new Permanent()
  let pr = existing[0]
  if (!pr) {
    if (!patch || patch.proposalId !== job.id) throw new Permanent()
    await storeFile(head, patch, request, checkpoint)
    await reserve()
    pr = await request('/pulls', 'POST', { title: 'Aufgabenvorschlag zur Prüfung', head: branch, base: 'main',
      draft: true, body: 'Bitte die einzelne JSON-Datei prüfen. Die Freigabe erfolgt separat.' })
  }
  if (!Number.isSafeInteger(pr.number) || pr.head?.ref !== branch || pr.base?.ref !== 'main' ||
      pr.head?.repo?.full_name !== target) throw new Permanent()
  const state = pr.state === 'closed' ? pr.merged_at ? 'merged' : 'rejected' : 'review'
  return { state, pr: pr.number as number }
}

export async function storeFile(head: string, patch: Patch, request: GitHubCall, checkpoint: (step: string) => void = () => {}) {
  const id = z.uuidv4().parse(patch.proposalId)
  const branch = 'vorschlag/' + id
  const path = 'inbox/' + id + '.json'
  const ref = await request('/git/ref/heads/' + branch, 'GET', undefined, true)
  if (!ref) await request('/git/refs', 'POST', { ref: 'refs/heads/' + branch, sha: head })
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
  return { branch, path, sha }
}
