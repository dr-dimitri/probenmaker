import Dexie, { liveQuery, type Table, type Transaction } from 'dexie'
import type { Probe } from './probe'
import { active, catalogFor, edit, emptyEntry, initialState, type Entry, type Metadata, type PoolState, type Proposal } from './sync/state'
import { merge } from './sync/merge'
import { hash } from './sync/contract'
import type { Task } from './tasks/schema'

export interface SavedProbe {
  id: number
  updatedAt: number
  probe: Probe
}

const db = new Dexie('probenmaker')
db.version(1).stores({ probes: '++id, updatedAt' })
db.version(2).stores({ tasks: 'id' })
db.version(3).stores({ poolEntries: 'id', proposals: 'patch.proposalId', poolMeta: '' })
  .upgrade(async tx => seed(tx, await tx.table('tasks').toArray()))
// Drop the superseded table in the same versionchange transaction. Older
// clients cannot acknowledge writes to an abandoned copy.
db.version(4).stores({ tasks: null })
// Dexie closes the old connection on versionchange without reloading the editor.
db.on('versionchange', () => window.dispatchEvent(new Event('pool-upgrade')))
db.on('populate', tx => seed(tx, []))
const probes: Table<SavedProbe, number, Omit<SavedProbe, 'id'>> = db.table('probes')
const entries: Table<Entry, string> = db.table('poolEntries')
const proposals: Table<Proposal, string> = db.table('proposals')
const metadata: Table<Metadata, string> = db.table('poolMeta')

async function seed(tx: Transaction, legacy: Task[]) {
  const state = initialState()
  for (const task of legacy) {
    const entry = state.entries.get(task.id) ?? emptyEntry(task.id)
    edit(entry, task, true)
    state.entries.set(task.id, entry)
  }
  await tx.table('poolEntries').bulkAdd([...state.entries.values()])
  await tx.table('poolMeta').add(state.meta, 'current')
}

async function snapshot(): Promise<PoolState> {
  const [meta, rows, sent] = await Promise.all([metadata.get('current'), entries.toArray(), proposals.toArray()])
  if (!meta) throw new Error('Poolstand fehlt')
  return { meta, entries: new Map(rows.map(row => [row.id, row])),
    proposals: new Map(sent.map(item => [item.patch.proposalId, item])) }
}

export function readPool() {
  return db.transaction('r', entries, proposals, metadata, snapshot)
}

// The callback is synchronous. Network and image decoding must finish before
// acquiring the transaction. Only changed rows consume additional quota.
export function writePool<T>(change: (state: PoolState) => T) {
  return db.transaction('rw', entries, proposals, metadata, async () => {
    const state = await snapshot()
    const before = new Map([...state.entries].map(([id, row]) => [id, JSON.stringify(row)]))
    const sent = new Map([...state.proposals].map(([id, row]) => [id, JSON.stringify(row)]))
    const previous = JSON.stringify(state.meta)
    const result = change(state)
    for (const [id, row] of state.entries) if (JSON.stringify(row) !== before.get(id)) await entries.put(row)
    for (const [id, row] of state.proposals) if (JSON.stringify(row) !== sent.get(id)) await proposals.put(row)
    if (JSON.stringify(state.meta) !== previous) await metadata.put(state.meta, 'current')
    return result
  })
}

export function watchTasks(onLoaded: (catalog: ReturnType<typeof catalogFor>) => void, onError: () => void) {
  let stopped = false
  let timer: ReturnType<typeof setTimeout>
  let subscription: { unsubscribe: () => void } | undefined
  function retry() {
    if (stopped) return
    onError()
    subscription?.unsubscribe()
    clearTimeout(timer)
    timer = setTimeout(start, 5000)
  }
  function start() {
    if (!Dexie.dependencies.indexedDB) return retry()
    subscription = liveQuery(() => readPool().catch(() => undefined)).subscribe({
      next: state => state ? onLoaded(catalogFor(state)) : retry(), error: retry,
    })
  }
  start()
  return () => { stopped = true; clearTimeout(timer); subscription?.unsubscribe() }
}

export class StaleTaskError extends Error {}

export function saveTasks(items: Task[], previous?: Task) {
  return writePool(state => {
    for (const task of items) {
      const row = state.entries.get(task.id) ?? emptyEntry(task.id)
      if (row.local || hash(row.central) !== hash(previous) || (row.deleted && !previous)) throw new StaleTaskError()
      edit(row, task)
      state.entries.set(row.id, row)
    }
  })
}

export function savePoolTask(task: Task, previous: Task) {
  return writePool(state => {
    const row = state.entries.get(task.id)
    const current = row && active(row)
    if (!row || !current || current.prompt !== previous.prompt) throw new StaleTaskError()
    edit(row, { ...current, prompt: task.prompt })
    if (row.retry) state.entries.set(row.id, merge(row, row.central))
  })
}

export function deleteTask(task: Task) {
  return writePool(state => {
    const row = state.entries.get(task.id)
    if (!row || hash(row.local) !== hash(task)) throw new StaleTaskError()
    edit(row, row.central)
  })
}

export class StaleProbeError extends Error {}

export function listProbes() {
  return probes.orderBy('updatedAt').reverse().toArray()
}

async function ensureCurrent(record: SavedProbe) {
  const latest = await probes.get(record.id)
  if (latest?.updatedAt !== record.updatedAt) throw new StaleProbeError()
}

export function saveProbe(probe: Probe, previous?: SavedProbe) {
  return db.transaction('rw', probes, async (): Promise<SavedProbe> => {
    if (previous) await ensureCurrent(previous)
    const updatedAt = Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1)
    const record = { probe, updatedAt }
    if (previous) {
      await probes.update(previous.id, record)
      return { ...record, id: previous.id }
    }
    const id = await probes.add(record)
    return { ...record, id }
  })
}

export function removeProbe(record: SavedProbe) {
  return db.transaction('rw', probes, async () => {
    await ensureCurrent(record)
    await probes.delete(record.id)
  })
}

// A crashed tab loses its lease automatically. Revision checks still guard
// against a delayed response arriving after another tab has taken over.
const locks: Table<{ owner: string; until: number }, string> = db.table('poolMeta')
export function acquire(name: string, owner: string, ttl: number) {
  return db.transaction('rw', locks, async () => {
    const current = await locks.get(name)
    if (current && current.until > Date.now() && current.until <= Date.now() + ttl) return false
    await locks.put({ owner, until: Date.now() + ttl }, name)
    return true
  })
}

export function release(name: string, owner: string) {
  return db.transaction('rw', locks, async () => {
    if ((await locks.get(name))?.owner === owner) await locks.delete(name)
  })
}
