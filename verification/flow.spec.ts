import { expect, test, type Page } from '@playwright/test'
import { build, preview, type PreviewServer } from 'vite'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { requireIsolation } from './isolation'
import { curve } from '../src/sync/manifest'
import { patchSchema, type Patch } from '../src/sync/contract'

let server: PreviewServer
let url: string
let keys: CryptoKeyPair
const outDir = join(process.env.HOME!, 'browser-app')
test.beforeAll(async () => {
  requireIsolation()
  keys = await crypto.subtle.generateKey(curve, true, ['sign', 'verify']) as CryptoKeyPair
  const publicKey = Buffer.from(await crypto.subtle.exportKey('spki', keys.publicKey)).toString('base64')
  process.env.NODE_ENV = 'production'
  await build({ logLevel: 'error', build: { outDir, emptyOutDir: true }, define: {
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
        if (path.startsWith('/pool/')) return res.writeHead(503).end()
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
  sent = []
  external = []
  statusCalls = 0
  await context.addInitScript(() => {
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
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 5000 })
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
})
