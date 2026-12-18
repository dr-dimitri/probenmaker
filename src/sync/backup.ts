import { z } from 'zod'
import { identifier } from '../tasks/schema'
import { checkTask } from '../tasks/transfer'
import { hash, patchSchema, revision, sha, syncedTask, taskPath, version } from './contract'
import { acknowledge } from './accept'
import { merge } from './merge'
import { storeProposal } from './patch'
import { active, emptyEntry, remember, type PoolState } from './state'

const numbers = z.record(taskPath, revision)
const entry = z.strictObject({
  id: identifier, central: syncedTask.optional(), local: syncedTask.optional(), deleted: z.boolean().optional(),
  bases: z.record(taskPath, z.strictObject({ baseHash: sha.nullable(), value: z.json().optional() })
    .refine(base => base.baseHash === null ? base.value === undefined : hash(base.value) === base.baseHash)),
  edits: numbers, variants: z.array(syncedTask.nullable()), conflicts: z.array(taskPath), retry: z.boolean().optional(),
})
const item = z.strictObject({ patch: patchSchema, edits: numbers, hashes: z.record(taskPath, sha) })
const schema = z.strictObject({
  format: z.literal('probenmaker-poolsicherung'), version, revision,
  entries: z.array(entry), proposals: z.array(item),
})
const maxSize = 128 * 1024 * 1024

export function poolFile(state: PoolState) {
  // A proposal from a probe can belong to a completely untouched pool entry.
  const proposed = new Set([...state.proposals.values()].map(item => item.patch.taskId))
  const entries = [...state.entries.values()]
    .filter(row => proposed.has(row.id) || row.local || row.variants.length || Object.keys(row.edits).length)
    .map(({ confirmed: _confirmed, ...row }) => row)
  // Never transfer a delivery authorization, status secret or a trusted receipt.
  const proposals = [...state.proposals.values()].map(({ patch, edits, hashes }) => ({ patch, edits, hashes }))
  const file = new Blob([JSON.stringify({ format: 'probenmaker-poolsicherung', version: 1,
    revision: state.meta.revision, entries, proposals })], { type: 'application/json' })
  if (file.size > maxSize) throw new RangeError('Poolsicherung größer als 128 MB')
  return { file, filename: 'Aufgaben.pool.json' }
}

export async function readPoolFile(file: Blob) {
  if (file.size > maxSize) throw new RangeError('Poolsicherung zu groß')
  const data = schema.parse(JSON.parse(await file.text()))
  const ids = new Set(data.entries.map(row => row.id))
  if (ids.size !== data.entries.length || new Set(data.proposals.map(p => p.patch.proposalId)).size !== data.proposals.length) {
    throw new Error('Doppelte ID')
  }
  for (const row of data.entries) {
    for (const task of [row.local, row.central, ...row.variants]) {
      if (!task) continue
      if (row.id !== task.id) throw new Error('Falsche ID')
      await checkTask(task)
    }
  }
  for (const proposal of data.proposals) {
    if (!ids.has(proposal.patch.taskId)) throw new Error('Aufgabe fehlt')
    for (const change of proposal.patch.changes) {
      if (proposal.edits[change.path] === undefined ||
          proposal.hashes[change.path] !== hash(change.op === 'set' ? change.value : undefined)) throw new Error('Ungültiger Vorschlag')
    }
  }
  return data
}

export function restore(state: PoolState, data: Awaited<ReturnType<typeof readPoolFile>>) {
  const imported: PoolState = { meta: state.meta, entries: new Map(), proposals: new Map() }
  for (const row of structuredClone(data.entries)) imported.entries.set(row.id, row)
  for (const proposal of data.proposals) storeProposal(imported, { ...proposal, accepted: [] })
  for (const receipt of state.meta.receipts ?? []) acknowledge(imported, receipt)
  for (const item of imported.proposals.values()) storeProposal(state, item)
  for (const [id, row] of imported.entries) {
    const current = state.entries.get(id) ?? emptyEntry(id)
    const result = !current.central && !row.central && !current.deleted ? row : merge(row, current.central)
    // A backup cannot attest to a deletion or promote a bundled central snapshot.
    result.deleted = current.deleted
    if (current.local || Object.keys(current.edits).some(path => current.edits[path] > (result.edits[path] ?? 0))) {
      if (result.local && hash(result.local) !== hash(active(current))) remember(current, result.local)
      for (const variant of result.variants) remember(current, variant ?? undefined)
    } else {
      for (const variant of current.variants) remember(result, variant ?? undefined)
      result.confirmed = { ...result.confirmed, ...current.confirmed }
      state.entries.set(id, result)
    }
  }
}
