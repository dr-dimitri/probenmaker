import { PDFDocument, rgb } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import regularUrl from '@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff?url'
import boldUrl from '@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff?url'
import { withTitle, type Probe } from '../probe'
import { height, layout, width } from './layout'

function color(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16)
  return rgb((value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255)
}

async function fontData(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Lokale Schrift fehlt')
  return response.arrayBuffer()
}

export async function makePdf(draft: Probe) {
  const probe = withTitle(draft)
  const pdf = await PDFDocument.create()
  pdf.setTitle(probe.title)
  pdf.setLanguage('de-DE')
  pdf.setCreator('Probenmaker')
  pdf.registerFontkit(fontkit)
  const [regular, bold] = await Promise.all([regularUrl, boldUrl].map(async url =>
    pdf.embedFont(await fontData(url), { subset: true })))
  const chars = new Set(bold.getCharacterSet())
  const missing = [...probe.title].find(char => !chars.has(char.codePointAt(0)!))
  if (missing) throw new Error('Das Zeichen „' + missing + '“ im Titel wird in der PDF-Schrift nicht unterstützt.')

  const pages = layout(probe, (text, size) => bold.widthOfTextAtSize(text, size))
  for (const sheet of pages) {
    const page = pdf.addPage([width, height])
    for (const line of sheet.lines) {
      page.drawLine({
        start: { x: line.x1, y: height - line.y1 },
        end: { x: line.x2, y: height - line.y2 },
        thickness: line.thickness, color: color(line.color),
      })
    }
    for (const label of sheet.labels) {
      page.drawText(label.text, {
        x: label.x, y: height - label.y, size: label.size, color: color(label.color),
        font: label.bold ? bold : regular,
      })
    }
  }
  const bytes = await pdf.save()
  const file = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' })
  const name = probe.title.replace(/[^\p{L}\p{N}._ -]+/gu, '-').replace(/^\.+/, '') || 'Probe'
  return { pages, file, filename: name + '.pdf' }
}

export type Printable = Awaited<ReturnType<typeof makePdf>>
