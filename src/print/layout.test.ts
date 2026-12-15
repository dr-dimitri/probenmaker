import { expect, it } from 'vitest'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import fontkit from '@pdf-lib/fontkit'
import { PDFDocument } from 'pdf-lib'
import { subjects } from '../curriculum/grade1'
import { newProbe } from '../probe'
import { height, layout, width } from './layout'

it('behält selbst bei sehr langen Titeln alle Themen auf dem Papier', async () => {
  const resolve = createRequire(import.meta.url).resolve
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  const [regular, bold] = await Promise.all([400, 700].map(async weight => {
    const path = resolve('@fontsource/dm-sans/files/dm-sans-latin-' + weight + '-normal.woff')
    return pdf.embedFont(await readFile(path), { subset: true })
  }))
  const measure = (text: string, size: number) => bold.widthOfTextAtSize(text, size)
  for (const subject of subjects) {
    const probe = newProbe(subject)
    probe.title = 'W'.repeat(100)
    probe.sections = subject.areas.flatMap(area => area.topics.map(topic => ({
      title: topic.title, topicId: topic.id, area: area.title,
    })))
    const sheets = layout(probe, measure)
    expect(sheets).toHaveLength(Math.ceil(probe.sections.length / 3))
    for (const sheet of sheets) {
      expect(sheet.lines.length).toBeGreaterThan(6)
      for (const label of sheet.labels) {
        expect(label.y).toBeLessThan(height)
        const font = label.bold ? bold : regular
        expect(label.x + font.widthOfTextAtSize(label.text, label.size)).toBeLessThan(width - 40)
      }
    }
  }
})
