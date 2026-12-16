import type { Block } from '../tasks/schema'
import { blue, Drawing, ink } from './drawing'
import { symbol } from './symbols'

type Walls = Extract<Block, { type: 'walls' }>
type Money = Extract<Block, { type: 'money' }>
type Prices = Extract<Block, { type: 'prices' }>

const divider = '#aebccc'
const paper = '#edf3fa'

export function drawWalls(c: Drawing, y: number, width: number, { items }: Walls) {
  const panel = width / items.length
  if (panel < 124) throw new RangeError('Die Zahlenmauern benötigen mehr Platz nebeneinander.')
  const brick = Math.min(48, (panel - 12) / 3)
  const pitch = 33
  items.forEach((values, i) => {
    const mid = panel * (i + .5)
    let k = 0
    for (let row = 0; row < 3; row++) {
      const count = 3 - row
      const top = y + (2 - row) * pitch
      for (let j = 0; j < count; j++) {
        const x = mid + (j + .5 - count / 2) * brick
        const value = values[k++]
        c.rect(x - brick / 2 + 1, top, brick - 2, pitch - 2, ink, value === null ? '#ffffff' : '#f5e1c9')
        if (value !== null) c.center(String(value), x, top + 21, 17)
      }
    }
  })
  return pitch * 3 - 2
}

// Classroom money uses clear value labels, including on monochrome copies.
function coin(c: Drawing, x: number, y: number, value: number, euros: boolean) {
  const gold = '#f6d684', silver = '#e5ebf0', copper = '#f5bf9d'
  const r = value === 1 ? 16 : 18
  const rim = euros ? (value === 1 ? gold : silver) : (value < 10 ? copper : gold)
  const face = euros ? (value === 1 ? silver : gold) : rim
  c.circle(x, y, r, rim, ink)
  c.circle(x, y, r - (euros ? 4 : 2.5), face, '#766e5a', .6)
  c.center(String(value), x, y + .5, 14)
  c.center(euros ? '€' : 'ct', x, y + 10, 9)
}

function note(c: Drawing, x: number, y: number, value: number) {
  const tint = value === 5 ? '#dceadf' : value === 10 ? '#fad3c1' : '#cce0f7'
  c.rect(x - 28, y - 16, 56, 32, ink, tint)
  c.rect(x - 25, y - 13, 50, 26, '#66747e', undefined, .55)
  for (const dx of [-21, 21]) for (const dy of [-9, 9]) c.circle(x + dx, y + dy, 1.5, ink)
  c.center(value + ' €', x, y + 5, 15)
}

function moneyPieces(c: Drawing, y: number, left: number, right: number, pieces: number[], euros: boolean) {
  const widths = pieces.map(value => euros && value >= 5 ? 56 : 36)
  const free = right - left - widths.reduce<number>((sum, w) => sum + w, 0)
  const gap = Math.min(16, free / Math.max(1, pieces.length - 1))
  if (gap < 4) throw new RangeError('Zu viele Geldstücke in einer Reihe.')
  let x = left + (free - gap * (pieces.length - 1)) / 2
  pieces.forEach((value, i) => {
    const cx = x + widths[i] / 2
    if (euros && value >= 5) note(c, cx, y, value)
    else coin(c, cx, y, value, euros)
    x += widths[i] + gap
  })
}

function amountLine(c: Drawing, x: number, y: number, unit: string) {
  c.line(x, y + 10, x + 40, y + 10)
  c.label(unit, x + 46, y + 6, 15, true)
}

export function drawMoney(c: Drawing, y: number, width: number, block: Money) {
  if (width < 400) throw new RangeError('Die Geldaufgabe braucht eine ganze Zeile.')
  const { mode, rows } = block
  const euros = block.unit === 'euro'
  const unit = euros ? '€' : 'ct'
  const header = mode === 'change' ? 23 : 0
  if (header) {
    c.rect(0, y, width, header, undefined, paper)
    c.center('Preis', 43, y + 16, 13, true, blue)
    c.center('Bezahlt', width / 2, y + 16, 13, true, blue)
    c.center('Zurück', width - 49, y + 16, 13, true, blue)
  }
  const pitch = 49
  rows.forEach(({ pieces, target }, i) => {
    const top = y + header + i * pitch
    const cy = top + pitch / 2
    if (i) c.line(5, top, width - 5, top, divider, .6)
    if (mode === 'count') {
      moneyPieces(c, cy, 0, width - 124, pieces, euros)
      c.center('=', width - 111, cy + 6, 16)
      amountLine(c, width - 88, cy, unit)
    } else if (mode === 'complete') {
      moneyPieces(c, cy, 0, width - 183, pieces, euros)
      c.center('+', width - 171, cy + 6, 17)
      amountLine(c, width - 151, cy, unit)
      c.center('=  ' + target + ' ' + unit, width - 44, cy + 6, 16)
    } else {
      c.rect(9, cy - 15, 68, 30, undefined, paper)
      c.center(target + ' ' + unit, 43, cy + 6, 16)
      moneyPieces(c, cy, 88, mode === 'remove' ? width : width - 88, pieces, euros)
      if (mode === 'change') amountLine(c, width - 80, cy, unit)
    }
  })
  return header + rows.length * pitch
}

export function drawPrices(c: Drawing, y: number, width: number, { symbols, receipts }: Prices) {
  if (width < 400) throw new RangeError('Das Preisrätsel braucht eine ganze Zeile.')
  const mid = width - 154
  c.line(mid, y + 3, mid, y + 95, divider)
  receipts.forEach(([a, b, total], i) => {
    const cy = y + 24 + i * 50
    const count = a + b
    const spacing = 63
    for (let j = 0; j < count; j++) {
      const x = (mid - 80) / 2 + (j - (count - 1) / 2) * spacing
      symbol(c, j < a ? symbols[0] : symbols[1], x, cy, 38)
      if (j) c.center('+', x - spacing / 2, cy + 5, 16)
    }
    c.center('=  ' + total + ' €', mid - 46, cy + 6, 17)
    symbol(c, symbols[i], mid + 33, cy, 38)
    c.center('=', mid + 67, cy + 5, 16)
    amountLine(c, mid + 82, cy, '€')
  })
  return 98
}
