import { expect, it } from 'vitest'
import { inspect } from '../../server/validation'
import { pool } from '../tasks/catalog'
import { hash } from './contract'
import { propose, review, storeProposal, type ReviewState } from './patch'
import { edit, emptyEntry, initialState } from './state'

const [first, second] = pool
const state = initialState()
const row = state.entries.get(first.id)!
edit(row, { ...first, prompt: 'Neuer Auftrag', title: 'Privater Titel' })
edit(state.entries.get(second.id)!, { ...second, prompt: 'Privater Auftrag' })
const proposal = propose(row, 0, ['prompt'])
const { patch } = proposal
const origin: ReviewState = { pool: { version: 1, revision: 1, previous: null, tasks: [first], deleted: [], receipts: [] }, decisions: {} }

it('exportiert nur bestätigte Felder, niemals die lokale Historie', async () => {
  expect(patch.changes).toEqual([{ path: 'prompt', baseHash: hash(first.prompt), op: 'set', value: 'Neuer Auftrag' }])
  expect(JSON.stringify(patch)).not.toMatch(/Privater|acht-legen|edits|accepted/)
  const newer = { ...first, title: 'Aktuell' }
  const input = { ...origin, pool: { ...origin.pool, tasks: [newer] } }
  const result = await inspect(input, Buffer.from(JSON.stringify(patch)))
  expect(result.task).toEqual({ ...newer, prompt: 'Neuer Auftrag' })
  expect(input.pool.tasks[0]).toEqual(newer)
  const other = { ...newer, prompt: 'Fremder Auftrag' }
  const conflict = review({ ...origin, pool: { ...origin.pool, tasks: [other] } }, patch)
  expect(conflict.approved).toHaveLength(0)
  expect(conflict.report[0]).toMatchObject({ status: 'conflict', current: other.prompt, proposed: 'Neuer Auftrag' })
  expect(conflict.task).toEqual(other)
})

it('behandelt Dateiwiederholung und ID-Kollisionen getrennt', () => {
  const personal = emptyEntry('selbst')
  edit(personal, { ...first, id: personal.id })
  const created = propose(personal, 0, Object.keys(personal.edits))
  storeProposal(state, created)
  storeProposal(state, created)
  expect(state.proposals.size).toBe(1)
  const result = review(origin, created.patch)
  const next = { pool: { ...origin.pool, tasks: [first, result.task!] },
    decisions: { [created.patch.proposalId]: result.decision } }
  expect(review(next, created.patch).approved).toHaveLength(0)
  expect(() => review(next, { ...created.patch, baseRevision: 1 })).toThrow()
  expect(() => review(next, { ...created.patch, proposalId: crypto.randomUUID() })).toThrow()
})

it('prüft jeden Vorschlag vor der Übernahme', () => {
  for (const change of [{ path: 'topicId', value: 'ungültig' }, { path: 'title', op: 'remove' },
    { path: 'foo' }, { path: 'points', value: -1 }, { path: 'blocks/x/data', value: 'a'.repeat(3_000_001) }]) {
    expect(() => review(origin, { ...patch, changes: [{ ...patch.changes[0], ...change }] })).toThrow()
  }
  expect(review(origin, patch).approved).toHaveLength(1)
})
