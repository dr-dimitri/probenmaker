import type { Art, Measure, Sheet } from './layout'

export const ink = '#1c2028'
export const blue = '#164979'
export const gray = '#8995a2'
export const mm = 72 / 25.4

// All positions are in PDF points, with the origin at the top left.
export class Drawing implements Sheet {
  labels: Sheet['labels'] = []
  lines: Sheet['lines'] = []
  art: Art[] = []
  measure: Measure

  constructor(measure: Measure) { this.measure = measure }

  label(text: string, x: number, y: number, size: number, bold = false, color = ink, href?: string) {
    this.labels.push({ text, x, y, size, bold, color, href })
  }

  center(text: string, x: number, y: number, size: number, bold = true, color = ink) {
    this.label(text, x - this.measure(text, size) / 2, y, size, bold, color)
  }

  line(x1: number, y1: number, x2: number, y2: number, color = ink, thickness = 0.85) {
    this.lines.push({ x1, y1, x2, y2, color, thickness })
  }

  path(x: number, y: number, d: string, scale = 1, fill?: string, stroke?: string, weight = 1) {
    this.art.push({ kind: 'shape', x, y, d, scale, fill, stroke, weight })
  }

  rect(x: number, y: number, w: number, h: number, stroke: string, fill?: string, weight = .85) {
    this.path(x, y, 'M0 0 H' + w + ' V' + h + ' H0 Z', 1, fill, stroke, weight)
  }

  circle(x: number, y: number, r: number, fill: string, stroke?: string, weight = .85) {
    this.path(x, y, 'M1 0 C1 .552 .552 1 0 1 C-.552 1 -1 .552 -1 0 C-1 -.552 -.552 -1 0 -1 C.552 -1 1 -.552 1 0 Z',
      r, fill, stroke, weight)
  }

  place(source: Sheet, x: number, y: number) {
    for (const mark of source.art ?? []) this.art.push({ ...mark, x: x + mark.x, y: y + mark.y })
    for (const mark of source.labels) this.labels.push({ ...mark, x: x + mark.x, y: y + mark.y })
    for (const line of source.lines) this.lines.push({
      ...line, x1: x + line.x1, x2: x + line.x2, y1: y + line.y1, y2: y + line.y2,
    })
  }
}
