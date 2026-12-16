import { expect, it } from 'vitest'
import { pool, searchTasks, taskMatches } from './catalog'
import { blockSchema } from './schema'

it('lässt nur durch Plus und Minus lösbare Zahlenmauern bis 20 zu', () => {
  const valid = (wall: (number | null)[]) => blockSchema.safeParse({ type: 'walls', items: [wall] }).success
  expect(valid([2, 4, 3, null, null, null])).toBe(true)
  expect(valid([null, 4, 2, null, 6, 13])).toBe(true)
  expect(valid([null, null, null, 3, 5, 8])).toBe(false)
  expect(valid([null, 8, 1, 4, 9, 13])).toBe(false)
  expect(valid([2, 4, 3, null, null, 12])).toBe(false)
  expect(valid([7, 5, 6, null, null, null])).toBe(false)
  expect(valid([3, 4, 2])).toBe(false)
})

it('prüft Geldwerte, Zielbeträge und genau eine Streichung', () => {
  const valid = (mode: string, pieces: number[], target?: number) => blockSchema.safeParse({
    type: 'money', unit: 'cent', mode, rows: [{ pieces, target }],
  }).success
  expect(valid('count', [1, 2, 5, 10])).toBe(true)
  expect(valid('count', [3, 7])).toBe(false)
  expect(valid('count', [20, 1])).toBe(false)
  expect(valid('count', [2], 2)).toBe(false)
  expect(valid('remove', [10, 5, 1], 11)).toBe(true)
  expect(valid('remove', [10, 5, 1], 10)).toBe(false)
  expect(valid('complete', [5, 1], 6)).toBe(false)
  expect(valid('change', [5], 7)).toBe(false)
  expect(valid('change', [5])).toBe(false)
})

it('verlangt zwei verschiedene Symbole mit eindeutigen positiven Preisen in ganzen Euro', () => {
  const valid = (receipts: number[][], symbols = ['ice', 'apple']) =>
    blockSchema.safeParse({ type: 'prices', symbols, receipts }).success
  expect(valid([[1, 1, 9], [2, 1, 13]])).toBe(true)
  expect(valid([[1, 1, 9], [2, 1, 13]], ['ball', 'ball'])).toBe(false)
  expect(valid([[1, 1, 9], [1, 1, 9]])).toBe(false)
  expect(valid([[2, 0, 5], [1, 1, 8]])).toBe(false)
  expect(valid([[1, 1, 5], [1, 0, 7]])).toBe(false)
})

it('streicht höchstens so viele Motive durch wie sichtbar sind', () => {
  const valid = (second?: number) => blockSchema.safeParse({
    type: 'pictures', answer: 'difference', items: [{ symbol: 'ball', count: 6, second }],
  }).success
  expect(valid(6)).toBe(true)
  expect(valid(7)).toBe(false)
  expect(valid()).toBe(false)
})

it('findet Rechenformate und Geld im passenden Lehrplanthema ohne die Lösungen zu verraten', () => {
  const search = (query: string, topic: string) => searchTasks(pool, 'mathematik', query, ['mathematik/' + topic])
  expect(search('zahlenmauer', '1.2')).toHaveLength(5)
  expect(search('geld', '3.2')).toHaveLength(2)
  expect(search('geld', '3.3')).toHaveLength(8)
  expect(search('Muenzen', '3.2')).toHaveLength(2)
  expect(search('wechselgeld', '3.3')).toHaveLength(2)
  expect(search('preisraetsel', '3.3')).toHaveLength(2)
  expect(search('Cent', '1.2')).toHaveLength(0)
  const wall = pool.find(task => task.id === 'mauer-uebergang')!
  expect(taskMatches(wall, '13')).toBeNull()
  expect(taskMatches(wall, '4')).toEqual(['2 4 3 □ □ □'])
  const prices = pool.find(task => task.id === 'preis-drachen')!
  expect(taskMatches(prices, '4')).toBeNull()
  expect(taskMatches(prices, '13')).toEqual(['13 Euro'])
})
