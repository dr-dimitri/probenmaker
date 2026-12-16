import { z } from 'zod'
import { checked, storeFile, type GitHubCall, Retry } from '../draft'
import { inspect } from '../validation'
import { filename, maxFile, verifyFile, verifyManifest } from '../../src/sync/manifest'
import { inbox } from '../../src/sync/inbox'
import { patchLimit } from '../../src/sync/patch'
import type { Patch, Release } from '../../src/sync/contract'
import publicKeys from '../../src/sync/public-keys.json' with { type: 'json' }
import { signedRequest } from './auth'

export const mailbox = 'dr-dimitri/probenmaker-eingang'
export const mailboxId = 1499582675
const jobs = z.array(z.strictObject({
  id: z.uuidv4(), state: z.enum(['waiting', 'review']), pr: z.int().positive().nullable(),
}).refine(row => (row.state === 'waiting') === (row.pr === null))).max(20)

export async function publishedPool() {
  const root = 'https://raw.githubusercontent.com/dr-dimitri/probenmaker-pool/main/'
  const read = async (path: string, limit: number) => {
    const response = await fetch(root + path, { redirect: 'error', signal: AbortSignal.timeout(20_000) })
    if (!response.ok || Number(response.headers.get('Content-Length')) > limit) throw new Error('Daten fehlen')
    const data = new Uint8Array(await response.arrayBuffer())
    if (data.length > limit) throw new Error('Datei zu groß')
    return data
  }
  const header = await verifyManifest(JSON.parse(new TextDecoder().decode(await read('manifest.json', 65536))), publicKeys)
  return verifyFile(await read(filename(header.full), maxFile), header.full, true)
}

export function connections(key: CryptoKey, token: string) {
  const service = async (path: string, method = 'POST', body = '') => {
    const result = await fetch(await signedRequest(key, method, inbox + '/internal/' + path, body))
    if (!result.ok) {
      console.error('Eingangsstufe Dienst, Statuscode %d', result.status)
      throw new Error('Abholung gesperrt')
    }
    return result
  }
  const github: GitHubCall = async (path, method = 'GET', body, optional = false) => {
    const response = await fetch('https://api.github.com/repos/' + mailbox + path, {
      method, redirect: 'error', signal: AbortSignal.timeout(15_000),
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json', 'User-Agent': 'probenmaker-inbox' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return checked(response, Date.now(), 0, optional)
  }
  return { service, github }
}

export async function collect({ service, github }: ReturnType<typeof connections>, loadPool: () => Promise<Release>) {
  const repo = await github('')
  // The installation token's permissions are assigned by the workflow.
  // The API's optional user permission summary is absent for GitHub Apps.
  if (repo.id !== mailboxId || repo.private !== true || repo.full_name !== mailbox || repo.default_branch !== 'main') {
    throw new Error('Falscher Posteingang')
  }
  console.log('Privates Eingangsrepository bestätigt.')
  const main = await github('/branches/main')
  const head = z.string().regex(/^[0-9a-f]{40}$/).parse(main.commit.sha)
  const pending = jobs.parse(await (await service('pending')).json())
  console.log('Signierte Abholung erfolgreich.')
  const pool = await loadPool()
  let reviewed = 0, rejected = 0, failed = 0
  for (const job of pending) {
    try {
      let patch: Patch | undefined
      if (job.state === 'waiting') {
        const data = new Uint8Array(await (await service('data/' + job.id, 'GET')).arrayBuffer())
        if (!data.length || data.length > patchLimit) throw new Error('Übertragung unvollständig')
        try {
          patch = (await inspect({ pool, decisions: {} }, data)).patch
          if (patch.proposalId !== job.id) throw new Error()
        } catch {
          await service('result', 'POST', JSON.stringify({ id: job.id, state: 'rejected', pr: null }))
          rejected++
          continue
        }
      }
      const result = await submitIssue(head, job, patch, github, async () => {
        await service('reserve/' + job.id)
      })
      await service('result', 'POST', JSON.stringify({ id: job.id, ...result }))
      reviewed++
    } catch (reason) {
      // Never echo submitted data, API responses or tokens into Actions logs.
      failed++
      if (reason instanceof Retry && reason.global) break
    }
  }
  return { revision: pool.revision, reviewed, rejected, failed }
}

// The already deployed queue schema uses "pr" for the remote review number.
// This repository uses issues, so its token needs no pull-request permissions.
async function submitIssue(head: string, job: { id: string; pr: number | null }, patch: Patch | undefined,
  request: GitHubCall, reserve: () => Promise<void>) {
  const title = 'Aufgabenvorschlag ' + job.id
  let issue = job.pr ? await request('/issues/' + job.pr) : undefined
  if (!job.pr) {
    // List the repository directly. Search indexing can lag after a lost reply.
    for (let page = 1; ; page++) {
      const rows = await request('/issues?state=all&per_page=100&page=' + page)
      if (!Array.isArray(rows)) throw new Error('Unbekannte Antwort')
      issue = rows.find(row => row.title === title && !row.pull_request && row.user?.login === 'github-actions[bot]')
      if (issue || rows.length < 100) break
    }
  }
  if (!issue) {
    if (!patch || patch.proposalId !== job.id) throw new Error('Vorschlag fehlt')
    const { branch, path } = await storeFile(head, patch, request)
    const file = 'https://github.com/' + mailbox + '/blob/' + branch + '/' + path
    await reserve()
    issue = await request('/issues', 'POST', { title, body: [
      '[Vorschlagsdatei öffnen](' + file + ')',
      'Für die Annahme die gewünschten Felder in der privaten Redaktion prüfen und separat freigeben.',
      'Zum Ablehnen dieses Issue als **nicht geplant** schließen. Das Schließen veröffentlicht keine Aufgaben.',
    ].join('\n\n') })
  }
  if (!Number.isSafeInteger(issue?.number) || issue.number < 1 || issue.pull_request ||
    issue.user?.login !== 'github-actions[bot]' || (job.pr && job.pr !== issue.number)) throw new Error('Fremdes Issue')
  const state = issue.state === 'closed' ? issue.state_reason === 'completed' ? 'merged' : 'rejected' : 'review'
  return { state, pr: issue.number as number }
}
