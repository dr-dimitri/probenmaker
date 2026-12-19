import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('Alle Proben sichern überträgt beide Fassungen und die Web-App öffnet eine Desktop-Datei', async ({ page }) => {
  await page.goto('./')
  const library = page.getByRole('button', { name: 'Meine Proben' })
  const save = page.getByRole('button', { name: 'Speichern', exact: true })
  const title = page.getByLabel('Titel der Probe')
  await title.fill('Mathematik A')
  await page.getByRole('button', { name: /Beispiel mit 8/ }).click()
  await save.click()
  await library.click()
  await page.getByRole('button', { name: 'Mathematik A als Kopie öffnen' }).click()
  await title.fill('Mathematik B')
  await page.locator('.draft-card input[type=number]').first().fill('9')
  await save.click()
  await library.click()
  await expect(page.getByRole('article')).toHaveCount(2)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Alle Proben sichern' }).click()
  const result = await download
  expect(result.suggestedFilename()).toMatch(/\.probenmaker\.json$/)
  const data = JSON.parse(await readFile(await result.path(), 'utf8'))
  expect(data.probes).toHaveLength(2)
  expect(data.probes.map((entry: { probe: { title: string } }) => entry.probe.title)).toEqual([
    'Mathematik B', 'Mathematik A',
  ])
  const input = page.locator('input[type=file]')
  await expect(input).toHaveAttribute('accept', /\.probenmaker/)
  await input.setInputFiles({
    name: 'Übung.probenmaker', mimeType: 'application/octet-stream',
    buffer: Buffer.from(JSON.stringify(data.probes[0])),
  })
  await expect(title).toHaveValue('Mathematik B')
  await expect(page.locator('.draft-card input[type=number]').first()).toHaveValue('9')
  await expect(page.getByRole('status')).toHaveText('Nicht gespeichert')
})
