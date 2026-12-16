import { expect, it } from 'vitest'
import { pool } from '../tasks/catalog'
import { assemble, fields, hash, identify, patchSchema, releaseSchema } from './contract'

it('unterscheidet fehlende Werte, Texte und Arraypositionen', () => {
  expect(hash({ b: 2, a: 1 })).toBe(hash({ a: 1, b: 2 }))
  const values = [null, undefined, '', 0, '0', false, 'ä\n', 'ä\r\n', [1, 2], [2, 1]]
  expect(new Set(values.map(hash)).size).toBe(values.length)
})

it('erhält IDs beim Einfügen und weist mehrdeutige Felder ab', () => {
  for (const task of pool) expect(assemble(task.id, fields(task))).toEqual(task)
  const [task] = pool
  const next = identify({ ...task, blocks: [{ type: 'text', text: 'Neu' }, ...task.blocks] })
  expect(next.blocks[1]).toEqual(task.blocks[0])
  expect(() => identify({ ...task, blocks: [...task.blocks, ...task.blocks] })).toThrow()
  const op = { path: 'prompt', baseHash: hash('A'), op: 'set', value: 'B' }
  const patch = { format: 'probenmaker-vorschlag', version: 1, proposalId: crypto.randomUUID(),
    taskId: task.id, baseRevision: 0, create: false, changes: [op] }
  expect(patchSchema.parse(patch)).toEqual(patch)
  for (const invalid of [{ version: 2 }, { changes: [op, op] }, { changes: [{ ...op, path: 'blocks/0' }] }]) {
    expect(patchSchema.safeParse({ ...patch, ...invalid }).success).toBe(false)
  }
  const release = { version: 1, revision: 1, previous: 0, tasks: [task, { ...task, id: 'auch' }], deleted: [], receipts: [] }
  expect(releaseSchema.parse(release).tasks).toHaveLength(2)
  expect(releaseSchema.safeParse({ ...release, deleted: [task.id] }).success).toBe(false)
})
