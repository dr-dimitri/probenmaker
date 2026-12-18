import { z } from 'zod'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pool } from '../src/tasks/catalog'
import { identifier } from '../src/tasks/schema'
import reserved from '../src/sync/reserved.json' with { type: 'json' }
import { confirmations } from '../src/sync/accept'
import { fields, digest, hash, patchSchema, releaseSchema, syncedTask, taskPath, version, type Release } from '../src/sync/contract'
import { algorithm, bytes, filename, verifyFile, verifyManifest, type Header, type Keys } from '../src/sync/manifest'
import { review, type ReviewState } from '../src/sync/patch'
import { paths } from '../src/sync/state'
import { cleanImages, validateTask } from './validation'

const approval = z.discriminatedUnion('kind', [
  z.strictObject({ version, kind: z.literal('approval'), patch: patchSchema,
    paths: z.array(taskPath).min(1), edited: syncedTask.optional() }),
  z.strictObject({ version, kind: z.literal('update'), tasks: z.array(syncedTask), deleted: z.array(identifier),
    restore: z.array(identifier).default([]) }),
])

export function baseline(): ReviewState {
  return { pool: { version: 1, revision: 0, previous: null, tasks: pool, deleted: reserved, receipts: [] }, decisions: {} }
}

export async function advance(state: ReviewState, data: unknown) {
  const input = approval.parse(data)
  const previous = state.pool.revision, revision = previous + 1
  const delta: Release = { version: 1, previous, revision, tasks: [], deleted: [], receipts: [] }
  const decisions = { ...state.decisions }
  const tasks = new Map(state.pool.tasks.map(task => [task.id, task]))
  if (input.kind === 'approval') {
    const result = review(state, input.patch, input.paths)
    if (!result.task || result.approved.length !== input.paths.length ||
      !result.approved.every(item => input.paths.includes(item.path))) throw new Error('Auswahl nicht übernehmbar')
    await validateTask(result.submitted)
    if (input.edited) {
      const before = fields(result.task), after = fields(input.edited)
      if (input.edited.id !== result.task.id || paths(before, after).some(path =>
        !input.paths.includes(path) && hash(before[path]) !== hash(after[path]))) throw new Error('Fremde Felder')
      result.task = input.edited
    }
    result.task = await cleanImages(result.task, tasks.get(result.task.id))
    delta.tasks = [result.task]
    delta.receipts = confirmations(result, revision)
    decisions[input.patch.proposalId] = result.decision
  } else {
    if (input.tasks.some(task => state.pool.deleted.includes(task.id) && !input.restore.includes(task.id)) ||
        input.deleted.some(id => !state.pool.tasks.some(task => task.id === id))) throw new Error('Reservierte oder fehlende ID')
    for (const task of input.tasks) delta.tasks.push(await cleanImages(task, tasks.get(task.id)))
    delta.deleted = input.deleted
  }
  releaseSchema.parse(delta)
  const deleted = new Set(state.pool.deleted)
  for (const id of delta.deleted) {
    tasks.delete(id)
    deleted.add(id)
  }
  for (const task of delta.tasks) {
    await validateTask(task)
    tasks.set(task.id, task)
    deleted.delete(task.id)
  }
  const full = releaseSchema.parse({ version: 1, revision, previous: null, tasks: [...tasks.values()],
    deleted: [...deleted], receipts: [...state.pool.receipts, ...delta.receipts] })
  return { state: { pool: full, decisions }, delta }
}

export async function sign(header: Header, key: CryptoKey) {
  const signature = await crypto.subtle.sign(algorithm, key, bytes(header))
  return { ...header, signature: Buffer.from(signature).toString('base64') }
}

async function immutable(directory: string, release: Release) {
  const data = bytes(release)
  const ref = { digest: digest(data), revision: release.revision }
  const file = join(directory, filename(ref))
  await writeFile(file, data, { flag: 'wx' }).catch(error => {
    if (error.code !== 'EEXIST') throw error
  })
  verifyFile(await readFile(file), ref, release.previous === null)
  return ref
}

// Replay the reviewed, append-only journal. The public branch never contains
// patch bodies, private filenames, decisions or signing material.
export async function publish(directory: string, journal: unknown[], keys: Keys,
  signing: { id: string; key: CryptoKey } | { stage: string },
  options: { single?: boolean; interrupt?: () => void } = {}) {
  const file = join(directory, 'manifest.json')
  const old = await readFile(file, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error
    return ''
  })
  const head = old ? await verifyManifest(JSON.parse(old), keys) : undefined
  if (head && head.revision > journal.length) throw new Error('Verkürzte Historie')
  if ((options.single || 'stage' in signing) && (!journal.length || journal.length > (head?.revision ?? 0) + 1)) {
    throw new Error('Für jede neue Revision ist eine eigene Freigabe nötig')
  }
  let state = baseline()
  for (const task of state.pool.tasks) await validateTask(task)
  let history = hash(state.pool)
  const deltas = [...(head?.deltas ?? [])]
  for (const change of journal) {
    const result = await advance(state, change)
    state = result.state
    history = hash([history, change])
    const revision = state.pool.revision
    if (head && revision <= head.revision) {
      if (revision === head.revision && (head.history !== history || head.full.digest !== digest(bytes(state.pool)))) {
        throw new Error('Veränderte Historie')
      }
      continue
    }
    if ('stage' in signing) {
      // Only public data crosses the runner boundary. No proposal or editorial journal.
      if (!head) throw new Error('Signierter Ausgangsstand fehlt')
      await mkdir(signing.stage)
      const delta = bytes(result.delta), full = bytes(state.pool)
      await writeFile(join(signing.stage, 'delta.json'), delta, { flag: 'wx' })
      await writeFile(join(signing.stage, 'full.json'), full, { flag: 'wx' })
      await writeFile(join(signing.stage, 'revision.json'), bytes({ revision, history,
        delta: digest(delta), full: digest(full), previous: digest(Buffer.from(old)) }), { flag: 'wx' })
      continue
    }
    deltas.push(await immutable(directory, result.delta))
    if (deltas.length > 32) deltas.shift()
    options.interrupt?.()
    const full = await immutable(directory, state.pool)
    const manifest = await sign({ version: 1, revision, previous: revision - 1,
      key: signing.id, deltas, full, history }, signing.key)
    await verifyManifest(manifest, keys)
    const temp = file + '.tmp'
    await writeFile(temp, bytes(manifest))
    await rename(temp, file)
  }
  return state
}
