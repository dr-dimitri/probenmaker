import { expect, it } from 'vitest'
import { backup, readBackup } from '../files'
import { addSpace, addTask, newExam, type Section } from '../probe'
import { pool } from '../tasks/catalog'
import type { Task } from '../tasks/schema'
import { applyRelease, confirmations } from './accept'
import { poolFile, readPoolFile, restore } from './backup'
import { changedTasks } from './changes'
import { authorize, authorizedProposal } from './delivery'
import { trackEdit } from './drafts'
import { review, storeProposal } from './patch'
import { edit, emptyEntry, initialState } from './state'

const [first, second] = pool
function change(section: Section, patch: Partial<Task>) {
  if (!section.task) throw new Error('Fehlende Aufgabe')
  return trackEdit(section, { ...section, task: { ...section.task, ...patch } }, first)
}

it('erkennt nur geänderte Felder, auch nach Sicherung, und ignoriert zurückgenommene Eingaben', async () => {
  const state = initialState()
  const draft = addSpace(addTask(addTask(newExam(), first), second), 'lines')
  draft.title = 'Persönlicher Titel'
  draft.date = '2026-03-19'
  draft.sections[1].pageBreak = true
  draft.sections[2].points = 2
  expect(changedTasks(draft, state)).toEqual([])
  const blocks = [{ ...first.blocks[0], type: 'tens' as const, filled: [4, 5, 6] }]
  const edited = change(draft.sections[0], { prompt: 'Rechne.', blocks })
  draft.sections[0] = { ...edited, points: 0 }
  const saved = await readBackup(backup(draft).file)
  const updated = { ...first, title: 'Neuer zentraler Titel' }
  applyRelease(state, { version: 1, revision: 1, previous: 0, tasks: [updated], deleted: [], receipts: [] })
  const groups = changedTasks(saved, state)
  expect(groups).toHaveLength(1)
  const { task, proposal } = groups[0][0]
  expect(task).toMatchObject({ title: updated.title, points: 0, prompt: 'Rechne.', blocks })
  expect(proposal?.patch.changes.map(change => change.path).sort()).toEqual([
    'blocks/' + first.blocks[0].id + '/filled', 'points', 'prompt',
  ])
  expect(JSON.stringify(proposal?.patch)).not.toMatch(/Persönlicher|2026-03|Neuer zentraler|pageBreak|draftBases/)
  expect(state.entries.get(first.id)?.local).toBeUndefined()
  expect(saved.sections[0].task?.title).toBe(first.title)
  saved.sections[0] = change(edited, first)
  expect(changedTasks(saved, state)).toEqual([])
})

it('erhält bei alten Probendateien ohne Blockkennungen die Zuordnung vor der ersten Änderung', () => {
  const state = initialState()
  const old = addTask(newExam(), first)
  const section = old.sections[0]
  if (!section.task) throw new Error('Fehlende Aufgabe')
  delete section.draftBases
  delete section.task.blocks[0].id
  section.task.prompt = 'Alter eigener Auftrag'
  expect(changedTasks(old, state)[0][0].proposal?.patch.changes).toMatchObject([{ path: 'prompt' }])
  old.sections[0] = change(section, { blocks: [{ type: 'tens', filled: [1, 2, 3] }] })
  const changes = changedTasks(old, state)[0][0].proposal!.patch.changes
  expect(changes.map(item => item.path)).toEqual(['prompt', 'blocks/' + first.blocks[0].id + '/filled'])
})

it('führt gleiche Fassungen zusammen und hält unterschiedliche Entwurfs- und Pooltexte getrennt', () => {
  const state = initialState()
  const entry = state.entries.get(first.id)!
  edit(entry, { ...first, prompt: 'Im Pool' })
  const draft = addTask(newExam(), first)
  draft.sections[0] = change(draft.sections[0], { prompt: 'Im Pool' })
  expect(changedTasks(draft, state)[0]).toHaveLength(1)
  draft.sections[0] = change(draft.sections[0], { prompt: 'Im Entwurf' })
  const other = pool.find(task => task.topicId.startsWith('deutsch/'))!
  edit(state.entries.get(other.id)!, { ...other, prompt: 'Im anderen Fach' })
  const personal = emptyEntry('eigene')
  edit(personal, { ...first, id: personal.id })
  state.entries.set(personal.id, personal)
  const groups = changedTasks(draft, state)
  expect(groups).toHaveLength(3)
  expect(groups[0].map(item => item.task.prompt)).toEqual(['Im Entwurf', 'Im Pool'])
  expect(groups[1][0].task.prompt).toBe('Im anderen Fach')
  expect(groups[2][0].proposal?.patch.create).toBe(true)
  expect(entry.local?.prompt).toBe('Im Pool')
  expect(state.proposals.size).toBe(0)
})

it('kann einen Entwurfsvorschlag sichern, einmalig autorisieren und ohne lokale Pooländerung bestätigen', async () => {
  const state = initialState()
  const draft = addTask(newExam(), first)
  draft.sections[0] = change(draft.sections[0], { prompt: 'Rechne.' })
  const proposal = changedTasks(draft, state)[0][0].proposal!
  storeProposal(state, proposal)
  const sent = authorize(state, proposal)
  const id = proposal.patch.proposalId
  expect(state.proposals.get(id)?.delivery?.state).toBe('challenge')
  expect(authorizedProposal(state, changedTasks(draft, state)[0][0].proposal!)).toEqual(sent)
  expect(state.entries.get(first.id)?.local).toBeUndefined()
  const restored = initialState()
  restore(restored, await readPoolFile(poolFile(state).file))
  expect(restored.proposals.get(id)?.patch).toEqual(proposal.patch)
  expect(restored.proposals.get(id)?.delivery).toBeUndefined()
  const result = review({ decisions: {}, pool: { version: 1, revision: 0, previous: null, tasks: [first],
    deleted: [], receipts: [] } }, proposal.patch)
  applyRelease(state, { version: 1, revision: 1, previous: 0, tasks: [result.task!], deleted: [],
    receipts: confirmations(result, 1) })
  expect(changedTasks(draft, state)).toEqual([])
  expect(state.proposals.get(id)?.accepted).toHaveLength(1)
  expect(state.entries.get(first.id)?.local).toBeUndefined()
})
