import { pointsFor, type Section } from '../probe'
import { pool } from '../tasks/catalog'
import { taskSchema, type Task } from '../tasks/schema'
import { fields, hash, identify } from './contract'
import { paths } from './state'

// Old probe files may predate block IDs. Identify the unedited blocks first so
// replacing a number does not look like the removal and insertion of a block.
function draftTask(task: Task, known?: Task) {
  return identify(taskSchema.strip().parse(task), known)
}

// Older versions only allowed editing the prompt and writing areas. Do not
// turn a newer central title, illustration or exercise into a proposed revert.
function legacyBases(task: Task) {
  const bundled = pool.find(item => item.id === task.id)
  if (!bundled) return {}
  const original = fields(bundled), current = fields(task)
  const bases: Record<string, string> = {}
  for (const path of paths(original, current)) {
    const [, id, key] = path.split('/')
    const type = 'blocks/' + id + '/type'
    const writing = current[type] && current[type] === original[type] &&
      (key === 'writing' || (current[type] === 'space' && ['style', 'rows'].includes(key)))
    if ((path === 'prompt' || writing) && hash(original[path]) !== hash(current[path])) bases[path] = hash(original[path])
  }
  return bases
}

export function trackEdit(previous: Section, next: Section, known?: Task): Section {
  if (!previous.task || !next.task || previous.task === next.task) return next
  const original = draftTask(previous.task, known)
  const task = taskSchema.strip().parse(next.task)
  task.blocks.forEach((block, i) => { block.id ??= original.blocks[i].id })
  const before = fields(original), after = fields(task)
  const draftBases = { ...(previous.draftBases ?? legacyBases(original)) }
  for (const path of paths(before, after)) {
    const was = hash(before[path]), now = hash(after[path])
    if (was === now) continue
    draftBases[path] ??= was
    if (draftBases[path] === now) delete draftBases[path]
  }
  return { ...next, task, draftBases }
}

export function draftChanges(section: Section, known?: Task) {
  if (!section.task) return
  const points = pointsFor(section)
  if (section.draftBases && !Object.keys(section.draftBases).length && points === section.task.points) return
  const task = { ...draftTask(section.task, known), points }
  const bases = { ...(section.draftBases ?? legacyBases(task)) }
  if (points !== section.task.points) bases.points = hash(section.task.points)
  const current = fields(task)
  const changed = new Set(Object.keys(bases).filter(path => hash(current[path]) !== bases[path]))
  if (changed.size) return { task, current, changed }
}
