import type { Task } from '../tasks/schema'
import { checkSize } from '../tasks/transfer'
import { assemble, fields, hash, type Fields } from './contract'
import { active, basis, paths, remember, type Basis, type Entry } from './state'

export function compare(base: Basis, local: unknown, central: unknown) {
  const here = hash(local), there = hash(central)
  if (here === there || here === base.baseHash) return { value: central, conflict: false }
  return { value: local, conflict: there !== base.baseHash }
}

function blockFields(values: Fields, id: string) {
  return Object.fromEntries(Object.entries(values).filter(([path]) => path.startsWith('blocks/' + id + '/')))
}

// A deletion applies to the whole block. An edit on the other side must not
// produce a partial block or attach its fields to a neighbour.
function reconcileBlocks(local: Fields, central: Fields, base: Fields, merged: Fields, conflicts: Set<string>) {
  const here = local.order as string[], there = central.order as string[]
  const ids = new Set([...here, ...there])
  const keep = new Set<string>()
  for (const id of ids) {
    if (here.includes(id) && there.includes(id)) {
      keep.add(id)
      continue
    }
    const original = blockFields(base, id)
    const existing = blockFields(here.includes(id) ? local : central, id)
    const removed = Object.keys(original).length > 0
    const conflict = removed && hash(existing) !== hash(original)
    if (conflict) conflicts.add('order')
    for (const key of Object.keys(blockFields(merged, id))) delete merged[key]
    if (!removed || (conflict && here.includes(id))) {
      keep.add(id)
      Object.assign(merged, existing)
    }
  }
  const order = (merged.order as string[]).filter(id => keep.has(id))
  for (const list of [here, there]) {
    for (const [index, id] of list.entries()) {
      if (!keep.has(id) || order.includes(id)) continue
      const next = list.slice(index + 1).find(item => order.includes(item))
      order.splice(next ? order.indexOf(next) : order.length, 0, id)
    }
  }
  merged.order = order
}

// Pure three-way merge. The previous verified central task is the implicit
// common ancestor for untouched paths, never for a path with its own basis.
export function merge(previous: Entry, incoming?: Task): Entry {
  const entry: Entry = { ...previous, central: incoming, deleted: !incoming,
    variants: [...previous.variants], bases: {}, conflicts: [], retry: false, local: undefined }
  const current = active(previous)
  if (!current || (!previous.local && !Object.keys(previous.bases).length)) return entry
  const local = fields(current), central = fields(incoming), old = fields(previous.central)
  const keys = paths(local, central, old, previous.bases)
  const base: Fields = {}, merged: Fields = {}
  const conflicts = new Set<string>()
  for (const path of keys) {
    const ancestor = previous.bases[path] ?? basis(old[path])
    if (ancestor.value !== undefined) base[path] = ancestor.value
    const { value, conflict } = compare(ancestor, local[path], central[path])
    if (value !== undefined) merged[path] = value
    if (conflict) conflicts.add(path)
  }

  if (!incoming) {
    entry.local = current
    conflicts.add('order')
  } else {
    if (previous.bases.order?.baseHash === null && hash(local.order) !== hash(central.order)) {
      // A legacy list with no trustworthy membership history is one field.
      // An absent block could have been removed deliberately.
      for (const key of paths(merged, local)) {
        if (key !== 'order' && !key.startsWith('blocks/')) continue
        if (key in local) merged[key] = local[key]
        else delete merged[key]
      }
    } else reconcileBlocks(local, central, base, merged, conflicts)
    try {
      const candidate = assemble(previous.id, merged)
      checkSize(candidate)
      if (hash(candidate) !== hash(incoming)) entry.local = candidate
    } catch {
      entry.local = current
      entry.retry = true
    }
  }
  if (entry.local) {
    const effective = fields(entry.local)
    for (const path of keys) {
      if (hash(effective[path]) !== hash(central[path])) {
        entry.bases[path] = previous.bases[path] ?? basis(old[path])
      }
    }
    entry.conflicts = [...conflicts].sort()
    if (entry.retry || conflicts.size) {
      remember(entry, entry.local)
      remember(entry, incoming)
    }
  }
  return entry
}
