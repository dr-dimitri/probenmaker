import { PDFDocument, rgb, type PDFImage } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import regularUrl from '@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff?url'
import boldUrl from '@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff?url'
import extendedUrl from '@fontsource/dm-sans/files/dm-sans-latin-ext-400-normal.woff?url'
import boldExtendedUrl from '@fontsource/dm-sans/files/dm-sans-latin-ext-700-normal.woff?url'
import { withTitle, type Probe } from '../probe'
import { filename } from '../files'
import { height, layout, width } from './layout'
import { duplexLayout } from './duplex'
import { printText } from './text'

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
  const [normalFont, boldFont, ...extended] = await Promise.all(
    [regularUrl, boldUrl, extendedUrl, boldExtendedUrl].map(fontData))
  return renderPdf(draft, normalFont, boldFont, extended)
}

type FontData = ArrayBuffer | Uint8Array

export async function renderPdf(draft: Probe, normalFont: FontData, boldFont: FontData, extended: FontData[] = []) {
  const probe = withTitle(draft)
  const pdf = await PDFDocument.create()
  pdf.setTitle(probe.title)
  pdf.setLanguage('de-DE')
  pdf.setCreator('Probenmaker')
  pdf.registerFontkit(fontkit)
  const [regular, bold, ...extra] = await Promise.all([normalFont, boldFont, ...extended].map(font =>
    pdf.embedFont(font, { subset: true })))
  const text = printText(pdf, regular, bold, extra)
  const arrange = probe.template === 'duplex' ? duplexLayout : layout
  const pages = arrange(probe, text.measure)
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
    for (const label of sheet.labels) text.draw(page, label, color(label.color))
  }
  const bytes = await pdf.save()
  const file = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' })
  return { pages, file, filename: filename(probe.title, '.pdf') }
}

export type Printable = Awaited<ReturnType<typeof makePdf>>
