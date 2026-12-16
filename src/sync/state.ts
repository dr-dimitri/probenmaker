import { mergePool, pool } from '../tasks/catalog'
import type { Task } from '../tasks/schema'
import { checkSize } from '../tasks/transfer'
import { fields, hash, identify, type Patch, type Receipt } from './contract'
import reserved from './reserved.json' with { type: 'json' }

export interface Basis { baseHash: string | null; value?: unknown }
export interface Entry {
  id: string
  central?: Task
  local?: Task
  deleted?: boolean
  // Sparse. For an untouched field the verified central value itself is the basis.
  bases: Record<string, Basis>
  edits: Record<string, number>
  confirmed?: Record<string, number>
  variants: (Task | null)[]
  conflicts: string[]
  retry?: boolean
}

export interface Proposal {
  delivery?: import('./delivery').Delivery
  patch: Patch
  edits: Record<string, number>
  hashes: Record<string, string>
  accepted: Receipt[]
}

export interface Metadata {
  revision: number
  order: string[]
  etag?: string
  receipts?: Receipt[]
  checked?: number
}

export interface PoolState {
  meta: Metadata
  entries: Map<string, Entry>
  proposals: Map<string, Proposal>
}

export function emptyEntry(id: string): Entry {
  return { id, bases: {}, edits: {}, variants: [], conflicts: [] }
}

export function initialState(): PoolState {
  const entries = new Map<string, Entry>()
  for (const task of pool) entries.set(task.id, { ...emptyEntry(task.id), central: task })
  for (const id of reserved) entries.set(id, { ...emptyEntry(id), deleted: true })
  return { entries, proposals: new Map(), meta: { revision: 0, order: pool.map(t => t.id) } }
}

export function catalogFor(state: PoolState) {
  const central = state.meta.order.flatMap(id => state.entries.get(id)?.central ?? [])
  const local = [...state.entries.values()].flatMap(entry => entry.local ?? [])
  return { ...mergePool(local, central), state }
}

export const active = (entry: Entry) => entry.local ?? entry.central
export function basis(value: unknown): Basis {
  return value === undefined ? { baseHash: hash(undefined) } : { baseHash: hash(value), value }
}

export function paths(...records: Record<string, unknown>[]) {
  return [...new Set(records.flatMap(record => Object.keys(record)))]
}

export function remember(entry: Entry, task?: Task) {
  if (!entry.variants.some(other => hash(other) === hash(task ?? null))) entry.variants.push(task ?? null)
}

// Always called on a fresh transaction snapshot. Unknown v2 provenance is never
// inferred from the last bundle. Equal fields can already follow central updates.
export function edit(entry: Entry, input?: Task, legacy = false) {
  const task = input && identify(input, entry.central)
  if (task && !legacy) checkSize(task)
  const before = fields(active(entry)), after = fields(task), central = fields(entry.central)
  for (const path of paths(before, after, central)) {
    if (hash(before[path]) === hash(after[path])) continue
    entry.edits[path] = (entry.edits[path] ?? 0) + 1
    if (hash(after[path]) === hash(central[path])) {
      delete entry.bases[path]
      entry.conflicts = entry.conflicts.filter(key => key !== path)
    } else if (legacy && entry.central) {
      entry.bases[path] = { baseHash: null }
      entry.conflicts.push(path)
    } else {
      entry.bases[path] ??= basis(central[path])
    }
  }
  entry.local = hash(task) === hash(entry.central) ? undefined : task
  if (legacy && entry.local && entry.central) remember(entry, entry.central)
  if (!entry.local) {
    entry.bases = {}
    entry.conflicts = []
    entry.retry = false
  }
}
