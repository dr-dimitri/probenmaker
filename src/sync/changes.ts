import type { Probe, Section } from '../probe'
import type { SavedProbe } from '../storage'
import type { Task } from '../tasks/schema'
import { checkSize } from '../tasks/transfer'
import { assemble, fields, hash } from './contract'
import { draftChanges } from './drafts'
import { differences, propose } from './patch'
import { active, type Entry, type PoolState, type Proposal } from './state'

export interface TaskChoice {
  source: string
  task: Task
  original?: Task
  proposal?: Proposal
  problem?: string
}

function prepare(entry: Entry, task: Task, source: string, revision: number): TaskChoice | undefined {
  const choice = { source, task, original: entry.central }
  if (entry.deleted) return { ...choice, problem: 'Die Aufgabe wurde zentral entfernt.' }
  try {
    checkSize(task)
    const snapshot = { ...entry, local: task }
    const paths = differences(snapshot).map(change => change.path)
    if (!paths.length) return
    const proposal = propose(snapshot, revision, paths)
    return { ...choice, proposal }
  } catch (reason) {
    return { ...choice, problem: reason instanceof RangeError ? reason.message : 'Diese Fassung lässt sich nicht einreichen.' }
  }
}

function fromDraft(section: Section, source: string, state: PoolState): TaskChoice | undefined {
  if (!section.task) return
  const entry = state.entries.get(section.task.id)
  try {
    const draft = draftChanges(section, entry && active(entry))
    if (!draft) return
    if (!entry || !active(entry) || entry.deleted) {
      return { source, task: draft.task, problem: 'Die Aufgabe ist im Pool nicht mehr verfügbar.' }
    }
    if (!entry.central) return prepare(entry, draft.task, source, state.meta.revision)

    // Only copy deliberate edits and local pool changes still present in
    // this draft. Untouched fields follow the current verified task.
    const values = fields(entry.central)
    if (entry.local) {
      for (const change of differences(entry)) {
        const value = change.op === 'set' ? change.value : undefined
        if (hash(draft.current[change.path]) === hash(value)) draft.changed.add(change.path)
      }
    }
    for (const path of draft.changed) {
      if (path in draft.current) values[path] = draft.current[path]
      else delete values[path]
    }
    return prepare(entry, assemble(entry.id, values), source, state.meta.revision)
  } catch {
    return { source, task: section.task, problem: 'Die Bausteine passen nicht mehr zur zentralen Aufgabe.' }
  }
}

// Freeze each version at dialog open. A live pool update can refresh delivery
// status, but never substitute different content for a teacher's selection.
export function changedTasks(probe: Probe, state: PoolState) {
  const groups = new Map<string, TaskChoice[]>()
  addProbe(groups, probe, 'Entwurf', state)
  for (const entry of state.entries.values()) {
    if (entry.local) add(groups, prepare(entry, entry.local, 'Aufgabenpool', state.meta.revision))
  }
  return [...groups.values()]
}

export function includeSaved(groups: TaskChoice[][], records: SavedProbe[], state: PoolState) {
  const combined = new Map(groups.map(group => [group[0].task.id, group]))
  for (const { id, probe } of records) addProbe(combined, probe, 'Probe ' + id + ' · ' + probe.title, state)
  return [...combined.values()]
}

function addProbe(groups: Map<string, TaskChoice[]>, probe: Probe, name: string, state: PoolState) {
  probe.sections.forEach((section, i) => add(groups, fromDraft(section, name + ' · Aufgabe ' + (i + 1), state)))
}

function add(groups: Map<string, TaskChoice[]>, choice?: TaskChoice) {
  if (!choice) return
  const group = groups.get(choice.task.id) ?? []
  if (group.some(item => hash(item.task) === hash(choice.task) && item.problem === choice.problem)) return
  groups.set(choice.task.id, [...group, choice])
}
