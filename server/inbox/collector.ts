import { z } from 'zod'
import { checked } from '../draft'
import { inspect } from '../validation'
import { preview } from './preview'
import { filename, maxFile, verifyFile, verifyManifest } from '../../src/sync/manifest'
import { inbox } from '../../src/sync/inbox'
import { patchLimit } from '../../src/sync/patch'
import { hash, type Patch, type Release } from '../../src/sync/contract'
import publicKeys from '../../src/sync/public-keys.json' with { type: 'json' }
import { signedRequest } from './auth'

export const mailbox = 'dr-dimitri/probenmaker-redaktion'
export const mailboxId = 1499535977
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

type GitHubCall = (path: string, method?: 'GET' | 'POST' | 'PUT' | 'PATCH', body?: unknown, optional?: boolean) => Promise<any>

export function connections(key: CryptoKey | undefined, token: string) {
  const service = async (path: string, method = 'POST', body = '') => {
    if (!key) throw new Error('Abholschlüssel fehlt')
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

export type Api = ReturnType<typeof connections>

export async function checkRepo(github: GitHubCall) {
  const repo = await github('')
  if (repo.id !== mailboxId || repo.private !== true || repo.full_name !== mailbox || repo.default_branch !== 'main') {
    throw new Error('Falscher Posteingang')
  }
}

export interface Package {
  patch: Patch
  before: string
  body: string
  images: string[]
}

// The image decoder and the public submission have no GitHub write token.
// Only the second, independent job can store the checked files.
export async function collect({ service, github }: Api, loadPool: () => Promise<Release>) {
  await checkRepo(github)
  const pending = jobs.parse(await (await service('pending')).json())
  const pool = await loadPool()
  const items: Package[] = []
  let rejected = 0
  for (const job of pending) {
    // A closed issue is never evidence of an editorial decision.
    if (job.state !== 'waiting') continue
    const data = new Uint8Array(await (await service('data/' + job.id, 'GET')).arrayBuffer())
    if (!data.length || data.length > patchLimit) throw new Error('Übertragung unvollständig')
    let result
    try {
      result = await inspect({ pool, decisions: {} }, data)
      if (result.patch.proposalId !== job.id) throw new Error()
    } catch {
      await service('result', 'POST', JSON.stringify({ id: job.id, state: 'rejected', pr: null }))
      rejected++
      continue
    }
    const previous = pool.tasks.find(task => task.id === result.patch.taskId)
    const { body, images } = await preview(result.submitted, previous)
    const conflict = result.report.some(row => row.status === 'conflict')
    items.push({ patch: result.patch, before: hash(previous),
      body: (conflict ? '**Konflikt mit dem bisherigen Stand. Bitte eine neue Fassung einreichen.**\n\n' : '') + body,
      images: images.map(image => Buffer.from(image.data).toString('base64')) })
  }
  return { revision: pool.revision, items, rejected }
}
