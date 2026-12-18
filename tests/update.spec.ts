import { expect, test } from '@playwright/test'
import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preview } from 'vite'

test('App-Update wartet auf gespeicherte Entwürfe und andere Tabs', async ({ context, page }) => {
  const outDir = await mkdtemp(join(tmpdir(), 'pm-update-'))
  await cp('dist', outDir, { recursive: true })
  const server = await preview({ configFile: false, base: '/probenmaker/', build: { outDir },
    preview: { host: '127.0.0.1', port: 0 } })
  const url = server.resolvedUrls!.local[0]
  try {
    await page.goto(url)
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    const notice = page.getByRole('region', { name: 'App-Update' })
    await expect(notice).toHaveCount(0)
    const other = await context.newPage()
    await other.goto(url)
    await page.getByLabel('Untertitel').fill('Meine Probe')
    const replace = async (name: string, before: string, after: string) => {
      const path = join(outDir, name)
      await writeFile(path, (await readFile(path, 'utf8')).replace(before, after))
    }
    await replace('index.html', '<title>', '<title>Aktualisiert · ')
    await replace('sw.js', '"version":"', '"version":"neu-')
    await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update() })
    const apply = notice.getByRole('button', { name: 'Jetzt aktualisieren' })
    await expect(apply).toBeDisabled()
    await expect(notice).toContainText('Speichere zuerst')
    await notice.getByText('Später').click()
    await expect(notice).toHaveCount(0)
    await expect(page.getByLabel('Untertitel')).toHaveValue('Meine Probe')
    await page.getByRole('button', { name: 'Speichern', exact: true }).click()
    await expect(page.getByRole('status')).toHaveText('Gespeichert')
    await page.reload()
    await apply.click()
    await expect(notice).toContainText('anderen Probenmaker-Tabs')
    await other.close()
    await apply.click()
    await expect(page).toHaveTitle(/^Aktualisiert/)
    await expect(page.getByLabel('Untertitel')).toBeVisible()
    await expect(notice).toHaveCount(0)
    await page.getByRole('button', { name: 'Meine Proben' }).click()
    await page.getByRole('button', { name: 'Öffnen', exact: true }).click()
    await expect(page.getByLabel('Untertitel')).toHaveValue('Meine Probe')
  } finally { await server.close() }
})
