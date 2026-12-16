import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { addTask, newExam, totalPoints } from '../probe'
import { fillExample, pool } from '../tasks/catalog'
import { backup, readBackup } from '../files'
import { subjects } from '../curriculum/grade1'
import { rulingIds, rulingLabel, rulings } from '../rulings'
import { renderPdf } from './pdf'
import { height, width } from './layout'

const resolve = createRequire(import.meta.url).resolve
const fonts = Promise.all([400, 700].map(weight =>
  readFile(resolve('@fontsource/dm-sans/files/dm-sans-latin-' + weight + '-normal.woff'))))

it('zeichnet die leere Vorlage und acht Aufgaben auf genau zwei A4-Seiten', async () => {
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
    expect(pdf.getPages().map(p => p.getSize())).toEqual([{ width, height }, { width, height }])
    const text = pages.map(sheet => sheet.labels.map(label => label.text))
    expect(text.flat().join(' ')).not.toMatch(/copyright|©|CC BY|LISUM|creativecommons/i)
    for (const page of pdf.getPages()) expect(page.node.Annots()?.size() ?? 0).toBe(0)
    expect(text[0]).toContain('Name:')
    expect(text[1]).not.toContain('Name:')
    expect(text[1]).toContain('Viel Erfolg!')
    if (name === 'vorlage') {
      expect(text.flat().join(' ')).not.toMatch(/Zeichne|Zerlege|Fisch|LISUM/)
    } else {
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
