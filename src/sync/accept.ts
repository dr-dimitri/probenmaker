import { fields, hash, releaseSchema, type Receipt, type Release } from './contract'
import { merge } from './merge'
import { active, basis, emptyEntry, type PoolState } from './state'
import type { review } from './patch'

export function confirmations(result: ReturnType<typeof review>, revision: number): Receipt[] {
  const values = fields(result.task)
  return result.approved.map(({ path, proposed }) => ({
    version: 1, revision, path, proposalId: result.patch.proposalId, taskId: result.patch.taskId,
    submittedHash: hash(proposed), resultHash: hash(values[path]),
  }))
}

export function acknowledge(state: PoolState, receipt: Receipt) {
  const { taskId, proposalId, path, submittedHash, resultHash, revision } = receipt
  const proposal = state.proposals.get(proposalId) ?? [...state.proposals.values()].find(item =>
    item.delivery?.remote === proposalId && item.hashes[path] === submittedHash)
  const entry = state.entries.get(taskId)
  if (!entry || !proposal || proposal.patch.taskId !== taskId || revision <= proposal.patch.baseRevision ||
    proposal.hashes[path] !== submittedHash || proposal.accepted.some(item => item.path === path)) return
  const change = proposal.patch.changes.find(item => item.path === path)
  if (!change) return
  proposal.accepted.push(receipt)
  if (revision <= (entry.confirmed?.[path] ?? 0)) return
  entry.confirmed ??= {}
  entry.confirmed[path] = revision
  const current = active(entry)
  if (!current) return
  const submitted = change.op === 'set' ? change.value : undefined
  const newer = (entry.edits[path] ?? 0) > proposal.edits[path]
  if (submittedHash !== resultHash) {
    // An editorial replacement cannot attest to the value submitted. Even
    // when the later local edit looks like an untouched field, keep it.
    if (newer && !entry.bases[path]) entry.bases[path] = { baseHash: null }
    return
  }
  // Even a reset to the old original counts as a new input. The accepted
  // value becomes its ancestor before comparing with the latest release.
  if (newer || hash(fields(current)[path]) === resultHash) entry.bases[path] = basis(submitted)
}

export function recheck(state: PoolState) {
  for (const [id, entry] of state.entries) {
    if (entry.retry) state.entries.set(id, merge(entry, entry.central))
  }
}

// Called only after signature, byte digest, schema and rendering checks.
// This changes a private snapshot inside the same transaction as the ETag.
export function applyRelease(state: PoolState, delivery: Release) {
  const release = releaseSchema.parse(delivery)
  const { revision, previous, tasks, deleted, receipts } = release
  if (revision <= state.meta.revision) return
  if (previous !== null && (previous !== state.meta.revision || revision !== previous + 1)) throw new Error('Revisionslücke')
  const ids = new Set([...deleted, ...tasks.map(task => task.id)])
  if (previous === null && [...state.entries.values()].some(entry => (entry.central || entry.deleted) && !ids.has(entry.id))) {
    throw new Error('Unvollständiger Pool')
  }
  if (previous === null) state.meta.receipts = []
  state.meta.receipts ??= []
  const seen = new Set(state.meta.receipts.map(item => item.proposalId + '/' + item.path))
  for (const receipt of receipts.sort((a, b) => a.revision - b.revision)) {
    if (receipt.revision > revision || !ids.has(receipt.taskId)) throw new Error('Ungültige Übernahmebestätigung')
    const key = receipt.proposalId + '/' + receipt.path
    if (!seen.has(key)) state.meta.receipts.push(receipt)
    seen.add(key)
    acknowledge(state, receipt)
  }
  for (const task of tasks) {
    const row = state.entries.get(task.id) ?? emptyEntry(task.id)
    state.entries.set(task.id, merge(row, task))
    if (!state.meta.order.includes(task.id)) state.meta.order.push(task.id)
  }
  for (const id of deleted) {
    state.entries.set(id, merge(state.entries.get(id) ?? emptyEntry(id)))
  }
  state.meta.order = previous === null ? tasks.map(task => task.id) : state.meta.order.filter(id => !deleted.includes(id))
  state.meta.revision = revision
}
