import { expect, it } from 'vitest'
import { pool, searchTasks } from './catalog'
import { bankSchema, taskSchema } from './schema'

it('liefert nur passende Aufgaben zum Fach und Thema', () => {
  expect(searchTasks(pool, 'mathematik', 'fisch')).toHaveLength(1)
  expect(searchTasks(pool, 'mathematik', 'KaeStchen', 'mathematik/1.3')).toHaveLength(3)
  expect(searchTasks(pool, 'deutsch', 'Bild').map(t => t.id)).toContain('anlaute')
  expect(searchTasks(pool, 'deutsch', 'fisch')).toHaveLength(0)
})

it('akzeptiert weder doppelte Kennungen noch ungültige Daten oder externe Bilder', () => {
  const task = pool[0]
  expect(bankSchema.safeParse({ format: 'probenmaker-aufgaben', version: 1, grade: 1, tasks: [task, task] }).success).toBe(false)
  for (const patch of [
    { points: -1 }, { topicId: 'mathematik/42' },
    { blocks: [{ type: 'house', roof: 8, left: [10] }] },
    { blocks: [{ type: 'image', data: 'https://example.com/image.jpg', alt: 'Foto', heightMm: 30 }] },
    { blocks: [{ type: 'counters', mode: 'color', pairs: [[7, 4]] }] },
  ]) expect(taskSchema.safeParse({ ...task, ...patch }).success).toBe(false)
})
