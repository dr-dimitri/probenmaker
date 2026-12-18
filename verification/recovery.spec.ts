import { expect, test, type Page } from '@playwright/test'
import { pool } from '../src/tasks/catalog'
import { hash } from '../src/sync/contract'
import { catchUp, change, delayReceipt, exportPrompt, files, publishLocal, requests, restoreTask, revision, sent, settled,
  snapshot, strip, update, url, usePool } from './pool'

usePool()
const [first] = pool
const release = (task: typeof first, step: number) => ({
  kind: 'update', version: 1, tasks: [task, { ...pool[1], title: 'Stand ' + step }], deleted: [],
})

async function start(page: Page) {
  await page.clock.install()
  await page.goto(url + '?offline')
  await revision(page, 0)
  expect(requests).toEqual([])
}

test('verschobene Blöcke, entferntes Feld und wiederhergestellte Aufgabe behalten ihre Zuordnung', async ({ page }) => {
  await start(page)
  const a = { id: 'a', type: 'text' as const, text: 'Original' }
  const b = { id: 'b', type: 'text' as const, text: 'Unabhängig' }
  const local = { ...a, text: 'Eigene Fassung' }
  const original = { ...first, half: true, blocks: [a, b] }
  await publishLocal(release(original, 1))
  await catchUp(page, 1)
  await restoreTask(page, original, { ...original, blocks: [local, b] }, 1)
  await strip(page).locator('.task-row').click()
  const draft = page.locator('.draft-card')
  await draft.getByRole('spinbutton').fill('13')
  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('Gespeichert')
  const before = await settled(page, 1)
  expect(before.probes).toMatchObject([{ probe: { sections: [{ task: { blocks: [local, b] }, points: 13 }] } }])
  const moved = { ...first, blocks: [b, a] }
  await publishLocal(release(moved, 2))
  const reordered = await catchUp(page, 2)
  expect(reordered.entry.local).toEqual({ ...moved, blocks: [b, local] })
  expect(reordered.entry.bases).toEqual({ 'blocks/a/text': { value: a.text, baseHash: hash(a.text) } })
  expect(reordered.probes).toEqual(before.probes)
  await publishLocal({ kind: 'update', version: 1, tasks: [], deleted: [first.id] })
  const deleted = await catchUp(page, 3)
  expect(deleted.meta.order).not.toContain(first.id)
  expect(deleted.entry.central).toBeUndefined()
  expect(deleted.entry.local).toEqual(reordered.entry.local)
  expect(deleted.entry.variants).toEqual([reordered.entry.local, null])
  expect(deleted.probes).toEqual(before.probes)
  await expect(strip(page)).toContainText('Zentral entfernt')
  const next = { ...b, text: 'Neues Material' }
  const restored = { ...first, blocks: [next, { ...a, text: 'Redaktion' }] }
  await publishLocal({ ...release(restored, 4), restore: [first.id] })
  const result = await catchUp(page, 4)
  expect(result.entry.local).toEqual({ ...first, blocks: [next, local] })
  expect(result.entry.central).toEqual(restored)
  expect(result.entry.variants).toEqual([...deleted.entry.variants, result.entry.local, restored])
  expect(result.entry.conflicts).toEqual(['blocks/a/text'])
  expect(result.meta.order).toContain(first.id)
  expect(result.probes).toEqual(before.probes)
  expect(result.proposals).toEqual([])
  await expect(strip(page)).toHaveCount(1)
  await expect(draft.getByRole('spinbutton')).toHaveValue('13')
  await expect(draft).toContainText('Eigene Fassung')
  await expect(draft).toContainText('Unabhängig')
})

test('eine beschädigte Änderung und unvereinbare Tabellen blockieren keine Folgeversion', async ({ page }) => {
  await start(page)
  const table = (row: string[], headers?: string[]) => ({ ...first, blocks: [{
    type: 'table' as const, id: 'tab', rows: [row], ...(headers ? { headers } : {}),
  }] })
  const original = table(['a', 'b']), local = table(['a', 'b'], ['X', 'Y'])
  await publishLocal(release(original, 1))
  await catchUp(page, 1)
  await restoreTask(page, original, local, 1)
  const wide = table(['c', 'd', 'e'])
  await publishLocal(release(wide, 2))
  const manifest = JSON.parse(files.get('manifest.json')!.toString())
  const broken = '2-' + manifest.deltas[1].digest + '.json'
  files.set(broken, Buffer.from('kaputt'))
  const pending = await catchUp(page, 2, 2)
  expect(requests.slice(-2)).toEqual([broken, '2-' + manifest.full.digest + '.json'])
  expect(pending.entry).toMatchObject({ local, central: wide, retry: true, variants: [local, wide] })
  expect(pending.second.central?.title).toBe('Stand 2')
  await expect(strip(page)).toContainText('Erneute Prüfung')
  await page.reload()
  expect(await settled(page, 2)).toEqual(pending)
  await publishLocal(release(table(['1', '2', '3']), 3))
  const stillPending = await catchUp(page, 3)
  expect(stillPending.entry.retry).toBe(true)
  expect(stillPending.entry.local).toEqual(local)
  expect(stillPending.second.central?.title).toBe('Stand 3')
  await publishLocal(release(table(['f', 'g']), 4))
  const result = await catchUp(page, 4)
  expect(result.entry.retry).toBe(false)
  expect(result.entry.local).toEqual(table(['f', 'g'], ['X', 'Y']))
  expect(result.entry.bases).toEqual({ 'blocks/tab/headers': { baseHash: hash(undefined) } })
  expect(result.entry.variants).toEqual(stillPending.entry.variants)
  expect(result.second.central?.title).toBe('Stand 4')
  expect(result.proposals).toEqual([])
  await expect(strip(page)).not.toContainText('Erneute Prüfung')
})

test('zwei konkurrierende Speicherungen und ein beim Download geschlossener Tab', async ({ context, page }) => {
  await start(page)
  const loading = await context.newPage()
  await loading.addInitScript(() => {
    const fetch = window.fetch
    window.fetch = (input, init) => {
      if ((input instanceof Request ? input.url : String(input)).endsWith('/pool/manifest.json')) {
        document.body.dataset.loading = 'yes'
        return new Promise<Response>(() => {})
      }
      return fetch(input, init)
    }
  })
  await loading.goto(url)
  await loading.waitForFunction(() => document.body.dataset.loading === 'yes')
  expect((await snapshot(page)).locks).toHaveLength(1)
  const other = await context.newPage()
  await other.goto(url + '?offline')
  const editors = [page, other]
  const texts = ['Text aus Tab B', 'Text aus Tab C']
  await Promise.all(editors.map(async (tab, i) => {
    await strip(tab).getByRole('button', { name: 'Auftrag ändern' }).click()
    await tab.getByLabel('Auftrag auf der Probe').fill(texts[i])
  }))
  await Promise.all(editors.map(tab => tab.getByRole('button', { name: 'Im Pool speichern' }).click()))
  await expect.poll(async () => (await snapshot(page)).entry.edits.prompt).toBe(1)
  const winner = texts.indexOf((await snapshot(page)).entry.local!.prompt)
  expect(winner).toBeGreaterThanOrEqual(0)
  await expect(editors[winner].getByRole('dialog')).toHaveCount(0)
  const rejected = editors[1 - winner]
  await expect(rejected.getByRole('alert')).toContainText('anderen Tab')
  await expect(rejected.getByLabel('Auftrag auf der Probe')).toHaveValue(texts[1 - winner])
  await loading.close()
  await other.close()
  await publishLocal(update('Zentral', 'Neuer Titel'))
  const result = await catchUp(page, 1)
  expect(result.entry.local).toMatchObject({ title: 'Neuer Titel', prompt: texts[winner] })
  expect(result.entry.bases.prompt.value).toBe(first.prompt)
  expect(result.entry.variants).toEqual([result.entry.local, result.entry.central])
  expect(result.second.central?.title).toBe('Unabhängig Zentral')
  await publishLocal(update('Nächster Stand', 'Folgetitel'))
  const next = await catchUp(page, 2)
  expect(next.entry.local).toMatchObject({ title: 'Folgetitel', prompt: texts[winner] })
  expect(next.entry.edits).toEqual({ prompt: 1 })
  expect(next.entry.central?.prompt).toBe('Nächster Stand')
  expect(next.proposals).toEqual([])
})

test('ein Abbruch an jeder Schreibgrenze lässt entweder die alte oder die ganze neue Revision stehen', async ({ page }) => {
  await start(page)
  await change(page, 'B')
  const approval = await exportPrompt(page, 'B')
  await change(page, 'C')
  const before = await settled(page, 0)
  expect(before.proposals).toMatchObject([{ patch: approval.patch, accepted: [] }])
  await publishLocal(approval, update('D'))

  // Abort before the first write, then after each successful IDB request, including
  // the last metadata write before commit. Both tasks and the receipt must roll back.
  const stores = ['poolEntries', 'poolEntries', 'proposals', 'poolMeta']
  for (let boundary = 0; boundary <= stores.length; boundary++) {
    await page.evaluate(stop => {
      const put = IDBObjectStore.prototype.put
      const written: string[] = []
      delete document.body.dataset.aborted
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === 'poolMeta' && args[1] !== 'current') return put.apply(this, args)
        const tx = this.transaction
        const abort = () => {
          IDBObjectStore.prototype.put = put
          tx.addEventListener('abort', () => { document.body.dataset.aborted = JSON.stringify(written) })
          tx.abort()
        }
        if (!stop) abort()
        const request = put.apply(this, args)
        request.addEventListener('success', () => {
          written.push(this.name)
          if (written.length === stop) abort()
        })
        return request
      }
    }, boundary)
    const offset = requests.length
    await page.clock.fastForward(300_000)
    await expect(page.locator('body')).toHaveAttribute('data-aborted', JSON.stringify(stores.slice(0, boundary)))
    expect(await settled(page, 0)).toEqual(before)
    expect(requests.slice(offset)).toHaveLength(1 + 2 + boundary)
    await publishLocal(update('Nach Abbruch ' + boundary))
  }

  // Interrupt lease release after a successful commit. The next check must
  // reclaim the expired lease without reapplying any earlier receipt.
  await page.evaluate(() => {
    const remove = IDBObjectStore.prototype.delete
    IDBObjectStore.prototype.delete = function (key) {
      if (this.name === 'poolMeta' && key === 'update') {
        IDBObjectStore.prototype.delete = remove
        this.transaction.abort()
        document.body.dataset.interrupted = 'yes'
      }
      return remove.call(this, key)
    }
  })
  const head = 2 + stores.length + 1
  await page.clock.fastForward(300_000)
  await expect(page.locator('body')).toHaveAttribute('data-interrupted', 'yes')
  const committed = await snapshot(page)
  expect(committed.meta.revision).toBe(head)
  expect(committed.locks).toHaveLength(1)
  expect(committed.entry.local?.prompt).toBe('C')
  expect(committed.entry.bases.prompt.value).toBe('B')
  expect(committed.entry.central?.prompt).toBe('Nach Abbruch ' + stores.length)
  expect(committed.proposals[0].accepted).toHaveLength(1)
  await publishLocal(update('Nach Commit'))
  const final = await catchUp(page, head + 1)
  expect(final.entry.local?.prompt).toBe('C')
  expect(final.entry.central?.prompt).toBe('Nach Commit')
  expect(final.second.central?.title).toBe('Unabhängig Nach Commit')
  expect(final.proposals).toEqual(committed.proposals)
  expect(final.meta.receipts).toHaveLength(1)
  expect(sent).toEqual([])
})

test('eine erstmals verspätet eintreffende Bestätigung setzt die jüngere Feldbasis nicht zurück', async ({ page }) => {
  await start(page)
  await change(page, 'B')
  const earlier = await exportPrompt(page, 'B')
  await publishLocal(earlier)
  await delayReceipt()
  const pending = await catchUp(page, 1)
  expect(pending.entry.local).toBeUndefined()
  expect(pending.entry.central?.prompt).toBe('B')
  expect(pending.proposals).toMatchObject([{ patch: earlier.patch, accepted: [] }])
  await change(page, 'C')
  const later = await exportPrompt(page, 'C')
  await change(page, 'Eigener Text')
  await publishLocal(later)
  const confirmed = await catchUp(page, 2)
  expect(confirmed.meta.receipts).toMatchObject([{ proposalId: later.patch.proposalId }])
  expect(confirmed.entry.bases.prompt.value).toBe('C')
  expect(confirmed.entry.confirmed).toEqual({ prompt: 2 })
  await publishLocal(update('D'))
  const head = JSON.parse(files.get('manifest.json')!.toString())
  files.delete('3-' + head.deltas[2].digest + '.json')
  const result = await catchUp(page, 3, 2)
  expect(result.meta.receipts).toHaveLength(2)
  expect(result.proposals).toHaveLength(2)
  for (const [index, item] of [earlier, later].entries()) {
    const id = item.patch.proposalId
    expect(result.proposals.find(p => p.patch.proposalId === id)?.accepted)
      .toMatchObject([{ proposalId: id, path: 'prompt', revision: index + 1 }])
  }
  expect(result.entry.confirmed).toEqual({ prompt: 2 })
  expect(result.entry.bases).toEqual(confirmed.entry.bases)
  expect(result.entry.local?.prompt).toBe('Eigener Text')
  expect(result.entry.central?.prompt).toBe('D')
  await publishLocal(update('E'))
  const next = await catchUp(page, 4)
  expect(next.entry.local?.prompt).toBe('Eigener Text')
  expect(next.entry.central?.prompt).toBe('E')
  expect(next.proposals).toEqual(result.proposals)
  expect(sent).toEqual([])
})
