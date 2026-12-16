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

export const personalTasks = liveQuery(() => tasks.toArray())

export function saveTasks(items: Task[]) {
  // One transaction so a duplicate in another tab cannot cause a partial import.
  return db.transaction('rw', tasks, () => tasks.bulkAdd(items))
}

export function deleteTask(id: string) {
  return tasks.delete(id)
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
