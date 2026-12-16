import { expect, it } from 'vitest'
import { newExam } from '../probe'
import { fillExample, mergePool, pool, searchTasks, taskMatches, updatedCopy } from './catalog'
import { bankSchema, taskSchema } from './schema'

it('behält lokale Aufgaben samt Material, wenn ein Update Vorlagen ändert, entfernt oder ergänzt', () => {
  const [first, second, third] = pool
  const local = [
    { ...first, prompt: 'Mein Auftrag zum Streifen.' },
    { ...second, prompt: 'Meine Plättchen.' },
    { ...third, id: 'eigene-aufgabe', prompt: 'Meine eigene Aufgabe.' },
  ]
  const release = [
    { ...third, prompt: 'Neuer Standard für eine unveränderte Aufgabe.' },
    { ...first, prompt: 'Neuer Auftrag.', blocks: third.blocks, points: 6 },
    { ...second, id: 'neue-aufgabe' },
  ]
  const merged = mergePool(local, release)
  expect(merged.tasks).toEqual([local[1], local[2], release[0], local[0], release[2]])
  expect(merged.local.get(first.id)).toBe('customized')
  expect(merged.local.get(second.id)).toBe('personal')
  expect(merged.local.has(third.id)).toBe(false)
  expect(searchTasks(merged.tasks, 'mathematik', 'mein auftrag')).toEqual([local[0]])
  expect(release[1].prompt).toBe('Neuer Auftrag.')
  expect(mergePool(local, [second, first]).tasks).toEqual([local[2], local[1], local[0]])
})

it('übernimmt geänderte Aufträge in Beispiele und lässt vorhandene Proben unabhängig', () => {
  const original = fillExample(newExam())
  const task = { ...pool[0], prompt: 'Zähle alle Lücken.' }
  const draft = fillExample(newExam(), mergePool([task]).tasks)
  expect(draft.sections[0].task).toEqual(task)
  expect(updatedCopy(draft)).toBeUndefined()
  draft.sections[0].task!.prompt = 'Nur in dieser Probe.'
  expect(task.prompt).toBe('Zähle alle Lücken.')
  expect(original.sections[0].task).toEqual(pool[0])
  expect(original.sections[0].task!.prompt).not.toBe(task.prompt)
})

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
