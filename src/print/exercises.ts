import { writingSpace, type Block, type Tile } from '../tasks/schema'
import { blue, Drawing, ink } from './drawing'
import { wrap } from './layout'
import { drawSpace, spaceHeight } from './space'
import { symbol } from './symbols'

const divider = '#96a9bc'
const tint = '#edf3fa'
const fontSize = 14
const leading = 18

// Measure once so every cell in a row shares a centre, even for wrapped captions.
function tile(c: Drawing, item: Tile, width: number, bold = false, pictureSize = 37) {
  if (typeof item !== 'string') {
    return { h: pictureSize + 2, draw: (x: number, y: number) => symbol(c, item.symbol, x, y, pictureSize) }
  }
  // Keep short labels such as "Donnerstag" on one line in five-column plans.
  const longest = Math.max(...item.split(/\s+/).map(word => c.measure(word, 1)))
  const size = Math.max(12, Math.min(fontSize, Math.floor(width / longest * 10) / 10))
  const lines = wrap(item, width, size, c.measure)
  return {
    h: lines.length * leading,
    draw(x: number, y: number) {
      lines.forEach((s, i) => c.center(s, x, y + 5 + (i - (lines.length - 1) / 2) * leading, size, bold))
    },
  }
}

export function drawMatch(c: Drawing, y: number, w: number, b: Extract<Block, { type: 'match' }>) {
  const box = Math.min(140, w * .32)
  let top = y
  b.left.forEach((left, i) => {
    const pair = [tile(c, left, box - 10), tile(c, b.right[i], box - 10)]
    const h = Math.max(...pair.map(t => t.h)) + 9
    pair.forEach((t, j) => {
      const x = j ? w - box : 0
      c.rect(x, top, box, h, divider, '#fbfcfe', .65)
      t.draw(x + box / 2, top + h / 2)
      c.circle(j ? x - 7 : x + box + 7, top + h / 2, 2.4, ink)
    })
    top += h + 6
  })
  return top - 6 - y
}

export function drawChoices(c: Drawing, y: number, w: number, b: Extract<Block, { type: 'choices' }>) {
  if (w < 350) throw new RangeError('Antworten zum Ankreuzen brauchen eine ganze Zeile.')
  const count = Math.max(...b.rows.map(row => row.options.length))
  const natural = Math.max(...b.rows.flatMap(row => row.options.map(value => c.measure(value, fontSize)))) + 36
  const optionW = Math.min((w - 78) / count, Math.max(w * .57 / count, natural))
  const cueW = w - optionW * count
  let top = y
  b.rows.forEach(({ cue, options }, i) => {
    const item = tile(c, cue, cueW - 12, true)
    const labels = options.map(option => wrap(option, optionW - 33, fontSize, c.measure))
    const h = Math.max(25, item.h, ...labels.map(lines => lines.length * leading)) + 8
    if (i) c.line(0, top, w, top, divider, .6)
    c.rect(0, top + 1, cueW, h - 2, undefined, tint)
    item.draw(cueW / 2, top + h / 2)
    labels.forEach((lines, j) => {
      const x = cueW + (j + .5) * (w - cueW) / labels.length - optionW / 2 + 9
      c.rect(x, top + h / 2 - 8, 16, 16, ink)
      lines.forEach((line, k) => c.label(line, x + 23, top + h / 2 + 5 + (k - (lines.length - 1) / 2) * leading, fontSize))
    })
    top += h
  })
  return top - y
}

export function drawTable(c: Drawing, y: number, w: number, b: Extract<Block, { type: 'table' }>) {
  const cellW = w / b.rows[0].length
  if (cellW < 78) throw new RangeError('Für diese Tabelle ist die Zeile zu schmal.')
  const space = writingSpace(b)
  let top = y
  const rows = b.headers ? [b.headers, ...b.rows] : b.rows
  rows.forEach((row, i) => {
    const head = !!b.headers && i === 0
    const blankH = space && row.includes(null) ? spaceHeight(space) : 0
    const pictureSize = Math.max(37, Math.min(85, blankH - 2, cellW - 10))
    const cells = row.map(value => value === null ? null : tile(c, value, cellW - 10, head, pictureSize))
    const h = Math.max(blankH, ...cells.map(t => t?.h ?? 0)) + 11
    if (head) c.rect(0, top, w, h, undefined, tint)
    c.line(0, top, w, top, divider, .7)
    cells.forEach((cell, j) => {
      if (cell) cell.draw((j + .5) * cellW, top + h / 2)
      else if (space) drawSpace(c, j * cellW + 6, top + (h - blankH) / 2, cellW - 12, space)
    })
    top += h
  })
  c.line(0, top, w, top, divider, .7)
  for (let i = 0; i <= b.rows[0].length; i++) c.line(i * cellW, y, i * cellW, top, divider, .7)
  return top - y
}

export function drawWordGrid(c: Drawing, y: number, w: number, b: Extract<Block, { type: 'wordGrid' }>) {
  const cols = b.rows[0].length
  const step = Math.min(26, w / cols)
  if (step < 21) throw new RangeError('Das Suchgitter benötigt mehr Platz.')
  const list = wrap(b.words.join('  ·  '), w, fontSize, c.measure)
  list.forEach((line, i) => c.center(line, w / 2, y + 14 + i * leading, fontSize, true, blue))
  const x = (w - cols * step) / 2
  const top = y + list.length * leading + 6
  const bottom = top + b.rows.length * step
  for (let i = 0; i <= cols; i++) c.line(x + i * step, top, x + i * step, bottom, divider, .6)
  for (let j = 0; j <= b.rows.length; j++) c.line(x, top + j * step, x + cols * step, top + j * step, divider, .6)
  b.rows.forEach((row, j) => [...row].forEach((letter, i) =>
    c.center(letter, x + (i + .5) * step, top + (j + .5) * step + 5, fontSize)))
  return bottom - y
}
