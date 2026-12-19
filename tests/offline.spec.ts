import { expect, test } from '@playwright/test'
import { insertSpace } from './space'
import { preview } from 'vite'

test('Lehrplan, Speicherung und der erste PDF-Download funktionieren offline', async ({ page }) => {
  // Shut down a dedicated server. WebKit's offline emulation can abort before a worker runs.
  const server = await preview({
    configFile: false, base: '/probenmaker/', preview: { host: '127.0.0.1', port: 0 },
  })
  try {
    await page.goto(server.resolvedUrls!.local[0])
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  } finally {
    await server.close()
  }
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Design' })).toHaveValue('werkbank')
  await expect(page.locator('.brand img')).toHaveJSProperty('naturalWidth', 48)
  await page.getByLabel('Fach').selectOption('hsu')
  await page.getByRole('button', { name: 'Lehrplan' }).click()
  await page.getByRole('searchbox').fill('Schulweg')
  await page.getByRole('button', { name: 'Sicher unterwegs sein' }).click()
  await expect(page.getByRole('listitem')).toHaveCount(0)
  await insertSpace(page, '3')
  await page.getByLabel('Untertitel').fill('Für Şule · □ → ✓')
  await page.getByRole('button', { name: 'Speichern' }).click()
  await expect(page.getByRole('status')).toHaveText('Gespeichert')
  await page.reload()
  await page.getByRole('button', { name: 'Meine Proben' }).click()
  await page.getByRole('button', { name: 'Öffnen', exact: true }).click()
  await expect(page.getByRole('listitem').getByRole('combobox', { name: 'Schreibfläche' })).toHaveValue('line3')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'PDF exportieren' }).click()
  expect((await download).suggestedFilename()).toContain('Heimat- und Sachunterricht')
})
