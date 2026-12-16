import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { addSpace, addTask, newExam, totalPoints, type Probe } from '../probe'
import { fillExample, pool } from '../tasks/catalog'
import { backup, readBackup } from '../files'
import { subjects } from '../curriculum/grade1'
import { rulingIds, rulingLabel, rulings } from '../rulings'
import { renderPdf } from './pdf'
import { duplexLayout } from './duplex'
import { height, width } from './layout'

const resolve = createRequire(import.meta.url).resolve
const fonts = Promise.all([400, 700].map(weight =>
  readFile(resolve('@fontsource/dm-sans/files/dm-sans-latin-' + weight + '-normal.woff'))))

it('druckt die leere Vorlage auf eine A4-Seite und die acht Beispielaufgaben auf zwei', async () => {
  const [normal, bold] = await fonts
  const blank = newExam()
  const filled = fillExample(newExam())
  const saved = backup(filled)
  expect(await readBackup(saved.file)).toEqual(filled)
  expect(totalPoints(filled)).toBe(33)
  for (const [name, probe] of [['vorlage', blank], ['mathematik', filled]] as const) {
    const { pages, file } = await renderPdf(probe, normal, bold)
    const bytes = new Uint8Array(await file.arrayBuffer())
    const pdf = await PDFDocument.load(bytes)
    expect(pdf.getPageCount()).toBe(name === 'vorlage' ? 1 : 2)
    for (const page of pdf.getPages()) expect(page.getSize()).toEqual({ width, height })
    const text = pages.map(sheet => sheet.labels.map(label => label.text))
    expect(text.flat().join(' ')).not.toMatch(/copyright|©|CC BY|LISUM|creativecommons/i)
    for (const page of pdf.getPages()) expect(page.node.Annots()?.size() ?? 0).toBe(0)
    expect(text[0]).toContain('Name:')
    expect(text.at(-1)).toContain('Viel Erfolg!')
    expect(text.at(-1)).toContain('Punkte')
    if (name === 'vorlage') {
      expect(text[0]).toContain('Seite 1 von 1')
      expect(text[0]).toContain('5.')
      expect(text[0]).not.toContain('6.')
      expect(text.flat().join(' ')).not.toMatch(/Zeichne|Zerlege|Fisch|LISUM/)
    } else {
      expect(text[1]).not.toContain('Name:')
      expect(text[0]).not.toContain('Viel Erfolg!')
      expect(text[0]).toContain('5.')
      expect(text[1]).toContain('6.')
      expect(text[1]).toContain('/33')
    }
    if (process.env.WRITE_EXAMPLES) {
      await mkdir('tmp/pdfs', { recursive: true })
      await writeFile('tmp/pdfs/' + name + '.pdf', bytes)
    }
  }
  if (process.env.WRITE_EXAMPLES) await writeFile('tmp/pdfs/mathematik.probenmaker.json', await saved.file.text())
})

function pageNumbers(probe: Probe) {
  const pages = duplexLayout(probe, (text, size) => text.length * size * .5)
  return pages.map((page, i) => {
    const labels = page.labels.map(l => l.text)
    expect(labels).toContain('Seite ' + (i + 1) + ' von ' + pages.length)
    expect(labels.includes('Name:')).toBe(i === 0)
    expect(labels.includes('Punkte')).toBe(i === pages.length - 1)
    expect(labels.includes('Viel Erfolg!')).toBe(i === pages.length - 1)
    return labels.filter(l => /^\d+\.$/.test(l)).map(parseFloat)
  })
}

it('fügt Seiten erst bei Überlauf ein und nimmt sie beim Kürzen wieder weg', () => {
  let probe = newExam()
  for (let i = 1; i <= 6; i++) probe = addSpace(probe, 'grid')
  // Six four-row grids just fit. One more line leaves room for the grid but not the footer.
  expect(pageNumbers(probe)).toEqual([[1, 2, 3, 4, 5, 6]])
  probe.sections[5].space!.rows = 5
  expect(pageNumbers(probe)).toEqual([[1, 2, 3, 4, 5], [6]])
  probe.sections[5].space!.rows = 4
  expect(pageNumbers(probe)).toEqual([[1, 2, 3, 4, 5, 6]])
  for (let i = 7; i <= 14; i++) probe = addSpace(probe, 'grid')
  expect(pageNumbers(probe)).toEqual([[1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12, 13], [14]])
  probe.sections.splice(1)
  expect(pageNumbers(probe)).toEqual([[1]])
})

it('zählt nur bewertete Teile und erhält die Summe bei zusätzlichem Schreibplatz', () => {
  const draft = addSpace(newExam(), 'primary')
  const score = (probe: Probe) => {
    const labels = duplexLayout(probe, (s, size) => s.length * size * .5).at(-1)!.labels
    return labels[labels.findIndex(l => l.text === 'Punkte') + 1].text
  }
  expect(score(draft)).toBe('/')
  const mixed = addTask(draft, pool[0])
  expect(score(mixed)).toBe('/' + pool[0].points)
  mixed.sections[1].points = 0
  expect(score(mixed)).toBe('/0')
  mixed.sections[0].points = 4
  expect(score(addSpace(mixed, 'blank'))).toBe('/4')
})

it('bewahrt manuelle Umbrüche ohne leere erste Seite und berücksichtigt lange Titel', () => {
  let probe = newExam()
  for (let i = 0; i < 6; i++) probe = addSpace(probe, 'grid')
  probe.sections[0].pageBreak = true
  probe.sections[2].pageBreak = true
  expect(pageNumbers(probe)).toEqual([[1, 2], [3, 4, 5, 6]])
  probe.sections[2].pageBreak = false
  probe.title = 'W'.repeat(100)
  expect(pageNumbers(probe)).toEqual([[1, 2, 3, 4, 5], [6]])
})

it('lässt bei einer hohen Aufgabe den Abschluss auf derselben Seite', async () => {
  const [normal, bold] = await fonts
  const probe = addTask(newExam(), { ...pool[0], prompt: 'Schreibe die Zahlen ab.', blocks: [
    { type: 'text', text: '1 2 3 4 5' }, { type: 'space', style: 'primary', rows: 10 },
  ] })
  expect(await readBackup(backup(probe).file)).toEqual(probe)
  const { pages } = await renderPdf(probe, normal, bold)
  expect(pages).toHaveLength(1)
  const end = pages[0].labels.find(label => label.text === 'Punkte')!.y - 15
  const rules = pages[0].lines.filter(line => line.color === '#496387')
  expect(rules).toHaveLength(10)
  expect(rules.at(-1)!.y2).toBeLessThan(end)
  expect(pageNumbers(probe)).toEqual([[1]])
})

it('speichert alle Lineaturen und druckt Linien vorn und Kästchen hinten auf A4', async () => {
  const [normal, bold] = await fonts
  const probe = newExam()
  probe.title = 'Schreibflächen im Überblick'
  probe.subtitle = 'DIN A4 · Für die angegebenen Maße mit 100 % drucken'
  const topics = subjects.find(s => s.id === probe.subjectId)!.areas.flatMap(a => a.topics)
  probe.sections = rulingIds.map((style, i) => {
    const { guides, mm } = rulings[style]
    const label = guides ? rulingLabel(style) + (style === 'line0' ? ' · mit Häuschen' : '') :
      'Lineatur ' + rulings[style].code + ' · Kästchen ' + mm + ' × ' + mm + ' mm'
    return {
      topicId: topics[i].id, area: guides ? 'Linien' : 'Kästchen', title: label,
      space: { type: 'space', style, rows: [2, 2, 2, 2, 2, 6, 8, 10][i] },
      pageBreak: style === 'gridR',
    }
  })
  expect(await readBackup(backup(probe).file)).toEqual(probe)
  const { pages, file } = await renderPdf(probe, normal, bold)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const pdf = await PDFDocument.load(bytes)
  expect(pdf.getPages().map(p => p.getSize())).toEqual([{ width, height }, { width, height }])
  for (const [i, section] of probe.sections.entries()) {
    expect(pages[i < 5 ? 0 : 1].labels.map(label => label.text)).toContain(section.title)
  }
  if (process.env.WRITE_EXAMPLES) {
    await mkdir('tmp/pdfs', { recursive: true })
    await writeFile('tmp/pdfs/lineaturen.pdf', bytes)
  }
})

it('platziert alle Aufgaben auch bei mehreren Blättern innerhalb des Satzspiegels', async () => {
  const [normal, bold] = await fonts
  for (const subject of subjects.filter(s => ['mathematik', 'deutsch', 'hsu'].includes(s.id))) {
    const probe = pool.reduce((p, task) => addTask(p, task), newExam(subject))
    const { pages } = await renderPdf(probe, normal, bold)
    expect(pages.every(sheet => sheet.labels.some(label => /^\d+\.$/.test(label.text)))).toBe(true)
    const numbers = pages.flatMap(sheet => sheet.labels.map(l => l.text).filter(s => /^\d+\.$/.test(s)))
    expect(numbers).toEqual(probe.sections.map((_, i) => (i + 1) + '.'))
    for (const sheet of pages) {
      expect(sheet.labels.map(l => l.text).join(' ')).not.toMatch(/copyright|©|CC BY|LISUM|creativecommons/i)
      for (const line of sheet.lines) {
        expect(Math.max(line.y1, line.y2)).toBeLessThan(height - 50)
        expect(Math.max(line.x1, line.x2)).toBeLessThan(width - 40)
      }
    }
  }
})

it('druckt die neue Matheprobe mit Bildern, Zahlenmauern und Geld auf zwei Seiten', async () => {
  const [normal, bold] = await fonts
  const ids = ['minusbilder-zehn', 'haus-vierzehn', 'haus-achtzehn', 'mauer-uebergang',
    'cent-streichen', 'wechsel-zwanzig', 'preis-drachen']
  const probe = ids.reduce((exam, id) => addTask(exam, pool.find(task => task.id === id)!), newExam())
  probe.subtitle = 'Zahlen bis 20 · Euro und Cent'
  const saved = backup(probe)
  expect(await readBackup(saved.file)).toEqual(probe)
  expect(totalPoints(probe)).toBe(27)
  const { pages, file } = await renderPdf(probe, normal, bold)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const pdf = await PDFDocument.load(bytes)
  expect(pdf.getPages().map(p => p.getSize())).toEqual([{ width, height }, { width, height }])
  const labels = pages.map(page => page.labels.map(l => l.text).join(' '))
  expect(labels[0]).toContain('4.')
  expect(labels[1]).toContain('5.')
  expect(labels[1]).toContain('7.')
  expect(labels[1]).toContain('/27')
  expect(labels.join(' ')).not.toMatch(/lernwolf|copyright|©/i)
  if (process.env.WRITE_EXAMPLES) {
    await mkdir('tmp/pdfs', { recursive: true })
    await writeFile('tmp/pdfs/rechnen-und-geld.pdf', bytes)
    await writeFile('tmp/pdfs/rechnen-und-geld.probenmaker.json', await saved.file.text())
  }
})

it.each([
  {
    subject: 'deutsch', name: 'deutsch-lesen-schreiben', subtitle: 'Buchstaben, Wörter und Sätze', points: 22,
    ids: ['de-paare', 'de-silben-lesen', 'de-selbstlaute', 'de-zettel', 'de-artikel-wetter', 'de-satzbau'],
  },
  {
    subject: 'hsu', name: 'hsu-zeit-wetter', subtitle: 'Woche, Jahr und Wetter', points: 25,
    ids: ['hsu-nachbartage', 'hsu-jahr', 'hsu-jahreszeiten', 'hsu-monatssuche', 'hsu-wetterwoche', 'hsu-wind'],
  },
])('öffnet und druckt die Fachprobe $subject mit drei Aufgaben pro Seite', async example => {
  const probe = fillExample(newExam(subjects.find(s => s.id === example.subject)!))
  expect(probe.subtitle).toBe(example.subtitle)
  const saved = backup(probe)
  expect(await readBackup(saved.file)).toEqual(probe)
  expect(probe.sections.map(s => s.task?.id)).toEqual(example.ids)
  expect(totalPoints(probe)).toBe(example.points)
  const [normal, bold] = await fonts
  const { pages, file } = await renderPdf(probe, normal, bold)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const pdf = await PDFDocument.load(bytes)
  expect(pdf.getPages().map(p => p.getSize())).toEqual([{ width, height }, { width, height }])
  const labels = pages.map(sheet => sheet.labels.map(label => label.text))
  expect(labels.map(page => page.filter(text => /^\d+\.$/.test(text)))).toEqual([['1.', '2.', '3.'], ['4.', '5.', '6.']])
  expect(labels[1]).toContain('/' + example.points)
  if (process.env.WRITE_EXAMPLES) {
    await mkdir('tmp/pdfs', { recursive: true })
    await writeFile('tmp/pdfs/' + example.name + '.pdf', bytes)
    await writeFile('tmp/pdfs/' + example.name + '.probenmaker.json', await saved.file.text())
  }
})
