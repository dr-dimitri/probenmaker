import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib'

test('Beispieldateien öffnen und die Bildaufgaben beim passenden Fach finden', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Eigene Aufgaben' }).click()
  await page.getByText('Datei importieren').click()
  await page.locator('input[name=pack]').setInputFiles('output/bildaufgaben.aufgaben.json')
  await page.getByRole('button', { name: 'Importieren', exact: true }).click()
  await expect(page.getByText('Sterne vergleichen')).toBeVisible()
  const subject = page.getByRole('combobox', { name: 'Fach' })
  await subject.selectOption('deutsch')
  await expect(page.getByText('Sterne vergleichen')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Am Himmel' })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Meine Proben' }).click()
  await page.locator('input[type=file]').setInputFiles('output/beispiel-mathematik-klasse-1.probenmaker.json')
  await expect(page.getByText('33 Punkte')).toBeVisible()
  await expect(page.getByRole('listitem')).toHaveCount(8)
  await page.getByRole('button', { name: 'Vorschau' }).click()
  await expect(page.getByRole('dialog').getByRole('img')).toHaveCount(2)
})

test('ältere Aufgaben erst nach Bestätigung in eine neue Probe übernehmen', async ({ page }) => {
  const old = JSON.parse(await readFile('output/beispiel-mathematik-klasse-1.probenmaker.json', 'utf8'))
  const first = old.probe.sections[0]
  first.task.card = '4e'
  first.task.prompt = 'Archivfassung'
  first.points = 8
  await page.goto('./')
  await page.getByRole('button', { name: 'Meine Proben' }).click()
  const file = { name: 'alt.probenmaker.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(old)) }
  const upload = page.locator('input[type=file]')
  const rejected = page.waitForEvent('dialog')
  page.once('dialog', d => d.dismiss())
  await upload.setInputFiles(file)
  expect((await rejected).message()).toContain('Kopie')
  await expect(page.getByRole('heading', { name: 'Meine Proben' })).toBeVisible()
  page.once('dialog', d => d.accept())
  await upload.setInputFiles(file)
  await expect(page.getByText('38 Punkte', { exact: true })).toBeVisible()
  await expect(page.locator('#entwurf')).not.toContainText('Archivfassung')
  await expect(page.getByRole('status')).toHaveText('Nicht gespeichert')
})

test('Bildaufgabe anlegen, aus dem Pool sichern und als Kopie in der Probe behalten', async ({ page }, info) => {
  await page.goto('./')
  const own = page.getByRole('button', { name: 'Eigene Aufgaben' })
  const modal = page.getByRole('dialog')
  await own.click()
  await modal.getByLabel('Titel im Pool').fill('Mein Bild')
  await modal.getByLabel('Auftrag auf der Probe').fill('Zeichne das Symbol nach.')
  await modal.locator('input[name=picture]').setInputFiles('public/icon-192.png')
  await modal.getByLabel('Schreibfläche').selectOption('blank')
  await modal.getByRole('button', { name: 'Im Pool speichern' }).click()
  const pick = page.getByRole('button', { name: 'Mein Bild', exact: true })
  await expect(pick).toBeVisible()
  await page.reload()
  await pick.click()
  await expect(page.locator('#entwurf image')).toHaveCount(1)
  await page.getByText('Schreibflächen anpassen').click()
  await page.getByRole('combobox', { name: 'Schreibfläche' }).selectOption('primary')
  await page.getByLabel('Zeilen').selectOption('10')
  await expect(page.getByRole('alert')).toContainText('weniger Zeilen')
  await page.getByLabel('Zeilen').selectOption('2')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('Gespeichert')
  const card = page.locator('.task-card').filter({ has: pick })
  await card.locator('summary').click()
  const file = page.waitForEvent('download')
  await card.getByText('Aufgabe sichern').click()
  const pack = await file
  page.once('dialog', d => d.accept())
  await card.getByText('Aus Pool löschen').click()
  await expect(pick).toHaveCount(0)
  await page.reload()
  await page.getByRole('button', { name: 'Meine Proben' }).click()
  await page.getByRole('button', { name: 'Öffnen', exact: true }).click()
  await page.getByRole('button', { name: 'Vorschau' }).click()
  await expect(modal.locator('image')).toHaveCount(1)
  const download = page.waitForEvent('download')
  await modal.getByRole('button', { name: 'PDF exportieren' }).click()
  const path = info.outputPath('bild.pdf')
  await (await download).saveAs(path)
  const pdf = await PDFDocument.load(await readFile(path))
  expect(pdf.getPageCount()).toBe(1)
  expect(pdf.context.enumerateIndirectObjects().some(([, obj]) =>
    obj instanceof PDFRawStream && obj.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'))).toBe(true)
  await page.keyboard.press('Escape')

  await own.click()
  await modal.getByText('Datei importieren').click()
  await modal.locator('input[name=pack]').setInputFiles(await pack.path())
  await modal.getByRole('button', { name: 'Importieren', exact: true }).click()
  await expect(pick).toHaveAttribute('aria-pressed', 'true')
})

test('Pack mit doppelter ID wird vollständig abgewiesen', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Eigene Aufgaben' }).click()
  await page.getByText('Datei importieren').click()
  const task = { id: 'meine-aufgabe', topicId: 'mathematik/1.1', title: 'Freie Zeichnung',
    prompt: 'Male sechs Sterne.', points: 2, blocks: [{ type: 'space', style: 'blank', rows: 4 }] }
  const bank = { format: 'probenmaker-aufgaben', version: 1, grade: 1,
    tasks: [task, { ...task, id: 'nachbarn' }] }
  await page.locator('input[name=pack]').setInputFiles({
    name: 'test.aufgaben.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bank)),
  })
  await page.getByRole('button', { name: 'Importieren', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('bereits im Pool')
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(page.locator('.task-card')).toHaveCount(26)
  await expect(page.getByText('Freie Zeichnung')).toHaveCount(0)
})
