import { expect, it } from 'vitest'
import { pool, searchTasks, taskMatches } from './catalog'
import { bankSchema, taskSchema } from './schema'

it('liefert nur passende Aufgaben zum Fach und Thema', () => {
  expect(searchTasks(pool, 'mathematik', 'fisch')).toHaveLength(1)
  expect(searchTasks(pool, 'mathematik', 'KaeStchen', ['mathematik/1.3'])).toHaveLength(3)
  expect(searchTasks(pool, 'deutsch', 'Bild').map(t => t.id)).toContain('anlaute')
  expect(searchTasks(pool, 'deutsch', 'fisch')).toHaveLength(0)
})

it('durchsucht konkrete Aufgaben ohne geerbte Lehrplan-Stichwörter', () => {
  for (const term of ['Hundert', '100', 'Division']) expect(searchTasks(pool, 'mathematik', term)).toEqual([])
  const example = { ...pool[0], prompt: 'Male hundert Punkte.', blocks: [{ type: 'text' as const, text: 'Es sind 100.' }] }
  expect(searchTasks([...pool, example], 'mathematik', ' HUNDERT   punkte ')).toEqual([example])
  expect(taskMatches(example, 'hundert 100')).toEqual([example.prompt, 'Es sind 100.'])
  expect(taskMatches(example, '10')).toBeNull()
})

it('verknüpft mehrere Themen und lässt nur Aufgaben mit gültigem Lehrplanthema zu', () => {
  expect(searchTasks(pool, 'mathematik', '', ['mathematik/2.2', 'mathematik/2.4']).map(t => t.id))
    .toEqual(['muster', 'figuren'])
  expect(searchTasks(pool, 'mathematik', 'Dreieck', ['mathematik/2.2', 'mathematik/2.4']).map(t => t.id))
    .toEqual(['figuren'])
  expect(searchTasks(pool, 'mathematik', '', ['mathematik/4.2'])).toEqual([])
  expect(taskSchema.safeParse({ ...pool[0], topicId: undefined }).success).toBe(false)
})

it('akzeptiert weder doppelte Kennungen noch ungültige Daten oder externe Bilder', () => {
  const task = pool[0]
  expect(bankSchema.safeParse({ format: 'probenmaker-aufgaben', version: 1, grade: 1, tasks: [task, task] }).success).toBe(false)
  for (const patch of [
    { points: -1 }, { topicId: 'mathematik/42' }, { card: '4a' },
    { blocks: [{ type: 'house', roof: 8, left: [10] }] },
    { blocks: [{ type: 'image', data: 'https://example.com/image.jpg', alt: 'Foto', heightMm: 30 }] },
    { blocks: [{ type: 'counters', mode: 'color', pairs: [[7, 4]] }] },
  ]) expect(taskSchema.safeParse({ ...task, ...patch }).success).toBe(false)
})
