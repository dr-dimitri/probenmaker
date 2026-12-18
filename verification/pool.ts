import { expect, test, type Page } from '@playwright/test'
import { build, preview, type PreviewServer } from 'vite'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, readdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { publish, sign } from '../server/publication'
import { edit, initialState, type Entry, type Metadata, type Proposal } from '../src/sync/state'
import { poolFile } from '../src/sync/backup'
import type { Task } from '../src/tasks/schema'
import { pool } from '../src/tasks/catalog'
import { join } from 'node:path'
import { requireIsolation } from './isolation'
import { bytes, curve, filename, type Header } from '../src/sync/manifest'
import { digest, patchSchema, type Patch, type Release } from '../src/sync/contract'

let files: Map<string, Buffer>, requests: string[], etag: string, directory: string
let journal: unknown[]
let server: PreviewServer
let url: string
let keys: CryptoKeyPair
const outDir = join(process.env.HOME!, 'browser-app')
let sent: Patch[], external: string[], statusCalls: number
type Api = (request: Request) => Promise<Response>

export function usePool(api?: Api) {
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
          if (api && path.startsWith('/api/')) {
            const headers = new Headers()
            for (const [k,v] of Object.entries(request.headers)) if (typeof v === 'string') headers.set(k, v)
            const parts = []
            for await (const chunk of request) parts.push(chunk)
            const result = await api(new Request(new URL(path, url), { headers, method: request.method,
              body: parts.length ? Buffer.concat(parts) : undefined }))
            return res.writeHead(result.status, Object.fromEntries(result.headers)).end(Buffer.from(await result.arrayBuffer()))
          }
          if (path === '/api/proposals') {
            if (!request.headers['x-turnstile']?.toString().startsWith('simulation-')) return res.writeHead(403).end()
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
          setTimeout(() => options.callback('simulation-' + crypto.randomUUID()), 1)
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
}

const strip = (page: Page) => page.locator('.task-card').filter({ has: page.getByRole('button', { name: 'Zehnerstreifen', exact: true }) })
async function change(page: Page, text: string) {
  await strip(page).getByRole('button', { name: 'Auftrag ändern' }).click()
  await page.getByLabel('Auftrag auf der Probe').fill(text)
  await page.getByRole('button', { name: 'Im Pool speichern' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

async function publishLocal(...changes: unknown[]) {
  journal.push(...changes)
  const key = Buffer.from(await crypto.subtle.exportKey('spki', keys.publicKey)).toString('base64')
  const state = await publish(directory, journal, { test: key }, { id: 'test', key: keys.privateKey })
  const ready = new Map<string, Buffer>()
  for (const file of await readdir(directory)) ready.set(file, await readFile(join(directory, file)))
  files = ready
  etag = '"r' + journal.length + '"'
  return state
}

// Simulate a delayed receipt on the wire. Leave the journal and the full
// release intact so the real publisher can deliver it later on fallback.
export async function delayReceipt() {
  const { signature: _signature, ...head }: Header & { signature: string } =
    JSON.parse(files.get('manifest.json')!.toString())
  const ref = head.deltas.at(-1)!
  const delta: Release = JSON.parse(files.get(filename(ref))!.toString())
  expect(delta.receipts).toHaveLength(1)
  const data = bytes({ ...delta, receipts: [] })
  ref.digest = digest(data)
  files.set(filename(ref), Buffer.from(data))
  files.set('manifest.json', Buffer.from(bytes(await sign(head, keys.privateKey))))
}

export async function exportPrompt(page: Page, value: string) {
  if (!await strip(page).locator('details').evaluate(node => node.hasAttribute('open'))) {
    await strip(page).locator('summary').click()
  }
  await strip(page).getByText('Änderung vorschlagen').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('checkbox').check()
  const file = page.waitForEvent('download')
  await dialog.getByText('JSON exportieren').click()
  const patch = patchSchema.parse(JSON.parse(await readFile(await (await file).path(), 'utf8')))
  expect(patch.changes).toMatchObject([{ path: 'prompt', value }])
  return { kind: 'approval', version: 1, patch, paths: ['prompt'] }
}

const update = (prompt: string, title = pool[0].title) => ({ kind: 'update', version: 1,
  tasks: [{ ...pool[0], prompt, title }, { ...pool[1], title: 'Unabhängig ' + prompt }], deleted: [] })

async function snapshot(page: Page) {
  return page.evaluate(async ([first, second]) => {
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
      return { meta: meta.find(item => item.revision !== undefined)!, entry: rows.find(row => row.id === first)!,
        second: rows.find(row => row.id === second)!, locks: meta.filter(item => 'owner' in item),
        proposals, probes, ids: rows.filter(row => row.local || row.central).map(row => row.id) }
    } finally { db.close() }
  }, [pool[0].id, pool[1].id])
}

async function revision(page: Page, expected: number) {
  await expect(page.getByRole('button', { name: 'Poolstand und Sicherung' })).toBeVisible()
  await expect.poll(async () => (await snapshot(page)).meta.revision).toBe(expected)
}

export { url, files, requests, sent, statusCalls, strip, change, publishLocal, update, snapshot, revision }

// Import through the UI so the fixture never writes directly into the browser's database.
export async function restoreTask(page: Page, original: Task, local: Task, revision = 0) {
  const state = initialState()
  state.meta.revision = revision
  const row = state.entries.get(original.id)!
  row.central = original
  edit(row, local)
  const { file, filename } = poolFile(state)
  const dialog = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Poolstand und Sicherung' }).click()
  await dialog.locator('input[type=file]').setInputFiles({
    name: filename, mimeType: file.type, buffer: Buffer.from(await file.arrayBuffer()),
  })
  await expect(dialog).toContainText('Poolsicherung eingelesen')
  await dialog.getByRole('button', { name: 'Schließen' }).click()
}

export async function settled(page: Page, expected: number) {
  await revision(page, expected)
  await expect.poll(async () => (await snapshot(page)).locks).toEqual([])
  const state = await snapshot(page)
  expect(state.ids).toEqual(pool.map(task => task.id).sort())
  expect(new Set(state.meta.order).size).toBe(state.meta.order.length)
  if (expected) expect(state.meta.etag).toBe('"r' + expected + '"')
  return state
}

// Advance only the browser clock. No synthetic online event or manual reload.
export async function catchUp(page: Page, expected: number, downloads = 1) {
  const start = requests.length
  await page.clock.fastForward(300_000)
  const result = await settled(page, expected)
  expect(requests.slice(start)).toHaveLength(1 + downloads)
  expect(requests[start]).toBe('manifest.json')
  return result
}
