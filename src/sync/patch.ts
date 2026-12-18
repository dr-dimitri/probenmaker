import { localId } from '../localId'
import { checkSize } from '../tasks/transfer'
import { assemble, fields, hash, operation, patchSchema, type Patch, type Release } from './contract'
import { paths, type Entry, type PoolState, type Proposal } from './state'

export const patchLimit = 4 * 1024 * 1024
export function parsePatch(data: unknown) {
  if (new Blob([JSON.stringify(data)]).size > patchLimit) throw new RangeError('Vorschlag größer als 4 MB.')
  return patchSchema.parse(data)
}

export function differences(entry: Entry): Patch['changes'] {
  if (!entry.local) return []
  const current = fields(entry.local), original = fields(entry.central)
  return paths(current, original).filter(path => hash(current[path]) !== hash(original[path])).map(path => {
    const baseHash = entry.central && entry.bases[path] ? entry.bases[path].baseHash : hash(original[path])
    return path in current ? operation.parse({ path, baseHash, op: 'set', value: current[path] }) :
      { path, baseHash, op: 'remove' }
  })
}

export function propose(entry: Entry, baseRevision: number, selected: string[]): Proposal {
  const create = !entry.central
  const changes = differences(entry)
  if (entry.deleted || !selected.length || (create && !changes.every(item => selected.includes(item.path)))) {
    throw new RangeError('Bitte wähle eine vollständige neue Aufgabe oder einzelne Änderungen aus.')
  }
  const patch = parsePatch({ format: 'probenmaker-vorschlag', version: 1, proposalId: localId(), create,
    taskId: entry.id, baseRevision, changes: changes.filter(item => selected.includes(item.path)) })
  return { patch, accepted: [],
    edits: Object.fromEntries(patch.changes.map(({ path }) => [path, entry.edits[path] ?? 0])),
    hashes: Object.fromEntries(patch.changes.map(item => [item.path, hash(item.op === 'set' ? item.value : undefined)])) }
}

export function storeProposal(state: PoolState, proposal: Proposal) {
  const { proposalId } = proposal.patch
  const previous = state.proposals.get(proposalId)
  if (previous && hash(previous.patch) !== hash(proposal.patch)) throw new Error('Vorschlags-ID belegt')
  if (!previous) state.proposals.set(proposalId, proposal)
  return previous ?? proposal
}

export interface Decision {
  digest: string
  applied: string[]
}
export interface ReviewState {
  pool: Release
  decisions: Record<string, Decision>
}

// Pure preview. Nothing is written until the editor approves this exact result.
// A block and its membership/order form one structural group.
export function review(state: ReviewState, data: unknown, selected?: string[]) {
  const patch = parsePatch(data)
  const { taskId, proposalId, create, changes } = patch
  const digest = hash(patch)
  const prior = state.decisions[proposalId]
  if (prior && prior.digest !== digest) throw new RangeError('Vorschlags-ID belegt')
  const existing = state.pool.tasks.find(task => task.id === taskId)
  if (patch.baseRevision > state.pool.revision || state.pool.deleted.includes(taskId) ||
      (!prior && create === !!existing)) throw new RangeError('Aufgaben-ID oder Revision nicht verfügbar')
  const original = fields(existing)
  const candidate = { ...original }
  for (const change of changes) {
    if (change.op === 'remove') {
      if (create || (!(change.path in original) && !prior?.applied.includes(change.path)) || (!change.path.startsWith('blocks/') && change.path !== 'half')) throw new RangeError('Unzulässige Löschung')
      delete candidate[change.path]
    } else candidate[change.path] = change.value
    if (create && change.baseHash !== hash(undefined)) throw new RangeError('Ungültige Basis')
  }
  const submitted = assemble(taskId, candidate)
  checkSize(submitted)
  const report = changes.map(change => {
    const path = change.path, current = original[path], proposed = candidate[path]
    const status = prior?.applied.includes(path) ? 'processed' : hash(current) === hash(proposed) ? 'equal' :
      hash(current) !== change.baseHash ? 'conflict' : 'ready'
    return { path, current, proposed, status }
  })
  const group = (path: string) => create || path === 'order' || path.startsWith('blocks/')
  const blocked = report.some(item => group(item.path) && (item.status === 'conflict' || (selected && !selected.includes(item.path))))
  const approved = report.filter(item => (!selected || selected.includes(item.path)) &&
    !(blocked && group(item.path)) && ['equal', 'ready'].includes(item.status))
  const result = { ...original }
  for (const { path, proposed } of approved) {
    if (proposed === undefined) delete result[path]
    else result[path] = proposed
  }
  const task = approved.length ? assemble(taskId, result) : existing
  if (task) checkSize(task)
  const decision = { digest, applied: [...(prior?.applied ?? []), ...approved.map(item => item.path)] }
  return { patch, task, submitted, report, approved, decision }
}
