import { expect, it } from 'vitest'
import { pool } from '../tasks/catalog'
import type { Task } from '../tasks/schema'
import { hash } from './contract'
import { compare, merge } from './merge'
import { active, basis, edit, emptyEntry, type Entry } from './state'

const task = (prompt: string): Task => ({ ...pool[0], prompt })
function setup(a: Task, b: Task): Entry {
  const entry = { ...emptyEntry(a.id), central: a }
  edit(entry, b)
  return entry
}

it.each([
  ['A', 'A', 'A', 'A', false], ['A', 'A', 'B', 'B', false],
  ['A', 'B', 'A', 'B', false], ['A', 'B', 'B', 'B', false],
  ['A', 'B', 'C', 'B', true], [null, 'B', 'C', 'B', true],
] as const)('Basis %s, lokal %s, zentral %s', (base, here, there, value, conflict) => {
  const origin = base ? basis(base) : { baseHash: null }
  expect(compare(origin, here, there)).toEqual({ value, conflict })
  const entry = setup(task('A'), task(here))
  if (!base) entry.bases.prompt = origin
  const next = merge(entry, task(there))
  expect(active(next)?.prompt).toBe(value)
  expect(next.conflicts.includes('prompt')).toBe(conflict)
  expect(merge(JSON.parse(JSON.stringify(next)), task(there))).toEqual(next)
})

it('erhält Varianten, gleicht sich an und übernimmt danach weitere Änderungen', () => {
  let row = setup(task('A'), task('B'))
  for (const prompt of ['C', 'D']) {
    row = merge(row, { ...task(prompt), title: 'Titel ' + prompt })
    expect(row.local).toMatchObject({ title: 'Titel ' + prompt, prompt: 'B' })
    expect(merge(row, row.central)).toEqual(row)
    expect(row.bases.prompt.baseHash).toBe(hash('A'))
  }
  expect(row.variants.map(item => item?.prompt)).toEqual(expect.arrayContaining(['B', 'C', 'D']))
  row = merge(row, task('B'))
  expect(row.local).toBeUndefined()
  expect(active(merge(row, task('E')))?.prompt).toBe('E')
})

it('unterscheidet Löschung, lokale Änderung und Wiederherstellung', () => {
  const row = setup(task('A'), task('B'))
  expect(active(merge(setup(task('A'), task('A'))))).toBeUndefined()
  const deleted = merge(row)
  expect(deleted.local).toEqual(task('B'))
  expect(merge(deleted)).toEqual(deleted)
  const restored = merge(deleted, { ...task('C'), title: 'Neu' })
  expect(restored.local).toMatchObject({ prompt: 'B', title: 'Neu' })
  edit(restored, restored.central)
  expect(restored.local).toBeUndefined()
})

it('ordnet eingefügte, verschobene und entfernte Blöcke nach ID zu', () => {
  const block = (id: string, text = id) => ({ id, type: 'text' as const, text })
  const initial = { ...task('A'), blocks: [block('a'), block('b')] }
  const changed = { ...initial, blocks: [block('a', 'anders'), block('b')] }
  const shorter = { ...initial, blocks: [block('b')] }
  const row = setup(initial, changed)
  const moved = { ...initial, blocks: [block('b'), block('c'), block('a')] }
  expect(merge(row, moved).local?.blocks).toEqual([block('b'), block('c'), block('a', 'anders')])
  expect(merge(merge(row, shorter), shorter)).toEqual(merge(row, shorter))
  expect(merge(row, shorter).local).toEqual(changed)
  expect(merge(setup(initial, shorter), changed).local).toEqual(shorter)
  expect(merge(setup(initial, shorter), shorter).local).toBeUndefined()
})

it('verwirft keine Werte bei unvereinbaren Tabellenänderungen', () => {
  const table = (rows: string[][], headers?: string[]): Task => ({ ...task('A'),
    blocks: [{ id: 'tab', type: 'table', rows, ...(headers ? { headers } : {}) }] })
  const a = table([['a', 'b']]), b = table([['a', 'b']], ['X', 'Y'])
  const c = table([['a', 'b', 'c']])
  const invalid = merge(setup(a, b), c)
  expect(invalid.retry).toBe(true)
  expect(invalid.local).toEqual(b)
  expect(merge(invalid, c)).toEqual(invalid)
  const next = merge(invalid, table([['d', 'e']]))
  expect(next.retry).toBe(false)
  expect(next.local).toEqual(table([['d', 'e']], ['X', 'Y']))
})

it('mischt bei unbekannter Herkunft keine neu zugeordneten Blöcke in die alte Aufgabe', () => {
  const row = { ...emptyEntry(pool[0].id), central: task('A') }
  const old = { ...task('B'), blocks: [{ type: 'text' as const, text: 'Eigenes Material' }] }
  edit(row, old, true)
  const next = merge(row, { ...task('D'), title: 'Neuer Titel' })
  expect(next.local?.blocks).toEqual(row.local?.blocks)
  expect(next.local?.title).toBe('Neuer Titel')
  expect(next.local?.prompt).toBe('B')
  expect(next.central?.blocks).toEqual(pool[0].blocks)
})
