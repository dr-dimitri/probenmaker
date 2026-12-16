import { maxSections } from './files'
import type { Task } from './tasks/schema'

export const deviations = [2, 5, 8, 10] as const
export type Deviation = typeof deviations[number]

function shuffled<T>(items: T[]) {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const item = copy[i]
    copy[i] = copy[j]
    copy[j] = item
  }
  return copy
}

interface Selection {
  topics: number
  task?: Task
  previous?: Selection
}

// Keep one path per (task count, total). Processing each topic in one run lets
// us count it once and prefer broader coverage without requiring every topic.
function combinations(tasks: Task[], count: number) {
  const byTopic = new Map<string, Task[]>()
  for (const task of shuffled(tasks)) {
    const group = byTopic.get(task.topicId) ?? []
    group.push(task)
    byTopic.set(task.topicId, group)
  }
  const rows = Array.from({ length: count + 1 }, () => new Map<number, Selection>())
  rows[0].set(0, { topics: 0 })
  let processed = 0
  for (const group of shuffled([...byTopic.values()])) {
    for (const task of group) {
      processed++
      // Descending counts prevent taking the current task twice. Skip rows
      // that cannot reach the requested count with the tasks still left.
      const minimum = Math.max(1, count - (tasks.length - processed))
      for (let n = Math.min(processed, count); n >= minimum; n--) {
        for (const [sum, previous] of rows[n - 1]) {
          const total = sum + task.points
          const topics = previous.topics + Number(previous.task?.topicId !== task.topicId)
          const existing = rows[n].get(total)
          if (!existing || topics > existing.topics) rows[n].set(total, { task, previous, topics })
        }
      }
    }
  }
  return rows[count]
}

export function drawTasks(candidates: Task[], count: number, target: number, deviation: Deviation) {
  const tasks = [...new Map(candidates.map(task => [task.id, task])).values()]
  if (!Number.isInteger(count) || count < 1 || count > Math.min(tasks.length, maxSections)
    || !Number.isSafeInteger(target) || target < 0 || !deviations.includes(deviation)) return

  // Large imported pools can be ruled out immediately when even the cheapest
  // or most expensive selection misses the requested interval.
  const points = tasks.map(t => t.points).sort((a, b) => a - b)
  const minimum = points.slice(0, count).reduce((sum, value) => sum + value, 0)
  const maximum = points.slice(-count).reduce((sum, value) => sum + value, 0)
  if (minimum > target + deviation) return { nearest: minimum }
  if (maximum < target) return { nearest: maximum }

  const totals = combinations(tasks, count)
  const possible = [...totals].filter(([sum]) => sum >= target && sum <= target + deviation)
  if (!possible.length) {
    const nearest = [...totals.keys()].reduce((a, b) => Math.abs(a - target) <= Math.abs(b - target) ? a : b)
    return { nearest }
  }
  const broadest = Math.max(...possible.map(([, path]) => path.topics))
  const options = possible.filter(([, path]) => path.topics === broadest)
  const [, selection] = options[Math.floor(Math.random() * options.length)]
  const chosen: Task[] = []
  for (let path: Selection | undefined = selection; path?.task; path = path.previous) chosen.push(path.task)
  return { tasks: shuffled(chosen) }
}
