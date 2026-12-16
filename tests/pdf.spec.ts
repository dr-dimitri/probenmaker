import { readFile } from 'node:fs/promises'
import { insertSpace } from './space'
import { test, expect } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'

test('Schreibblatt zeigt und exportiert vier freie Schreibflächen auf zwei Seiten', async ({ page }, info) => {
  await page.goto('./')
  await page.getByLabel('Vorlage').selectOption('plain')
  const title = 'Größen und Zahlen – Übung für die erste Klasse'
  await page.getByLabel('Titel der Probe').fill(title)
  await page.getByLabel('Datum').fill('2026-12-17')
  for (const ruling of ['7', '7', '5', 'R']) await insertSpace(page, ruling)
  await page.getByRole('button', { name: 'Vorschau' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('img')).toHaveCount(2)
  await expect(dialog.getByRole('img').last()).toContainText('Seite 2 von 2')
  await expect(dialog.getByRole('img').last()).not.toContainText(/Schreibfläche|Lineatur|Kästchen/)
  const received = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'PDF exportieren' }).click()
  const download = await received
  const path = info.outputPath('probe.pdf')
  await download.saveAs(path)
  const pdf = await PDFDocument.load(await readFile(path))
  expect(pdf.getTitle()).toBe(title)
  expect(pdf.getPageCount()).toBe(2)
  expect(pdf.getPage(0).getSize()).toEqual({ width: 595.28, height: 841.89 })
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
})

test('auch ein leerer Entwurf lässt sich direkt als PDF exportieren', async ({ page }, info) => {
  await page.goto('./')
  await page.getByLabel('Fach').selectOption('deutsch')
  await page.getByLabel('Vorlage').selectOption('plain')
  const received = page.waitForEvent('download')
  await page.getByRole('button', { name: 'PDF exportieren' }).click()
  const download = await received
  expect(download.suggestedFilename()).toBe('Probe in Deutsch.pdf')
  const path = info.outputPath('leer.pdf')
  await download.saveAs(path)
  const pdf = await PDFDocument.load(await readFile(path))
  expect(pdf.getPageCount()).toBe(1)
})
