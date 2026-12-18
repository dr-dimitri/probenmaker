import { test, expect } from '@playwright/test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { join } from 'node:path'
import { build, preview } from 'vite'
import { temporaryDb } from './inbox'
import { requireIsolation } from './isolation'
import worker from '../server/inbox/worker'
import { curve } from '../src/sync/manifest'

test('übermittelt die bestätigte Auswahl ohne Konto an einen getrennten privaten Eingang', async ({ context, page }) => {
  requireIsolation()
  const key = await crypto.subtle.generateKey(curve, true, ['sign', 'verify']) as CryptoKeyPair
  const verify = Buffer.from(await crypto.subtle.exportKey('spki', key.publicKey)).toString('base64')
  const { db, sql } = temporaryDb()
  const requests: string[] = []
  const api = createServer(async (req, res) => {
    const headers = new Headers()
    for (const [k,v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
    const parts = []
    for await (const part of req) parts.push(part)
    const request = new Request('http://' + req.headers.host + req.url, {
      method: req.method, headers, body: parts.length ? Buffer.concat(parts) : undefined,
    })
    if (req.method !== 'OPTIONS') requests.push(req.url!)
    const response = await worker.fetch(request, { DB: db, WRITE_ENABLED: 'true', INBOX_VERIFY_KEY: verify })
    res.writeHead(response.status, Object.fromEntries(response.headers)).end(Buffer.from(await response.arrayBuffer()))
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  const address = api.address()
  if (!address || typeof address === 'string') throw new Error('Lokaler Testserver fehlt')
  const origin = 'http://127.0.0.1:' + address.port
  const outDir = join(process.env.HOME!, 'inbox-app')
  try {
    process.env.NODE_ENV = 'production'
    await build({ envDir: false, logLevel: 'error', build: { outDir, emptyOutDir: true }, define: {
      'import.meta.env.VITE_POOL_KEYS': JSON.stringify('{}'),
      'import.meta.env.VITE_INBOX_ORIGIN': JSON.stringify(origin),
    } })
    process.env.NODE_ENV = 'test'
    const server = await preview({ configFile: false, build: { outDir }, preview: { host: '127.0.0.1', port: 0 } })
    try {
      await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1'
        ? route.continue() : route.abort())
      await page.goto(server.resolvedUrls!.local[0])
      const task = page.locator('.task-card').filter({ has: page.getByRole('button', { name: 'Zehnerstreifen', exact: true }) })
      await task.getByRole('button', { name: 'Auftrag ändern' }).click()
      await page.getByLabel('Auftrag auf der Probe').fill('Neuer Auftrag')
      await page.getByRole('button', { name: 'Im Pool speichern' }).click()
      await task.locator('summary').click()
      await task.getByText('Änderung vorschlagen').click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toContainText('privat in einem GitHub-Issue')
      await expect(dialog).toContainText('Du brauchst kein GitHub-Konto.')
      await dialog.getByRole('checkbox').check()
      expect(requests).toEqual([])
      await dialog.getByText('Zur Prüfung senden').click()
      await expect(dialog).toContainText('Privat eingegangen.', { timeout: 35_000 })
      const rows = sql.prepare('SELECT id,state FROM jobs').all()
      expect(rows).toHaveLength(1)
      expect(rows[0].state).toBe('waiting')
      expect(requests).toEqual(['/api/challenge', '/api/status/' + rows[0].id, '/api/proposals'])
      const bytes = sql.prepare('SELECT content FROM parts').get()!.content as Uint8Array
      const request = JSON.parse(new TextDecoder().decode(bytes))
      expect(request.changes).toMatchObject([{ path: 'prompt', value: 'Neuer Auftrag' }])
      await dialog.getByText('Fertig').click()
      await page.getByRole('button', { name: 'Poolstand und Sicherung' }).click()
      await expect(dialog).toContainText('Zehnerstreifen')
      await expect(dialog).toContainText('Privat eingegangen · Abholung ausstehend')
    } finally { await server.close() }
  } finally {
    process.env.NODE_ENV = 'test'
    api.close()
    sql.close()
  }
})
