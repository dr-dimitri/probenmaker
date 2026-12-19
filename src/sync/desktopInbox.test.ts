import { invoke } from '@tauri-apps/api/core'
import { expect, it, vi } from 'vitest'
import { addTask, newExam } from '../probe'
import { pool } from '../tasks/catalog'
import { changedTasks } from './changes'
import { trackEdit } from './drafts'
import { initialState } from './state'
import { desktopInbox } from './desktopInbox'
import { inbox } from './inbox'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))

it('überträgt nur den ausgewählten Vorschlag und verwirft Proben und fremde Dienstadressen', async () => {
  const draft = addTask(addTask(newExam(), pool[0]), pool[1])
  draft.title = 'Privater Titel'
  draft.date = '2026-04-15'
  draft.sections = draft.sections.map((s, i) => !s.task ? s : trackEdit(s, {
    ...s, task: { ...s.task, prompt: i ? 'Privater Auftrag' : 'Was fehlt?' },
  }, pool[i]))
  const patch = changedTasks(draft, initialState())[0][0].proposal!.patch
  const headers = { 'X-Status-Secret': 'test', 'X-Proof': 'token' }
  const body = JSON.stringify(patch)
  vi.mocked(invoke).mockResolvedValue([202, '{"state":"waiting"}', null])
  const result = await desktopInbox(inbox + '/api/proposals', { headers, body })
  expect(result.status).toBe(202)
  expect(invoke).toHaveBeenCalledWith('inbox_request', {
    secret: 'test', request: { kind: 'proposal', proof: 'token', data: body },
  })
  expect(body).toContain('Was fehlt?')
  expect(body).not.toMatch(/Privater|2026-04-15/)
  await expect(desktopInbox(inbox + '/api/proposals', { headers, body: JSON.stringify(draft) })).rejects.toThrow()
  await expect(desktopInbox('https://example.org/api/proposals', { headers, body })).rejects.toThrow()
  await expect(desktopInbox(inbox + '/api/proposals', { headers, body, signal: AbortSignal.abort() })).rejects.toThrow()
  expect(invoke).toHaveBeenCalledTimes(1)
})
