import { readFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'

test('A4-Vorschau und Download enthalten zwei Seiten mit den gewählten Themen', async ({ page }, info) => {
  await page.goto('./')
  await page.getByLabel('Vorlage').selectOption('plain')
  await page.getByRole('button', { name: 'Lehrplan' }).click()
  const title = 'Größen und Zahlen – Übung für die erste Klasse'
  await page.getByLabel('Titel der Probe').fill(title)
  await page.getByLabel('Datum').fill('2026-12-17')
  await page.getByRole('button', { name: /Zahlen darstellen/ }).click()
  await page.getByRole('button', { name: /Rechnen und Rechenwege/ }).click()
  await page.getByRole('button', { name: /Sachaufgaben verstehen/ }).click()
  await page.getByRole('button', { name: '3 Größen und Messen' }).click()
  await page.getByRole('button', { name: 'Größen schätzen und einordnen' }).click()
  await page.getByRole('button', { name: 'Vorschau' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('img')).toHaveCount(2)
  await expect(dialog.getByRole('img').last()).toContainText('Größen schätzen und einordnen')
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
