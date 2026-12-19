import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'

test('Dieselbe Tauschprobe behält Bild, Auftrag, Punkte, Schreibfläche und Umbruch', async ({ page }) => {
  const file = 'verification/tauschprobe.probenmaker'
  const source = JSON.parse(await readFile(file, 'utf8'))
  await page.goto('./')
  const library = page.getByRole('button', { name: 'Meine Proben' })
  await library.click()
  await page.locator('input[type=file]').setInputFiles(file)
  await expect(page.getByLabel('Titel der Probe')).toHaveValue(source.probe.title)
  await expect(page.locator('.draft-card input[type=number]').first()).toHaveValue('7')
  await expect(page.getByLabel('Auf neuer Seite beginnen')).toBeChecked()
  await page.getByRole('button', { name: 'Vorschau' }).click()
  const sheets = page.locator('dialog.preview .paper')
  await expect(sheets).toHaveCount(2)
  await expect(sheets.first().locator('image')).toHaveCount(1)
  await expect(sheets.first()).toContainText('Zeichne das Symbol nach.')
  await expect(sheets.last()).toContainText('/7')
  expect(await sheets.last().locator('line').count()).toBeGreaterThan(8)
  const pdfDownload = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: 'PDF exportieren' }).click()
  const pdf = await PDFDocument.load(await readFile(await (await pdfDownload).path()))
  expect(pdf.getPageCount()).toBe(2)
  await page.getByLabel('Vorschau schließen').click()
  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  await library.click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: /als Datei sichern/ }).click()
  expect(JSON.parse(await readFile(await (await download).path(), 'utf8'))).toEqual(source)
})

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
