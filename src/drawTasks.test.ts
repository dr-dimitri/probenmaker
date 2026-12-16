import { expect, it, vi } from 'vitest'
import { deviations, drawTasks } from './drawTasks'
import { pool } from './tasks/catalog'
import type { Task } from './tasks/schema'

function tasksWith(points: number[]): Task[] {
  return points.map((value, i) => ({
    ...pool[0], id: 'test-' + i, topicId: 'mathematik/1.' + (i % 3 + 1), points: value,
  }))
}

function sum(tasks: Task[]) {
  return tasks.reduce((total, task) => total + task.points, 0)
}

it.each(deviations)('erlaubt bei +%i beide Grenzen, aber keinen Punkt darunter oder darüber', deviation => {
  for (const points of [20, 20 + deviation]) {
    const tasks = tasksWith([points])
    expect(drawTasks(tasks, 1, 20, deviation)?.tasks).toEqual(tasks)
  }
  for (const points of [19, 21 + deviation]) {
    expect(drawTasks(tasksWith([points]), 1, 20, deviation)).toEqual({ nearest: points })
  }
})

it('prüft alle erreichbaren Summen mit fester Anzahl und bevorzugt die größte Themenabdeckung', () => {
  const tasks = tasksWith([0, 3, 5, 2, 3, 15, 99])
  const original = structuredClone(tasks)
  // Compare the random choice to an exhaustive search, including gaps and zero-point tasks.
  const subsets = Array.from({ length: 2 ** tasks.length }, (_, mask) => tasks.filter((_, i) => mask & (1 << i)))
  const coverage = (items: Task[]) => new Set(items.map(t => t.topicId)).size
  for (let count = 1; count <= tasks.length; count++) {
    const exact = subsets.filter(items => items.length === count)
    for (let target = 0; target <= sum(tasks) + 1; target++) {
      const options = exact.filter(items => sum(items) >= target && sum(items) <= target + 2)
      const result = drawTasks(tasks, count, target, 2)!
      if (options.length) {
        const chosen = result.tasks!
        expect(new Set(chosen.map(t => t.id)).size).toBe(count)
        expect(chosen).toHaveLength(count)
        expect(sum(chosen)).toBeGreaterThanOrEqual(target)
        expect(sum(chosen)).toBeLessThanOrEqual(target + 2)
        expect(coverage(chosen)).toBe(Math.max(...options.map(coverage)))
      } else {
        expect(exact.map(sum)).toContain(result.nearest)
        expect(Math.abs(result.nearest! - target)).toBe(Math.min(...exact.map(items => Math.abs(sum(items) - target))))
      }
    }
  }
  expect(tasks).toEqual(original)
})

it('kann bei gleichen Vorgaben unterschiedliche Aufgaben ziehen', () => {
  const tasks = tasksWith([4, 4, 4])
  const random = vi.spyOn(Math, 'random')
  try {
    random.mockReturnValue(0)
    const first = drawTasks(tasks, 1, 4, 2)
    random.mockReturnValue(.99)
    expect(drawTasks(tasks, 1, 4, 2)).not.toEqual(first)
  } finally {
    random.mockRestore()
  }
})

it('füllt fehlende Aufgaben weder durch doppelte Kennungen noch durch eine kleinere Probe auf', () => {
  const tasks = tasksWith([1, 2])
  for (const count of [0, -1, 1.5, 3, NaN]) expect(drawTasks(tasks, count, 3, 2)).toBeUndefined()
  for (const points of [-1, 1.5, Infinity]) expect(drawTasks(tasks, 2, points, 2)).toBeUndefined()
  expect(drawTasks([tasks[0], tasks[0]], 2, 2, 2)).toBeUndefined()
  expect(drawTasks(tasksWith(Array(251).fill(1)), 251, 251, 2)).toBeUndefined()
})
