import { expect, it } from 'vitest'
import { pool } from '../tasks/catalog'
import { poolFile, readPoolFile, restore } from './backup'
import { authorize, label } from './delivery'
import { propose } from './patch'
import { edit, initialState } from './state'

it('unterscheidet die Freigabe im privaten Issue von der signierten Übernahme', () => {
  const state = initialState(), row = state.entries.get(pool[0].id)!
  edit(row, { ...pool[0], prompt: 'Wie viele fehlen?' })
  const proposal = authorize(state, propose(row, 0, ['prompt']))
  const delivery = proposal.delivery!
  delivery.state = 'waiting'
  expect(label(proposal)).toBe('Eingang noch nicht bestätigt')
  delivery.remote = proposal.patch.proposalId
  expect(label(proposal)).toBe('Privat eingegangen · Abholung ausstehend')
  delivery.state = 'review'
  expect(label(proposal)).toBe('In Prüfung bei der Redaktion')
  expect(label({ ...proposal, delivery: { ...delivery, state: 'rejected' } })).toBe('Abgelehnt')
  delivery.state = 'merged'
  expect(label(proposal)).toBe('Freigegeben · Bestätigung im Aufgabenpool ausstehend')
  expect(proposal.accepted).toEqual([])
  proposal.accepted.push({ version: 1, revision: 1, path: 'prompt', proposalId: proposal.patch.proposalId,
    taskId: row.id, resultHash: proposal.hashes.prompt, submittedHash: proposal.hashes.prompt })
  expect(label(proposal)).toBe('Übernommen')
})

it('behält eine Freigabe je Fassung und stellt keine Versandberechtigung wieder her', async () => {
  const state = initialState(), row = state.entries.get(pool[0].id)!
  edit(row, { ...pool[0], prompt: 'B', title: 'Neuer Titel' })
  const select = () => propose(row, 0, ['prompt', 'title'])
  const original = authorize(state, select())
  expect(authorize(state, select())).toEqual(original)
  expect(state.proposals.size).toBe(1)
  edit(row, { ...pool[0], prompt: 'C' })
  expect(authorize(state, select()).patch.proposalId).not.toBe(original.patch.proposalId)
  const { file } = poolFile(state)
  expect(await file.text()).not.toContain(original.delivery!.secret)
  const other = initialState()
  restore(other, await readPoolFile(file))
  for (const proposal of other.proposals.values()) {
    expect(proposal.delivery).toBeUndefined()
    expect(label(proposal)).toBe('Lokal gespeichert')
  }
  for (const [path, status] of [['prompt', 'Teilweise übernommen'], ['title', 'Übernommen']]) {
    original.accepted.push({ version: 1, revision: 1, path, proposalId: original.patch.proposalId, taskId: row.id,
      resultHash: original.hashes[path], submittedHash: original.hashes[path] })
    expect(label(original)).toBe(status)
  }
})
