import { expect, it } from 'vitest'
import { pool } from '../tasks/catalog'
import { applyRelease, confirmations } from './accept'
import { hash, type Receipt, type Release } from './contract'
import { propose, review, storeProposal } from './patch'
import { active, edit, emptyEntry, initialState } from './state'
import reserved from './reserved.json'

const task = (prompt: string) => ({ ...pool[0], prompt })
const { id } = pool[0]
function submitted() {
  const state = initialState(), row = state.entries.get(id)!
  row.central = task('A')
  edit(row, task('B'))
  const proposal = propose(row, 0, ['prompt'])
  storeProposal(state, proposal)
  const checked = review({ pool: delta(0, 'A', []), decisions: {} }, proposal.patch)
  return { state, row, proposal, receipt: confirmations(checked, 1)[0] }
}
function delta(revision: number, prompt: string, receipts: Receipt[]): Release {
  return { version: 1, revision, previous: revision - 1, tasks: [task(prompt)], deleted: [], receipts }
}

it.each([
  ['', 'B', 'B'], ['C', 'B', 'C'], ['A', 'B', 'A'], ['CB', 'B', 'B'],
  ['', 'D', 'D'], ['C', 'D', 'C'], ['A', 'D', 'A'], ['', 'X', 'B'], ['A', 'X', 'A'],
])('nach B folgt lokal %s und zentral %s', (later, incoming, expected) => {
  const { state, row, receipt, proposal } = submitted()
  for (const prompt of later) edit(row, task(prompt))
  if (incoming === 'X') receipt.resultHash = hash('X')
  const full: Release = { ...delta(2, incoming, [receipt]), previous: null, deleted: reserved,
    tasks: [task(incoming), ...pool.slice(1)] }
  const restart = structuredClone(state)
  applyRelease(restart, full)
  const after = structuredClone(restart)
  applyRelease(restart, full)
  expect(restart).toEqual(after)
  const result = restart.entries.get(id)!
  expect(active(result)?.prompt).toBe(expected)
  expect(restart.proposals.get(proposal.patch.proposalId)?.accepted).toEqual([receipt])
  if (expected !== incoming && incoming !== 'X') expect(result.bases.prompt).toEqual({ value: 'B', baseHash: hash('B') })
  if (expected === incoming) {
    applyRelease(restart, delta(3, 'E', []))
    expect(active(restart.entries.get(id)!)?.prompt).toBe('E')
  }
})

it('beachtet bei mehreren Vorschlägen die neueste wirksame Bestätigung', () => {
  const { state, row, receipt } = submitted()
  edit(row, task('C'))
  const other = propose(row, 0, ['prompt'])
  storeProposal(state, other)
  edit(row, task('E'))
  const latest = { ...receipt, proposalId: other.patch.proposalId, submittedHash: hash('C'), resultHash: hash('C'), revision: 2 }
  applyRelease(state, { ...delta(2, 'D', [latest, receipt, latest]), previous: null,
    tasks: [task('D'), ...pool.slice(1)], deleted: reserved })
  applyRelease(state, delta(3, 'F', [receipt]))
  expect(state.entries.get(id)?.local?.prompt).toBe('E')
  expect(state.entries.get(id)?.bases.prompt.value).toBe('C')
  expect(other.accepted).toHaveLength(1)
})

it('unpassende Bestätigungen und fehlende Antworten lassen Abweichungen aktiv', () => {
  const { state, receipt, proposal } = submitted()
  applyRelease(state, delta(1, 'D', [{ ...receipt, path: 'title' }, { ...receipt, submittedHash: hash('X') },
    { ...receipt, proposalId: crypto.randomUUID() }]))
  expect(proposal.accepted).toHaveLength(0)
  expect(state.entries.get(id)?.local?.prompt).toBe('B')
})

it('übernimmt eine neue ID genau einmal, auch mit späterer Änderung', () => {
  const state = initialState(), entry = emptyEntry('neu')
  state.entries.set(entry.id, entry)
  const own = { ...task('B'), id: entry.id }
  edit(entry, own)
  const proposal = propose(entry, 0, Object.keys(entry.edits))
  storeProposal(state, proposal)
  const receipts = confirmations(review({ pool: delta(0, 'A', []), decisions: {} }, proposal.patch), 1)
  edit(entry, { ...own, prompt: 'C' })
  applyRelease(state, { ...delta(1, 'A', receipts), tasks: [own] })
  expect(state.entries.get(entry.id)?.local?.prompt).toBe('C')
  expect(state.meta.order.filter(id => id === entry.id)).toHaveLength(1)
})

it('löst nur tatsächlich übernommene Felder auf', () => {
  const { state, row } = submitted()
  edit(row, { ...task('B'), title: 'Neuer Titel' })
  const proposal = propose(row, 0, ['prompt', 'title'])
  storeProposal(state, proposal)
  const checked = review({ pool: delta(0, 'A', []), decisions: {} }, proposal.patch, ['title'])
  const receipts = confirmations(checked, 1)
  applyRelease(state, { ...delta(1, 'A', receipts), tasks: [checked.task!] })
  expect(proposal.accepted.map(r => r.path)).toEqual(['title'])
  expect(state.entries.get(id)?.local).toMatchObject({ title: 'Neuer Titel', prompt: 'B' })
  expect(Object.keys(state.entries.get(id)!.bases)).toEqual(['prompt'])
})
