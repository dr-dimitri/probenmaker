import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { database, handle, limits, type Policy } from '../server/gate'
import { processOne } from '../server/queue'
import { baseline } from '../server/publication'
import { hash, patchSchema } from '../src/sync/contract'
import { pool } from '../src/tasks/catalog'
import { simulatedRepository } from './queue'
import { catchUp, change, files, publishLocal, requests, restoreTask, revision, settled, snapshot,
  strip, update, url, usePool } from './pool'

const [first] = pool
let db: ReturnType<typeof database>, path: string, policy: Policy, now: number
let state: ReturnType<typeof baseline>, calls: string[]

usePool(async request => {
  const result = await handle(db, policy, request, 'school')
  calls.push(request.method + ' ' + result.status)
  return result
})

test.beforeEach(async ({ page }) => {
  path = join(process.env.HOME!, randomUUID() + '.db')
  db = database(path)
  state = baseline()
  calls = []
  now = Date.now()
  policy = { enabled: () => true, now: () => now, hostname: 'localhost', salt: randomUUID(),
    limits: { ...limits }, state: () => state, warn: () => {},
    verify: async token => ({ success: token.startsWith('simulation-'), action: 'proposal',
      hostname: 'localhost', challenge_ts: new Date(now).toISOString() }) }
  await page.clock.install()
  await page.goto(url + '?offline')
  await revision(page, 0)
})
test.afterEach(() => db.close())

async function submit(page: Page, fields: string[], count: number) {
  await strip(page).locator('summary').click()
  await strip(page).getByText('Änderung vorschlagen').click()
  const dialog = page.getByRole('dialog')
  for (const field of fields) await dialog.getByRole('checkbox', { name: field }).check()
  await dialog.getByText('Zur Prüfung senden').click()
  await expect.poll(() => calls.filter(call => call.startsWith('POST')).length).toBe(count)
  const saved = await settled(page, state.pool.revision)
  expect(saved.proposals).toHaveLength(count)
  const proposal = saved.proposals.find(item => !item.accepted.length)!
  expect(proposal.delivery?.state).toBe('waiting')
  return proposal.patch
}

test('zwei Entwurfs-PRs mit Teilannahme, redaktioneller Änderung und erneut gelieferten Bestätigungen', async ({ page }) => {
  const local = { ...first, prompt: 'B', points: 9, half: true }
  await restoreTask(page, first, local)
  await restoreTask(page, first, local)
  expect((await settled(page, 0)).entry.local).toEqual(local)
  expect(calls).toEqual([])
  const dialog = page.getByRole('dialog')
  const one = await submit(page, ['Auftrag', 'Punkte'], 1)
  await dialog.getByText('Fertig').click()
  expect(one.changes.map(c => c.path).sort()).toEqual(['points', 'prompt'])
  const repo1 = simulatedRepository(one)
  await processOne(db, policy, async () => repo1.provider)
  expect(repo1.writes).toEqual([1, 1, 1])
  state = await publishLocal({ kind: 'approval', version: 1, patch: one, paths: ['prompt'] })
  const partial = await catchUp(page, 1)
  expect(partial.entry.local).toEqual(local)
  expect(partial.entry.central).toEqual({ ...first, prompt: 'B' })
  expect(Object.keys(partial.entry.bases).sort()).toEqual(['half', 'points'])
  expect(partial.proposals[0].accepted).toMatchObject([{ path: 'prompt', revision: 1 }])
  await page.reload()
  expect(await settled(page, 1)).toEqual(partial)
  await page.getByRole('button', { name: 'Poolstand und Sicherung' }).click()
  await expect(dialog).toContainText('Teilweise übernommen')
  await dialog.getByRole('button', { name: 'Schließen' }).click()
  await change(page, 'C')
  const two = await submit(page, ['Auftrag', 'Punkte'], 2)
  await dialog.getByText('Fertig').click()
  expect(two.proposalId).not.toBe(one.proposalId)
  expect(two.changes.find(c => c.path === 'prompt')?.baseHash).toBe(hash('B'))
  const repo2 = simulatedRepository(two, '', 8)
  await processOne(db, policy, async () => repo2.provider)
  expect(repo2.writes).toEqual([1, 1, 1])
  await change(page, 'Spätere Eingabe')
  const edited = { ...first, prompt: 'C', points: 6 }
  state = await publishLocal({ kind: 'approval', version: 1, patch: two, paths: ['prompt', 'points'], edited })
  const reviewed = await catchUp(page, 2)
  expect(reviewed.entry.central).toEqual(edited)
  expect(reviewed.entry.local).toEqual({ ...local, prompt: 'Spätere Eingabe' })
  expect(reviewed.entry.bases.prompt.value).toBe('C')
  expect(reviewed.entry.confirmed).toEqual({ prompt: 2, points: 2 })
  expect(reviewed.entry.variants).toEqual([reviewed.entry.local, edited])
  expect(reviewed.proposals.find(p => p.patch.proposalId === two.proposalId)?.accepted).toContainEqual(
    expect.objectContaining({ path: 'points', submittedHash: hash(9), resultHash: hash(6) }))
  // The missing delta forces the signed full file to replay the old B receipt
  // after C has already established the newer field basis.
  state = await publishLocal(update('D', 'Späterer Titel'))
  const head = JSON.parse(files.get('manifest.json')!.toString())
  files.delete('3-' + head.deltas[2].digest + '.json')
  const replay = await catchUp(page, 3, 2)
  expect(requests.at(-1)).toBe('3-' + head.full.digest + '.json')
  expect(replay.proposals).toEqual(reviewed.proposals)
  expect(replay.meta.receipts).toHaveLength(3)
  expect(replay.entry.local).toEqual({ ...reviewed.entry.local, title: 'Späterer Titel' })
  expect(replay.entry.bases).toEqual(reviewed.entry.bases)
  expect(replay.entry.confirmed).toEqual(reviewed.entry.confirmed)
  expect(replay.entry.central?.prompt).toBe('D')
  expect(replay.second.central?.title).toBe('Unabhängig D')
  await page.getByRole('button', { name: 'Poolstand und Sicherung' }).click()
  await expect(dialog).toContainText('Redaktionell geändert')
  await expect(dialog).toContainText('Teilweise übernommen')
  state = await publishLocal(update('E', 'Folgetitel'))
  const final = await catchUp(page, 4)
  expect(final.entry.local).toEqual({ ...reviewed.entry.local, title: 'Folgetitel' })
  expect(final.proposals).toEqual(replay.proposals)
  expect(calls.filter(call => call.startsWith('POST'))).toEqual(['POST 202', 'POST 202'])
  expect(db.prepare('SELECT pr FROM jobs ORDER BY pr').all()).toEqual([{ pr: 7 }, { pr: 8 }])
})

test('Dienstsperre, Spamgrenze und Antwortverlust nach PR-Erstellung lassen Pool und Vorschlag intakt', async ({ page }) => {
  policy.enabled = () => false
  await change(page, 'Freigegebener Text')
  const patch = await submit(page, ['Auftrag'], 1)
  expect(calls).toEqual(['GET 404', 'POST 503'])
  const download = page.waitForEvent('download')
  await page.getByRole('dialog').getByText('JSON exportieren').click()
  expect(JSON.parse(await readFile(await (await download).path(), 'utf8'))).toEqual(patch)
  await change(page, 'Lokal weitergeschrieben')
  state = await publishLocal(update(first.prompt))
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  const offline = await settled(page, 1)
  expect(offline.entry.local?.prompt).toBe('Lokal weitergeschrieben')
  expect(offline.second.central?.title).toBe('Unabhängig ' + first.prompt)
  policy.enabled = () => true
  policy.limits.queue = 0
  await page.clock.fastForward(61_000)
  await expect.poll(() => calls.at(-1)).toBe('POST 429')
  const limited = await settled(page, 1)
  expect(limited.proposals[0].patch).toEqual(patch)
  expect(db.prepare('SELECT id FROM jobs').all()).toEqual([])
  policy.limits.queue = limits.queue
  await page.clock.fastForward(61_000)
  await expect.poll(() => calls.at(-1)).toBe('POST 202')
  const accepted = await settled(page, 1)
  expect(accepted.proposals[0].delivery?.remote).toBe(patch.proposalId)
  const job = db.prepare('SELECT patch FROM jobs').get()!
  const queued = patchSchema.parse(JSON.parse(String(job.patch)))
  expect(queued).toEqual(patch)
  const repo = simulatedRepository(queued, 'pr')
  await processOne(db, policy, async () => repo.provider)
  expect(repo.writes).toEqual([1, 1, 1])
  expect(db.prepare('SELECT state FROM jobs').get()?.state).toBe('waiting')
  db.close()
  db = database(path)
  now += 60_000
  await processOne(db, policy, async () => repo.provider)
  expect(db.prepare('SELECT id,state,pr FROM jobs').all()).toEqual([{ id: patch.proposalId, state: 'review', pr: 7 }])
  expect(db.prepare('SELECT expires FROM lock').get()?.expires).toBe(0)
  await page.reload()
  await revision(page, 1)
  await page.clock.fastForward(16_000)
  await expect.poll(async () => (await snapshot(page)).proposals[0].delivery?.state).toBe('review')
  state = await publishLocal({ version: 1, kind: 'approval', patch: queued, paths: ['prompt'] }, update('Folgestand'))
  const final = await catchUp(page, 3, 2)
  expect(final.entry.local?.prompt).toBe('Lokal weitergeschrieben')
  expect(final.entry.bases.prompt.value).toBe('Freigegebener Text')
  expect(final.entry.central?.prompt).toBe('Folgestand')
  expect(final.proposals).toMatchObject([{ patch, accepted: [{ path: 'prompt', revision: 2 }] }])
  const count = requests.length
  await page.clock.fastForward(300_000)
  await expect.poll(() => requests.length).toBe(count + 1)
  const unchanged = await settled(page, 3)
  expect(requests.slice(count)).toEqual(['manifest.json'])
  expect(unchanged.proposals).toEqual(final.proposals)
  expect(unchanged.entry).toEqual(final.entry)
  expect(repo.writes).toEqual([1, 1, 1])
  expect(calls.filter(call => call.startsWith('POST'))).toEqual(['POST 503', 'POST 429', 'POST 202'])
})
