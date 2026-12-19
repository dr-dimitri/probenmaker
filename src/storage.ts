import { active, edit, emptyEntry } from './sync/state'
import { merge } from './sync/merge'
import { hash } from './sync/contract'
import type { Task } from './tasks/schema'
import { createDocumentStore } from './storage/documents'
import { createDesktopPool } from './storage/desktopPool'
import { createWebStore } from './storage/web'

export * from './storage/contracts'

const store = import.meta.env.MODE === 'desktop'
  ? { ...createDocumentStore(), ...createDesktopPool() }
  : createWebStore()
export const { listProbes, saveProbe, removeProbe } = store
export const { readPool, writePool, watchTasks, acquire, release } = store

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
