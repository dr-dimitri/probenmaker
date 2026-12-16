import Dexie, { liveQuery, type Table } from 'dexie'
import type { Probe } from './probe'
import type { Task } from './tasks/schema'

export interface SavedProbe {
  id: number
  updatedAt: number
  probe: Probe
}

const db = new Dexie('probenmaker')
db.version(1).stores({ probes: '++id, updatedAt' })
db.version(2).stores({ tasks: 'id' })
const probes: Table<SavedProbe, number, Omit<SavedProbe, 'id'>> = db.table('probes')
const tasks: Table<Task, string> = db.table('tasks')

export function watchTasks(onLoaded: (items: Task[]) => void, onError: () => void) {
  // liveQuery stays silent without IndexedDB and ignores aborted reads.
  if (!Dexie.dependencies.indexedDB) {
    onError()
    return
  }
  const subscription = liveQuery(() => tasks.toArray().catch(() => undefined)).subscribe({
    next: items => items ? onLoaded(items) : onError(),
    error: onError,
  })
  return () => subscription.unsubscribe()
}

export function saveTasks(items: Task[]) {
  // One transaction so a duplicate in another tab cannot cause a partial import.
  return db.transaction('rw', tasks, () => tasks.bulkAdd(items))
}

export class StaleTaskError extends Error {}

// Compare the snapshot seen when the dialog opened, inside the write transaction.
// A task may also have been deleted and reimported with the same ID in another tab.
async function ensureCurrentTask(id: string, previous?: Task) {
  const stored = await tasks.get(id)
  if (JSON.stringify(stored) !== JSON.stringify(previous)) throw new StaleTaskError()
}

export function savePoolTask(task: Task, previous?: Task) {
  return db.transaction('rw', tasks, async () => {
    await ensureCurrentTask(task.id, previous)
    await tasks.put(task)
  })
}

export function deleteTask(task: Task) {
  return db.transaction('rw', tasks, async () => {
    await ensureCurrentTask(task.id, task)
    await tasks.delete(task.id)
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
