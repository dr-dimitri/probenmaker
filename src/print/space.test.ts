import { expect, it } from 'vitest'
import { spaceSchema, blockSchema, writingSpace } from '../tasks/schema'
import { Drawing, mm } from './drawing'
import { contentWidth } from './duplex'
import { drawSpace } from './space'

it('zeichnet ganze Quadrate mit derselben Kantenlänge bei voller und halber Breite', () => {
  for (const [style, size] of [['gridR', 10], ['grid', 7], ['grid5', 5]] as const) {
    for (const width of [contentWidth(false), contentWidth(true), 70 * mm]) {
      const c = new Drawing(() => 0)
      const h = drawSpace(c, 9, 13, width, { type: 'space', style, rows: 4 })
      const vertical = c.lines.filter(l => l.x1 === l.x2)
      const horizontal = c.lines.filter(l => l.y1 === l.y2)
      expect(h / mm).toBeCloseTo(4 * size)
      expect(horizontal).toHaveLength(5)
      expect(vertical.length - 1).toBe(Math.floor(width / mm / size + 1e-8))
      expect(vertical[0].x1).toBeGreaterThanOrEqual(9 - 1e-6)
      expect(vertical.at(-1)!.x1).toBeLessThanOrEqual(9 + width + 1e-6)
      for (let i = 1; i < vertical.length; i++) expect((vertical[i].x1 - vertical[i - 1].x1) / mm).toBeCloseTo(size)
      for (let i = 1; i < horizontal.length; i++) expect((horizontal[i].y1 - horizontal[i - 1].y1) / mm).toBeCloseTo(size)
    }
  }
})

it('unterscheidet Schreibzeilen, Hilfslinien und das Häuschen bei Lineatur 0', () => {
  for (const [style, count, size] of [
    ['line0', 4, 6], ['primary', 4, 5], ['line2', 4, 4], ['line3', 2, 3.5], ['lines', 1, 10],
  ] as const) {
    const c = new Drawing(() => 0)
    const h = drawSpace(c, 10, 12, 340, { type: 'space', style, rows: 3 })
    expect(c.lines).toHaveLength(3 * count)
    expect(c.art.filter(mark => mark.kind === 'shape' && mark.d.includes(' L'))).toHaveLength(style === 'line0' ? 3 : 0)
    for (const [i, line] of c.lines.entries()) {
      expect(line.y1).toBeGreaterThanOrEqual(12)
      expect(line.y2).toBeLessThanOrEqual(12 + h + 1e-6)
      expect(line.x1).toBeCloseTo(style === 'line0' ? 10 + 12 * mm : 10)
      if (i && (count === 1 || i % count)) expect((line.y1 - c.lines[i - 1].y1) / mm).toBeCloseTo(size)
    }
  }
})

it('erlaubt die eigene Lineatur unter Wortbildern und lässt Zahlenfelder unverändert', () => {
  const block = { type: 'pictures', items: [{ symbol: 'apple', count: 1 }], answer: 'word' }
  const writing = { type: 'space', style: 'line2', rows: 2 }
  expect(writingSpace(blockSchema.parse(block))).toEqual({ type: 'space', style: 'primary', rows: 1 })
  expect(writingSpace(blockSchema.parse({ ...block, writing }))).toEqual(writing)
  expect(blockSchema.safeParse({ ...block, writing, answer: 'count' }).success).toBe(false)
  expect(spaceSchema.safeParse({ ...writing, style: 'grid8' }).success).toBe(false)
})
