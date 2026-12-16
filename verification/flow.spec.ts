import { expect, test, type Page } from '@playwright/test'
import { build, preview, type PreviewServer } from 'vite'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, readdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { publish } from '../server/publication'
import type Dexie from 'dexie'
import { addTask, newExam } from '../src/probe'
import { pool } from '../src/tasks/catalog'
import type { Entry, Metadata, Proposal } from '../src/sync/state'
import { join } from 'node:path'
import { requireIsolation } from './isolation'
import { curve } from '../src/sync/manifest'
import { patchSchema, type Patch } from '../src/sync/contract'

let files: Map<string, Buffer>, requests: string[], etag: string, directory: string
let journal: unknown[]
let server: PreviewServer
let url: string
let keys: CryptoKeyPair
const outDir = join(process.env.HOME!, 'browser-app')
test.beforeAll(async () => {
  requireIsolation()
  keys = await crypto.subtle.generateKey(curve, true, ['sign', 'verify']) as CryptoKeyPair
  const publicKey = Buffer.from(await crypto.subtle.exportKey('spki', keys.publicKey)).toString('base64')
  process.env.NODE_ENV = 'production'
  await build({ envDir: false, logLevel: 'error', build: { outDir, emptyOutDir: true }, define: {
    'import.meta.env.VITE_POOL_KEYS': JSON.stringify(JSON.stringify({ test: publicKey })),
    'import.meta.env.VITE_POOL_ROOT': JSON.stringify('/pool/'),
    'import.meta.env.VITE_TURNSTILE_SITE_KEY': JSON.stringify('simulation'),
  } })
  process.env.NODE_ENV = 'test'
  execFileSync(process.execPath, ['scripts/offline.mjs', outDir])
  server = await preview({ configFile: false, build: { outDir }, preview: { host: '127.0.0.1', port: 0 },
    plugins: [{ name: 'simulation', configurePreviewServer(local) {
      local.middlewares.use(async (request, res, next) => {
        const path = request.url!
        if (path === '/legacy') return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<textarea></textarea>')
        if (path === '/api/proposals') {
          if (request.headers['x-turnstile'] !== 'simulated') return res.writeHead(403).end()
          let data = ''
          for await (const chunk of request) data += chunk
          sent.push(patchSchema.parse(JSON.parse(data)))
          res.writeHead(202).end() // Receipt body lost after durable admission.
          return
        }
        if (path.startsWith('/api/status/')) {
          statusCalls++
          const existing = sent.find(item => path.endsWith(item.proposalId))
          if (existing) res.writeHead(200).end(JSON.stringify({ id: existing.proposalId, state: 'review' }))
          else res.writeHead(404).end()
          return
        }
        if (path.startsWith('/pool/')) {
          const key = path.slice(6)
          requests.push(key)
          if (key === 'manifest.json' && etag && request.headers['if-none-match'] === etag) {
            return res.writeHead(304).end()
          }
          if (!files.has(key)) return res.writeHead(404).end()
          return res.writeHead(200, { 'Content-Type': 'application/json', ETag: etag }).end(files.get(key))
        }
        next()
      })
    } }],
  })
  url = server.resolvedUrls!.local[0]
  expect(new URL(url).hostname).toBe('127.0.0.1')
})
test.afterAll(async () => { await server?.close() })

let sent: Patch[], external: string[], statusCalls: number
test.beforeEach(async ({ context }) => {
  requireIsolation()
  directory = join(process.env.HOME!, randomUUID())
  await mkdir(directory)
  journal = []
  files = new Map()
  requests = []
  etag = ''
  sent = []
  external = []
  statusCalls = 0
  await context.addInitScript(() => {
    // A loopback-only Linux namespace reports the OS as offline. Model the
    // connection to our local fixture independently of the external network.
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: location.search !== '?offline' })
    Object.assign(window, { turnstile: {
      render: (_box: HTMLElement, options: { callback: (token: string) => void; sitekey: string }) => {
        if (options.sitekey !== 'simulation') throw new Error('Simulation fehlt')
        setTimeout(() => options.callback('simulated'), 1)
        return 'test'
      },
      remove: () => undefined,
    } })
  })
  await context.route('**/*', async route => {
    const request = route.request()
    const address = new URL(request.url())
    if (address.origin !== new URL(url).origin) {
      external.push(address.origin)
      return route.abort()
    }
    return route.continue()
  })
})
test.afterEach(() => expect(external).toEqual([]))

const strip = (page: Page) => page.locator('.task-card').filter({ has: page.getByRole('button', { name: 'Zehnerstreifen', exact: true }) })
async function change(page: Page, text: string) {
  await strip(page).getByRole('button', { name: 'Auftrag ändern' }).click()
  await page.getByLabel('Auftrag auf der Probe').fill(text)
  await page.getByRole('button', { name: 'Im Pool speichern' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test('sendet nach ausdrücklicher Freigabe den Vorschautext genau einmal und findet eine verlorene Antwort', async ({ context, page }) => {
  await page.goto(url)
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 12_000 })
  await change(page, 'Auftrag B')
  await strip(page).locator('summary').click()
  const show = strip(page).getByText('Änderung vorschlagen')
  await show.click()
  await page.getByText('Abbrechen', { exact: true }).click()
  expect(sent).toHaveLength(0)
  expect(statusCalls).toBe(0)
  await show.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('checkbox').check()
  const other = await context.newPage()
  await other.goto(url)
  await change(other, 'Spätere Eingabe C')
  await expect(dialog).toContainText('Auftrag B')
  await dialog.getByText('Zur Prüfung senden').click()
  await expect.poll(() => sent.length).toBe(1)
  expect(sent[0].changes).toMatchObject([{ path: 'prompt', value: 'Auftrag B' }])
  expect(JSON.stringify(sent)).not.toContain('Spätere Eingabe')
  await page.clock.install()
  await page.reload()
  await expect(strip(page)).toBeVisible()
  await page.clock.fastForward(18_000)
  await page.getByRole('button', { name: 'Poolstand und Sicherung' }).click()
  await expect(dialog).toContainText('Zur Prüfung eingegangen', { timeout: 22_000 })
  expect(sent).toHaveLength(1)
  expect(statusCalls).toBeGreaterThan(1)
  await other.close()
  await publishLocal({ version: 1, kind: 'approval', patch: sent[0], paths: ['prompt'] }, update('D'))
  await page.clock.fastForward(310_000)
  await revision(page, 2)
  await expect(dialog).toContainText('Übernommen')
  const result = await snapshot(page)
  expect(result.entry.local?.prompt).toBe('Spätere Eingabe C')
  expect(result.entry.central?.prompt).toBe('D')
  expect(result.entry.bases.prompt.value).toBe('Auftrag B')
  expect(result.proposals).toHaveLength(1)
  expect(sent).toHaveLength(1)
})

async function publishLocal(...changes: unknown[]) {
  journal.push(...changes)
  const key = Buffer.from(await crypto.subtle.exportKey('spki', keys.publicKey)).toString('base64')
  await publish(directory, journal, { test: key }, { id: 'test', key: keys.privateKey })
  const ready = new Map<string, Buffer>()
  for (const file of await readdir(directory)) ready.set(file, await readFile(join(directory, file)))
  files = ready
  etag = '"r' + journal.length + '"'
}

const update = (prompt: string, title = pool[0].title) => ({ kind: 'update', version: 1,
  tasks: [{ ...pool[0], prompt, title }, { ...pool[1], title: 'Unabhängig ' + prompt }], deleted: [] })

async function snapshot(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('probenmaker')
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    try {
      const tx = db.transaction(['poolMeta', 'poolEntries', 'proposals', 'probes'])
      function get<T>(name: string) {
        return new Promise<T[]>((resolve, reject) => {
          const request = tx.objectStore(name).getAll()
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
      }
      const [meta, rows, proposals, probes] = await Promise.all([
        get<Metadata>('poolMeta'), get<Entry>('poolEntries'), get<Proposal>('proposals'), get<unknown>('probes'),
      ])
      return { meta: meta.find(item => item.revision !== undefined)!, entry: rows.find(row => row.id === 'zehn-fuellen')!,
        proposals, probes, ids: rows.filter(row => row.local || row.central).map(row => row.id) }
    } finally { db.close() }
  })
}

async function revision(page: Page, expected: number) {
  await expect(page.getByRole('button', { name: 'Poolstand und Sicherung' })).toBeVisible()
  await expect.poll(async () => (await snapshot(page)).meta.revision).toBe(expected)
}

async function exportB(page: Page) {
  await strip(page).locator('summary').click()
  await strip(page).getByText('Änderung vorschlagen').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('checkbox').check()
  const file = page.waitForEvent('download')
  await dialog.getByText('JSON exportieren').click()
  const patch = patchSchema.parse(JSON.parse(await readFile(await (await file).path(), 'utf8')))
  expect(patch.changes).toMatchObject([{ path: 'prompt', value: 'B' }])
  return { kind: 'approval', version: 1, patch, paths: ['prompt'] }
}

for (const mode of ['delta', 'full', 'reset', 'later']) {
  test('überbrückt B bis D und schützt Proben und spätere Eingaben · ' + mode, async ({ page }) => {
    await page.goto(url)
    await change(page, 'B')
    await strip(page).locator('.task-row').click()
    const draft = page.locator('.draft-card')
    await draft.getByRole('spinbutton').fill('7')
    await draft.getByText('Auftrag ändern').click()
    await page.getByLabel('Auftrag auf der Probe').fill('Nur Probe C')
    await page.getByText('In den Entwurf übernehmen', { exact: true }).click()
    await page.getByRole('button', { name: 'Speichern', exact: true }).click()
    await expect(page.getByRole('status')).toHaveText('Gespeichert')
    const approval = await exportB(page)
    if (mode === 'reset') {
      page.once('dialog', dialog => dialog.accept())
      await strip(page).getByText('Original verwenden').click()
      await expect(strip(page)).not.toContainText('Angepasst')
    }
    if (mode === 'later') await change(page, 'Später C')
    const before = await snapshot(page)
    await publishLocal(approval, update('D'))
    const head = JSON.parse(files.get('manifest.json')!.toString())
    const full = '2-' + head.full.digest + '.json'
    if (mode !== 'delta') files.delete('1-' + head.deltas[0].digest + '.json')
    await page.reload()
    await revision(page, 2)
    const received = await snapshot(page)
    expect(requests.includes(full)).toBe(mode !== 'delta')
    expect(received.probes).toEqual(before.probes)
    expect(received.proposals[0].accepted[0]).toMatchObject({ revision: 1, path: 'prompt' })
    expect(received.entry.central?.prompt).toBe('D')
    expect(received.ids).toHaveLength(pool.length)
    expect(new Set(received.ids).size).toBe(pool.length)
    if (['delta', 'full'].includes(mode)) expect(received.entry.local).toBeUndefined()
    else {
      expect(received.entry.local?.prompt).toBe(mode === 'later' ? 'Später C' : pool[0].prompt)
      expect(received.entry.bases.prompt.value).toBe('B')
      expect(received.entry.variants.some(task => task?.prompt === 'D')).toBe(true)
    }
    expect(sent).toHaveLength(0)
    const count = requests.length
    await page.reload()
    await expect.poll(() => requests.length).toBeGreaterThan(count)
    await revision(page, 2)
    expect(requests.slice(count)).toEqual(['manifest.json'])
    await page.getByRole('button', { name: 'Meine Proben' }).click()
    await page.getByRole('button', { name: 'Öffnen', exact: true }).click()
    await expect(draft.getByRole('img')).toHaveAccessibleName('Nur Probe C')
    await expect(draft.getByRole('spinbutton')).toHaveValue('7')
  })
}

test('schreibt bei vollem Speicher keine Teilrevision und erholt sich ohne Klick', async ({ page }) => {
  await page.clock.install()
  await page.goto(url)
  await change(page, 'Lokaler Auftrag')
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'poolMeta' && args[1] === 'current') {
        IDBObjectStore.prototype.put = original
        throw new DOMException('Speicher voll', 'QuotaExceededError')
      }
      return original.apply(this, args)
    }
  })
  await publishLocal(update('Konkurrierend', 'Neuer Titel'))
  await page.clock.fastForward(310_000)
  await expect.poll(() => requests.filter(name => name !== 'manifest.json').length).toBeGreaterThan(0)
  await revision(page, 0)
  const original = await snapshot(page)
  expect(original.entry.central).toEqual(pool[0])
  expect(original.meta.etag).toBeUndefined()
  await publishLocal(update('Nächster Auftrag', 'Neuer Titel'))
  await page.clock.fastForward(310_000)
  await revision(page, 2)
  const result = await snapshot(page)
  expect(result.entry.local).toMatchObject({ title: 'Neuer Titel', prompt: 'Lokaler Auftrag' })
  expect(result.entry.conflicts).toContain('prompt')
  expect(result.entry.variants.map(task => task?.prompt)).toContain('Konkurrierend')
  expect(result.meta.etag).toBe('"r2"')
  await expect(page.getByText('Unabhängig Nächster Auftrag', { exact: true })).toBeVisible()
})

test('ein beschädigter Ersatzstand bleibt wirkungslos, die nächste Lieferung erreicht den offenen Editor', async ({ page }) => {
  await page.clock.install()
  await publishLocal(update('Version 1'))
  await page.goto(url)
  await revision(page, 1)
  await strip(page).getByText('Auftrag ändern').click()
  const area = page.getByLabel('Auftrag auf der Probe')
  await area.fill('Unfertig')
  await area.evaluate((item: HTMLTextAreaElement) => item.setSelectionRange(3, 3))
  await publishLocal(update('Version 2'), update('Version 3'))
  for (const key of files.keys()) if (key.startsWith('2-') || key.startsWith('3-')) files.set(key, Buffer.from('kaputt'))
  await page.clock.fastForward(310_000)
  await expect.poll(() => requests.filter(key => key.startsWith('3-')).length).toBeGreaterThan(0)
  expect((await snapshot(page)).meta.etag).toBe('"r1"')
  await publishLocal(update('Version 4'))
  await page.clock.fastForward(310_000)
  await revision(page, 4)
  await expect(area).toHaveValue('Unfertig')
  expect(await area.evaluate((item: HTMLTextAreaElement) => item.selectionStart)).toBe(3)
  await page.getByText('Im Pool speichern').click()
  await expect(area).toHaveValue('Unfertig')
  await expect(page.getByRole('alert')).toContainText('anderen Tab')
})

test('ein offener v2-Tab gibt die Datenbank frei, ein Offline-Start holt nur die fehlende Änderung', async ({ context, page }) => {
  const legacy = await context.newPage()
  await legacy.goto(url + 'legacy')
  await legacy.addScriptTag({ path: 'node_modules/dexie/dist/dexie.js' })
  const task = { ...pool[0], prompt: 'Alter Auftrag', blocks: [{ type: 'text', text: 'Mein Material' }] }
  const probe = addTask(newExam(), pool[0])
  probe.sections[0].points = 12
  await legacy.evaluate(async ({ task, probe }) => {
    const db = new (window as unknown as { Dexie: typeof Dexie }).Dexie('probenmaker')
    db.version(1).stores({ probes: '++id, updatedAt' })
    db.version(2).stores({ tasks: 'id' })
    await db.table('tasks').put(task)
    await db.table('probes').add({ probe, updatedAt: 123 })
    Object.assign(window, { oldConnection: db })
  }, { task, probe })
  await legacy.locator('textarea').fill('Offene Eingabe')
  await page.goto(url + '?offline')
  await revision(page, 0)
  await expect(legacy.locator('textarea')).toHaveValue('Offene Eingabe')
  expect(requests).toHaveLength(0)
  const before = await snapshot(page)
  expect(before.entry.local).toMatchObject(task)
  expect(before.probes[0]).toMatchObject({ probe })
  await publishLocal(update('Neue Fassung', 'Neuer Titel'))
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
    window.dispatchEvent(new Event('online'))
  })
  await revision(page, 1)
  expect(requests).toHaveLength(2)
  const after = await snapshot(page)
  expect(after.probes).toEqual(before.probes)
  expect(after.entry.local).toMatchObject({ ...task, title: 'Neuer Titel' })
  expect(after.entry.local?.blocks).toHaveLength(1)
  expect(after.entry.central?.prompt).toBe('Neue Fassung')
  expect(after.entry.bases.prompt.baseHash).toBeNull()
  expect(sent).toHaveLength(0)
})

test('ein verpasstes Online-Ereignis hält den Abgleich nicht dauerhaft auf', async ({ page }) => {
  await page.clock.install()
  await page.goto(url + '?offline')
  await revision(page, 0)
  expect(requests).toHaveLength(0)
  await publishLocal(update('Auch ohne Ereignis'))
  await page.clock.fastForward(300_001)
  await revision(page, 1)
  expect((await snapshot(page)).entry.central?.prompt).toBe('Auch ohne Ereignis')
})
