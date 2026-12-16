import { PDFDocument, PDFName, PDFString, rgb, type PDFImage } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import regularUrl from '@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff?url'
import boldUrl from '@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff?url'
import { withTitle, type Probe } from '../probe'
import { filename } from '../files'
import { height, layout, width } from './layout'
import { duplexLayout } from './duplex'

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
  const [normalFont, boldFont] = await Promise.all([regularUrl, boldUrl].map(fontData))
  return renderPdf(draft, normalFont, boldFont)
}

export async function renderPdf(draft: Probe, normalFont: ArrayBuffer | Uint8Array, boldFont: ArrayBuffer | Uint8Array) {
  const probe = withTitle(draft)
  const pdf = await PDFDocument.create()
  pdf.setTitle(probe.title)
  pdf.setLanguage('de-DE')
  pdf.setCreator('Probenmaker')
  pdf.registerFontkit(fontkit)
  const [regular, bold] = await Promise.all([normalFont, boldFont].map(font =>
    pdf.embedFont(font, { subset: true })))
  const chars = new Set(bold.getCharacterSet())
  const missing = [...probe.title].find(char => !chars.has(char.codePointAt(0)!))
  if (missing) throw new Error('Das Zeichen „' + missing + '“ im Titel wird in der PDF-Schrift nicht unterstützt.')

  const arrange = probe.template === 'duplex' ? duplexLayout : layout
  const pages = arrange(probe, (text, size) => bold.widthOfTextAtSize(text, size))
  const pictures = new Map<string, PDFImage>()
  for (const sheet of pages) {
    const page = pdf.addPage([width, height])
    for (const mark of sheet.art ?? []) {
      if (mark.kind === 'image') {
        const picture = pictures.get(mark.data) ?? await (mark.data.startsWith('data:image/png;')
          ? pdf.embedPng(mark.data) : pdf.embedJpg(mark.data))
        pictures.set(mark.data, picture)
        const fit = picture.scaleToFit(mark.w, mark.h)
        page.drawImage(picture, {
          ...fit, x: mark.x + (mark.w - fit.width) / 2,
          y: height - mark.y - (mark.h + fit.height) / 2,
        })
      } else {
        page.drawSvgPath(mark.d, {
          x: mark.x, y: height - mark.y, scale: mark.scale,
          color: mark.fill ? color(mark.fill) : undefined,
          borderColor: mark.stroke ? color(mark.stroke) : undefined,
          borderWidth: mark.stroke ? mark.weight / mark.scale : 0,
        })
      }
    }
    for (const line of sheet.lines) {
      page.drawLine({
        start: { x: line.x1, y: height - line.y1 },
        end: { x: line.x2, y: height - line.y2 },
        thickness: line.thickness, color: color(line.color),
      })
    }
    for (const label of sheet.labels) {
      const missingGlyph = [...label.text].find(char => !chars.has(char.codePointAt(0)!))
      if (missingGlyph) throw new RangeError('Das Zeichen „' + missingGlyph + '“ wird in der PDF-Schrift nicht unterstützt.')
      if (label.href) {
        const y = height - label.y
        page.node.addAnnot(pdf.context.register(pdf.context.obj({
          Type: 'Annot', Subtype: 'Link', Border: [0, 0, 0],
          Rect: [label.x, y - 2, label.x + regular.widthOfTextAtSize(label.text, label.size), y + label.size],
          A: { S: PDFName.of('URI'), URI: PDFString.of(label.href) },
        })))
      }
      page.drawText(label.text, {
        x: label.x, y: height - label.y, size: label.size, color: color(label.color),
        font: label.bold ? bold : regular,
      })
    }
  }
  const bytes = await pdf.save()
  const file = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' })
  return { pages, file, filename: filename(probe.title, '.pdf') }
}

export type Printable = Awaited<ReturnType<typeof makePdf>>
