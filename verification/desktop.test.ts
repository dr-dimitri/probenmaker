import { expect, test, type Page } from '@playwright/test'
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib'
import { desktop } from './desktop'

const original = '/Meine Proben/Übung 1.probenmaker'

async function saved(page: Page) {
  await expect(page.getByRole('status')).toHaveText('Gespeichert')
  // After the document write, the editor stays inert until its local history is committed.
  await expect(page.getByRole('button', { name: 'Meine Proben' })).toBeEnabled()
}

async function save(page: Page, title: string) {
  await page.getByLabel('Titel der Probe').fill(title)
  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  await saved(page)
}

test('Speichern unter lässt sich abbrechen und trennt Kopie und Original', async ({ page }) => {
  const host = await desktop(page)
  await page.getByRole('button', { name: /Beispiel mit 8/ }).click()
  const points = page.locator('.draft-card input[type=number]').first()
  await points.fill('7')
  await save(page, 'Übung 1')
  expect(host.title(original)).toBe('Übung 1')
  const title = page.getByLabel('Titel der Probe')
  await title.fill('Kopie')
  const saveAs = page.getByRole('button', { name: 'Speichern unter …' })
  host.writeError = 'cancelled'
  await saveAs.click()
  await expect.poll(() => host.writeError).toBe('')
  await expect(saveAs).toBeEnabled()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('status')).toHaveText('Nicht gespeichert')
  await expect(title).toHaveValue('Kopie')
  expect(host.files.size).toBe(1)
  await saveAs.click()
  await saved(page)
  await save(page, 'Neue Fassung')
  expect(host.title('/Meine Proben/Kopie.probenmaker')).toBe('Neue Fassung')
  expect(host.title(original)).toBe('Übung 1')
  await page.getByRole('button', { name: 'Meine Proben' }).click()
  await page.getByRole('button', { name: 'Datei öffnen' }).click()
  await expect(title).toHaveValue('Übung 1')
  await expect(points).toHaveValue('7')
})

test('bei gleichem Titel verhindert auch der zweite Speicherversuch einen Datenverlust', async ({ page }) => {
  const host = await desktop(page)
  await save(page, 'Übung 1')
  host.externalEdit(original, 'Fremder Stand')
  await page.getByRole('button', { name: /Beispiel mit 8/ }).click()
  const button = page.getByRole('button', { name: 'Speichern', exact: true })
  await button.click()
  await expect(page.getByRole('alert')).toContainText('außerhalb')
  host.writeError = 'exists'
  await button.click()
  await expect(page.getByRole('alert')).toContainText('neuen Namen')
  await expect(page.getByRole('status')).toHaveText('Nicht gespeichert')
  await expect(page.locator('.draft-card')).toHaveCount(8)
  expect(host.title(original)).toBe('Fremder Stand')
})

test('ein externer Schreibvorgang bleibt beim Speichern als Kopie erhalten', async ({ page }) => {
  const host = await desktop(page)
  await save(page, 'Übung 1')
  host.externalEdit(original, 'Andere Fassung')
  await page.getByLabel('Titel der Probe').fill('Meine Fassung')
  const button = page.getByRole('button', { name: 'Speichern', exact: true })
  await button.click()
  await expect(page.getByRole('alert')).toContainText('außerhalb')
  await expect(page.getByRole('status')).toHaveText('Nicht gespeichert')
  await button.click()
  await saved(page)
  expect(host.title(original)).toBe('Andere Fassung')
  expect(host.title('/Meine Proben/Meine Fassung.probenmaker')).toBe('Meine Fassung')
})

for (const existing of [false, true]) {
  test('Wiederherstellung nach Neustart ' + (existing ? 'bei geänderter Datei' : 'ohne Datei'), async ({ page }) => {
    const host = await desktop(page)
    if (existing) await save(page, 'Übung 1')
    const title = page.getByLabel('Titel der Probe')
    await title.fill('Letzte Eingabe')
    await expect.poll(() => host.settings.get('recovery')).toContain('Letzte Eingabe')
    if (existing) host.externalEdit(original, 'Externe Änderung')
    await page.reload()
    const dialog = page.getByRole('dialog', { name: 'Entwurf wiederherstellen?' })
    if (existing) await expect(dialog).toContainText('als Kopie')
    await dialog.getByRole('button', { name: 'Wiederherstellen' }).click()
    await expect(title).toHaveValue('Letzte Eingabe')
    await expect(page.getByRole('status')).toHaveText('Nicht gespeichert')
    await save(page, 'Gerettet')
    expect(host.title('/Meine Proben/Gerettet.probenmaker')).toBe('Gerettet')
    if (existing) expect(host.title(original)).toBe('Externe Änderung')
    await expect.poll(() => host.settings.has('recovery')).toBe(false)
    await page.reload()
    await expect(title).toBeVisible()
    await expect(dialog).not.toBeVisible()
  })
}

test('Langsames Original blockiert keine Wiederherstellung und lässt den Entwurf unangetastet', async ({ page }) => {
  const host = await desktop(page)
  await save(page, 'Übung 1')
  const title = page.getByLabel('Titel der Probe')
  await title.fill('Meine letzte Eingabe')
  await expect.poll(() => host.settings.get('recovery')).toContain('Meine letzte Eingabe')
  const snapshot = host.settings.get('recovery')
  let release!: () => void
  host.pendingRead = new Promise<void>(resolve => { release = resolve })
  await page.reload()
  const loading = page.getByRole('dialog', { name: /Entwurfssicherung wird geprüft/ })
  await expect(loading).toBeVisible()
  await expect.poll(() => host.reads).toContain(original)
  await page.keyboard.press('Escape')
  await expect(loading).toBeVisible()
  expect(await title.evaluate(input => {
    input.focus()
    return document.activeElement === input
  })).toBe(false)
  const dialog = page.getByRole('dialog', { name: 'Entwurf wiederherstellen?' })
  await expect(dialog).toContainText('als Kopie', { timeout: 8000 })
  release()
  expect(host.settings.get('recovery')).toBe(snapshot)
  await dialog.getByRole('button', { name: 'Wiederherstellen' }).click()
  await expect(title).toHaveValue(/Meine letzte Eingabe/)
  await expect(page.getByRole('heading', { name: 'Neue Probe' })).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Nicht gespeichert')
  expect(host.title(original)).toBe('Übung 1')
})

test('Schließen wartet auf die Entscheidung und erfolgreiches Speichern', async ({ page }) => {
  const host = await desktop(page)
  const title = page.getByLabel('Titel der Probe')
  await title.fill('Offene Probe')
  await expect.poll(() => host.settings.get('recovery')).toContain('Offene Probe')
  const dialog = page.getByRole('dialog', { name: 'Änderungen vor dem Beenden speichern?' })
  await host.action('close')
  await dialog.getByRole('button', { name: 'Abbrechen' }).click()
  await expect(dialog).not.toBeVisible()
  expect(host.closed).toBe(false)
  for (const reason of ['cancelled', 'denied']) {
    host.writeError = reason
    await host.action('close')
    await dialog.getByRole('button', { name: 'Speichern' }).click()
    await expect.poll(() => host.writeError).toBe('')
    await expect(page.getByRole('button', { name: 'Speichern', exact: true })).toBeEnabled()
    await expect(title).toHaveValue('Offene Probe')
    await expect(page.getByRole('status')).toHaveText('Nicht gespeichert')
    expect(host.closed).toBe(false)
    expect(host.settings.has('recovery')).toBe(true)
  }
  await host.action('close')
  await dialog.getByRole('button', { name: 'Speichern' }).click()
  await expect.poll(() => host.closed).toBe(true)
  expect(host.files.size).toBe(1)
  expect(host.settings.has('recovery')).toBe(false)
})

test('Verwerfen beim Beenden entfernt nur die Entwurfssicherung', async ({ page }) => {
  const host = await desktop(page)
  await save(page, 'Übung 1')
  await page.getByLabel('Titel der Probe').fill('Verwerfen')
  await expect.poll(() => host.settings.get('recovery')).toContain('Verwerfen')
  await host.action('close')
  await page.getByRole('dialog').getByRole('button', { name: 'Verwerfen' }).click()
  await expect.poll(() => host.closed).toBe(true)
  expect(host.title(original)).toBe('Übung 1')
  expect(host.settings.has('recovery')).toBe(false)
})

test('Filter und Favoriten ändern die Probe nicht, der Verlauf öffnet eine Kopie', async ({ page }) => {
  const host = await desktop(page)
  await save(page, 'Übung 1')
  await save(page, 'Zweite Fassung')
  const library = page.getByRole('button', { name: 'Meine Proben' })
  await library.click()
  await page.getByRole('button', { name: 'Filter', exact: true }).click()
  await page.getByRole('combobox', { name: 'Fach' }).selectOption('deutsch')
  await expect(page.getByRole('status')).toHaveText('0 Proben')
  await page.getByRole('button', { name: 'Filter zurücksetzen' }).click()
  const favorite = page.getByRole('button', { name: 'Zweite Fassung als Favorit' })
  await favorite.click()
  await expect(favorite).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Editor' }).click()
  const title = page.getByLabel('Titel der Probe')
  await expect(title).toHaveValue('Zweite Fassung')
  await library.click()
  await page.getByRole('button', { name: 'Favoriten', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('1 Probe')
  await page.getByTitle('Frühere Fassungen').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Als Kopie öffnen' }).click()
  await expect(title).toHaveValue('Kopie von Übung 1')
  await expect(page.getByRole('status')).toHaveText('Nicht gespeichert')
  expect(host.title(original)).toBe('Zweite Fassung')
})

test('das Dateimenü verwendet denselben Speicher und die zuletzt geöffneten Proben', async ({ page }) => {
  const host = await desktop(page)
  const title = page.getByLabel('Titel der Probe')
  await title.fill('Übung 1')
  await host.action('save')
  await saved(page)
  await title.fill('Kopie')
  await host.action('save-as')
  await saved(page)
  expect(host.title(original)).toBe('Übung 1')
  expect(host.title('/Meine Proben/Kopie.probenmaker')).toBe('Kopie')

  await host.action('new')
  await expect(page.getByRole('heading', { name: 'Neue Probe' })).toBeVisible()
  await host.action('open')
  await expect(title).toHaveValue('Übung 1')
  await saved(page)
  await expect.poll(() => JSON.parse(host.settings.get('recent') ?? '[]')[0]).toBe(original)
  await host.action('recent')
  await expect(page.getByRole('button', { name: 'Zuletzt geöffnet' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('article').getByRole('heading')).toHaveText(['Übung 1', 'Kopie'])
})

test('Dateiverknüpfung beim Start und im Betrieb schützt den offenen Entwurf', async ({ page }) => {
  const host = await desktop(page)
  const title = page.getByLabel('Titel der Probe')
  await save(page, 'Übung 1')
  host.queue.push(original)
  await page.reload()
  await expect(title).toHaveValue('Übung 1')
  await saved(page)
  expect(host.queue).toHaveLength(0)
  await title.fill('Offene Eingabe')
  for (const accept of [false, true]) {
    const confirmation = page.waitForEvent('dialog')
    page.once('dialog', dialog => accept ? dialog.accept() : dialog.dismiss())
    host.queue.push(original)
    await host.action('files')
    expect((await confirmation).message()).toContain('verwerfen')
    await expect(page.getByRole('button', { name: 'Meine Proben' })).toBeEnabled()
    await expect(title).toHaveValue(accept ? 'Übung 1' : 'Offene Eingabe')
    await expect(page.getByRole('status')).toHaveText(accept ? 'Gespeichert' : 'Nicht gespeichert')
  }
  expect(host.questions).toHaveLength(2)
})

test('Abbruch beim Öffnen mehrerer Dateien beendet die gesamte Übergabe', async ({ page }) => {
  const host = await desktop(page)
  await save(page, 'Übung 1')
  const title = page.getByLabel('Titel der Probe')
  await title.fill('Zweite Probe')
  await host.action('save-as')
  await saved(page)
  await title.fill('Offene Eingabe')
  const confirmation = page.waitForEvent('dialog')
  page.once('dialog', dialog => dialog.dismiss())
  host.queue.push(original, '/Meine Proben/Zweite Probe.probenmaker')
  await host.action('files')
  expect((await confirmation).message()).toContain('verwerfen')
  await expect(page.getByRole('button', { name: 'Meine Proben' })).toBeEnabled()
  await expect.poll(() => host.settings.get('recovery')).toContain('Offene Eingabe')
  expect(host.reads).toEqual([original])
  expect(host.questions).toHaveLength(1)
  await expect(title).toHaveValue('Offene Eingabe')
})

test('Fachwechsel benötigt eine erfolgreiche native Bestätigung', async ({ page }) => {
  const host = await desktop(page)
  await page.getByRole('button', { name: /Beispiel mit 8/ }).click()
  const subject = page.getByLabel('Fach')
  const tasks = page.locator('.draft-card')
  await expect(tasks).toHaveCount(8)
  host.dialogError = true
  await subject.selectOption('deutsch')
  const failure = page.getByRole('dialog', { name: 'Hinweis' })
  await expect(failure).toContainText('abgebrochen')
  await failure.getByRole('button', { name: 'Schließen' }).click()
  await expect(subject).toHaveValue('mathematik')
  await expect(tasks).toHaveCount(8)
  host.dialogError = false
  for (const accept of [false, true]) {
    const confirmation = page.waitForEvent('dialog')
    page.once('dialog', dialog => accept ? dialog.accept() : dialog.dismiss())
    await subject.selectOption('deutsch')
    expect((await confirmation).message()).toContain('Fach wechseln')
    await expect(subject).toHaveValue(accept ? 'deutsch' : 'mathematik')
    await expect(tasks).toHaveCount(accept ? 0 : 8)
  }
  expect(host.questions.map(item => item.notice)).toEqual([false, false, false])
})

test('PDF-Export meldet Schreibfehler im nativen Hinweis', async ({ page }) => {
  const host = await desktop(page)
  host.exportError = 'denied'
  const notice = page.waitForEvent('dialog')
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'PDF exportieren' }).click()
  expect((await notice).type()).toBe('alert')
  expect(host.questions).toEqual([{ message: expect.stringContaining('Speicherort'), notice: true }])
})

for (const example of ['mathematik', 'deutsch', 'hsu', 'Bildaufgabe']) {
  test('Druck und PDF verwenden die A4-Seiten der Vorschau · ' + example, async ({ page, browserName }) => {
    const host = await desktop(page)
    const image = example === 'Bildaufgabe'
    if (image) {
      await page.getByRole('button', { name: 'Eigene Aufgaben' }).click()
      const modal = page.getByRole('dialog')
      await modal.getByLabel('Titel im Pool').fill('Meine Zeichnung')
      await modal.getByLabel('Auftrag auf der Probe').fill('Zeichne das Symbol nach.')
      await modal.locator('input[name=picture]').setInputFiles('public/icon-192.png')
      await modal.getByRole('button', { name: 'Im Pool speichern' }).click()
      await page.getByRole('button', { name: 'Meine Zeichnung', exact: true }).click()
    } else {
      await page.getByLabel('Fach').selectOption(example)
      await page.getByRole('button', { name: /Beispiel mit [68]/ }).click()
    }

    const count = image ? 1 : 2
    await host.action('export')
    await expect.poll(() => host.exports.length).toBe(1)
    expect(host.exports[0].name).toMatch(/\.pdf$/)
    const pdf = await PDFDocument.load(host.exports[0].bytes)
    expect(pdf.getPageCount()).toBe(count)
    for (const sheet of pdf.getPages()) expect(sheet.getSize()).toEqual({ width: 595.28, height: 841.89 })
    if (image) {
      expect(pdf.context.enumerateIndirectObjects().some(([, obj]) =>
        obj instanceof PDFRawStream && obj.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'))).toBe(true)
    }

    await expect(page.getByRole('button', { name: 'PDF exportieren' })).toBeEnabled()
    await host.action('print')
    await expect.poll(() => host.prints).toBe(1)
    const preview = page.locator('dialog.preview .paper')
    await expect(preview).toHaveCount(count)
    const marks = await preview.evaluateAll(pages => pages.map(p => p.innerHTML))
    if (image) await expect(preview.locator('image')).toHaveCount(1)
    const button = page.getByRole('button', { name: 'Drucken', exact: true })
    await button.click()
    await expect.poll(() => host.prints).toBe(2)
    await expect(button).toBeEnabled()
    await host.action('print')
    await expect.poll(() => host.prints).toBe(3)

    await page.emulateMedia({ media: 'print' })
    const printed = page.locator('.print-pages svg')
    await expect(printed.first()).toBeVisible()
    expect(await printed.evaluateAll(pages => pages.map(p => p.innerHTML))).toEqual(marks)
    if (browserName === 'chromium') {
      const actual = await PDFDocument.load(await page.pdf({ preferCSSPageSize: true }))
      expect(actual.getPageCount()).toBe(count)
    }
  })
}
