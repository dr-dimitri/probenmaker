import { expect, it } from 'vitest'
import { newExam } from '../probe'
import { fillExample, pool } from '../tasks/catalog'
import { applyRelease, confirmations } from './accept'
import { poolFile, readPoolFile, restore } from './backup'
import { propose, review, storeProposal } from './patch'
import { active, catalogFor, edit, initialState } from './state'

it('gleicht eine Sicherung mit einem neueren zentralen Stand ab, ohne erneut zu senden', async () => {
  const local = initialState(), [first] = pool
  const row = local.entries.get(first.id)!
  edit(row, { ...first, prompt: 'B' })
  const proposal = propose(row, 0, ['prompt'])
  storeProposal(local, proposal)
  const backup = await readPoolFile(poolFile(local).file)
  const current = initialState()
  const receipts = confirmations(review({ pool: { version: 1, revision: 0, previous: null, tasks: [first],
    deleted: [], receipts: [] }, decisions: {} }, proposal.patch), 1)
  applyRelease(current, { version: 1, revision: 1, previous: 0, tasks: [{ ...first, prompt: 'B' }], deleted: [], receipts })
  applyRelease(current, { version: 1, revision: 2, previous: 1, tasks: [{ ...first, prompt: 'D' }], deleted: [], receipts: [] })
  for (let i = 0; i < 2; i++) {
    restore(current, backup)
    expect(active(current.entries.get(first.id)!)?.prompt).toBe('D')
    expect(catalogFor(current).tasks.filter(task => task.id === first.id)).toHaveLength(1)
    expect(current.proposals.size).toBe(1)
    expect(current.proposals.get(proposal.patch.proposalId)?.accepted).toEqual(receipts)
  }
  const bad = structuredClone(backup)
  bad.entries[0].local!.points = -1
  await expect(readPoolFile(new Blob([JSON.stringify(bad)]))).rejects.toThrow()
})

it('erhält bei der Wiederherstellung eine jüngere lokale Änderung und zeigt vorhandene Beispiele', async () => {
  const state = initialState()
  const row = state.entries.get(pool[0].id)!
  edit(row, { ...pool[0], prompt: 'B' })
  const file = poolFile(state).file
  edit(row, { ...pool[0], prompt: 'C' })
  restore(state, await readPoolFile(file))
  expect(row.local?.prompt).toBe('C')
  expect(row.variants[0]?.prompt).toBe('B')
  expect(fillExample(newExam(), []).sections).toHaveLength(0)
  expect(fillExample(newExam(), [row.local!]).sections[0].task?.prompt).toBe('C')
})
