import { StandardFonts, type PDFDocument, type PDFFont, type PDFPage, type RGB } from 'pdf-lib'
import type { Sheet } from './layout'

type Run = { text: string; font?: PDFFont }

// Use identical widths for line breaks, centring and drawing, including mixed
// scripts. The two built-in PDF fonts supply arrows, maths signs and checkmarks.
export function printText(pdf: PDFDocument, regular: PDFFont, bold: PDFFont, extended: PDFFont[]) {
  const fonts = new Map<number, [PDFFont, PDFFont]>()
  function register(normal: PDFFont, strong = normal) {
    for (const code of normal.getCharacterSet()) {
      if (!fonts.has(code)) fonts.set(code, [normal, strong])
    }
  }
  register(regular, bold)
  if (extended.length) register(extended[0], extended[1])
  register(pdf.embedStandardFont(StandardFonts.Symbol))
  register(pdf.embedStandardFont(StandardFonts.ZapfDingbats))

  function runs(value: string, strong: boolean) {
    const parts: Run[] = []
    const text = value.normalize('NFC').replace(/[‐‑]/g, '-').replace(/[\uFE0E\uFE0F]/g, '')
    for (const char of text) {
      // Common worksheet placeholders are geometric shapes, one per character.
      if ('□☐○'.includes(char)) {
        parts.push({ text: char })
        continue
      }
      const font = fonts.get(char.codePointAt(0)!)?.[strong ? 1 : 0]
      if (!font) throw new RangeError('Das Zeichen „' + char + '“ wird in der PDF-Schrift nicht unterstützt.')
      const previous = parts.at(-1)
      if (previous?.font === font) previous.text += char
      else parts.push({ text: char, font })
    }
    return parts
  }

  const width = (part: Run, size: number) => part.font?.widthOfTextAtSize(part.text, size) ?? size

  function measure(text: string, size: number) {
    return runs(text, true).reduce((sum, part) => sum + width(part, size), 0)
  }

  function draw(page: PDFPage, label: Sheet['labels'][number], color: RGB) {
    let x = label.x
    const y = page.getHeight() - label.y
    const size = label.size
    for (const part of runs(label.text, label.bold)) {
      if (part.font) {
        page.drawText(part.text, { x, y, size, color, font: part.font })
      } else {
        const border = { borderColor: color, borderWidth: size * .065 }
        if (part.text === '○') {
          page.drawCircle({ ...border, x: x + size / 2, y: y + size * .35, size: size * .38 })
        } else {
          page.drawSquare({ ...border, x: x + size * .12, y: y - size * .03, size: size * .76 })
        }
      }
      x += width(part, size)
    }
  }
  return { measure, draw }
}
