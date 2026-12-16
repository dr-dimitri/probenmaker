import { writingSpace, type Block, type Task } from '../tasks/schema'
import { drawSpace, spaceHeight } from './space'
import { Drawing, gray, ink, mm } from './drawing'
import { wrap, type Measure } from './layout'
import { symbol } from './symbols'
import { drawMoney, drawPrices, drawWalls } from './math'
import { drawChoices, drawMatch, drawTable, drawWordGrid } from './exercises'

type Cells = Extract<Block, { type: 'cells' }>
type Pictures = Extract<Block, { type: 'pictures' }>

function cells(c: Drawing, y: number, w: number, block: Cells) {
  const boxes = block.style === 'boxes'
  const longest = Math.max(...block.rows.map(row => row.length))
  const maxColumns = block.rows.length === 3 ? 3 : 2
  const columns = boxes ? 1 : Math.max(1, Math.min(block.rows.length, maxColumns, Math.floor(w / (longest * 23 + 26))))
  const cell = Math.min(boxes ? 39 : 31, (w / columns - (columns > 1 ? 26 : 5)) / longest)
  if (cell < 23) throw new RangeError('Zu viele Kästchen in einer Zeile.')
  const pitch = boxes ? 35 : 40
  block.rows.forEach((row, i) => {
    const mid = (i % columns + .5) * w / columns
    const top = y + Math.floor(i / columns) * pitch
    row.forEach((value, j) => {
      const x = mid + (j + .5 - row.length / 2) * cell
      if (boxes) c.rect(x - (cell - 3) / 2, top, cell - 3, 29, ink)
      else if (value === null) c.line(x - cell * .46, top + 24, x + cell * .46, top + 24)
      if (value !== null) {
        const valueText = String(value)
        const size = Math.min(17, (cell - 6) / c.measure(valueText, 1))
        c.center(valueText, x, top + 20, size)
      }
    })
  })
  return Math.ceil(block.rows.length / columns) * pitch - 5
}

function pictures(c: Drawing, y: number, width: number, block: Pictures) {
  const each = width / block.items.length
  const answer = block.answer
  const space = writingSpace(block)
  const framed = answer === 'sum' || answer === 'difference' || answer === 'none'
  const h = framed ? 77 : 65
  if (each < 72) throw new RangeError('Die Bilder benötigen eine breitere Zeile.')
  block.items.forEach(({ symbol: name, count, second }, i) => {
    const x = i * each
    const mid = x + each / 2
    const w = each - 10
    if (framed) c.rect(x + 5, y, w, h, '#58616c', '#ffffff', .75)
    if (answer === 'difference') {
      const cols = Math.min(5, count)
      const step = Math.min(33, (w - 4) / cols)
      const r = step * .44
      for (let k = 0; k < count; k++) {
        const row = Math.floor(k / cols)
        const rowSize = Math.min(cols, count - row * cols)
        const cx = mid + (k % cols + .5 - rowSize / 2) * step
        const cy = y + (count > cols ? 21 + row * 35 : h / 2)
        symbol(c, name, cx, cy, step - 2)
        if (k >= count - (second ?? 0)) {
          c.line(cx - r, cy + r, cx + r, cy - r, '#ffffff', 4.5)
          c.line(cx - r, cy + r, cx + r, cy - r, '#8e2632', 2.4)
        }
      }
    } else if (second !== undefined) {
      // Two visibly separate rows also work when photocopied in black and white.
      for (const [row, n] of [count, second].entries()) {
        const step = Math.min(33, (w - 4) / n)
        for (let k = 0; k < n; k++) {
          symbol(c, name, mid + (k + .5 - n / 2) * step, y + (row ? 55 : 21), step - 1, row === 1)
        }
      }
    } else if (answer === 'none') {
      const step = w / 4.5
      for (let k = 0; k < count; k++) {
        symbol(c, name, mid + (k % 4 - 1.5) * step, y + 20 + 35 * Math.floor(k / 4), Math.min(25, step - 1))
      }
    } else {
      const columns = Math.ceil(count / 2)
      const step = Math.min(31, w / columns)
      for (let k = 0; k < count; k++) {
        symbol(c, name, mid + (k % columns + .5 - columns / 2) * step,
          y + (count === 1 ? 31 : 15 + Math.floor(k / columns) * 32), count === 1 ? 52 : step - 2)
      }
    }
    if (answer === 'count' || answer === 'letter') c.rect(mid - 16, y + h + 4, 32, 29, ink)
    if (answer === 'sum' || answer === 'difference') c.line(x + 9, y + h + 30, x + each - 9, y + h + 30)
    if (space) drawSpace(c, x + 5, y + h + 5, w, space)
  })
  return h + (space ? 5 + spaceHeight(space) : answer === 'none' ? 0 : 35)
}

function blockContent(c: Drawing, y: number, w: number, block: Block): number {
  const mid = w / 2
  switch (block.type) {
    case 'text': {
      const lines = wrap(block.text, w, 14, c.measure)
      lines.forEach((line, i) => c.label(line, 0, y + 14 + i * 19, 14))
      return lines.length * 19
    }
    case 'image': {
      const h = block.heightMm * mm
      c.art.push({ kind: 'image', data: block.data, alt: block.alt, x: 0, y, w, h })
      return h
    }
    case 'space': return drawSpace(c, 0, y, w, block)
    case 'cells': return cells(c, y, w, block)
    case 'pictures': return pictures(c, y, w, block)
    case 'match': return drawMatch(c, y, w, block)
    case 'choices': return drawChoices(c, y, w, block)
    case 'table': return drawTable(c, y, w, block)
    case 'wordGrid': return drawWordGrid(c, y, w, block)
    case 'walls': return drawWalls(c, y, w, block)
    case 'money': return drawMoney(c, y, w, block)
    case 'prices': return drawPrices(c, y, w, block)
    case 'house': {
      c.path(mid, y, 'M-63 35 L-51 1 H51 L63 35 Z', 1, '#e39985', ink)
      c.rect(mid - 16, y + 6, 32, 24, ink, '#ffffff')
      c.center(String(block.roof), mid, y + 24, 16)
      block.left.forEach((value, i) => {
        const top = y + 35 + i * 28
        for (let col = -1; col <= 1; col++) c.rect(mid + col * 37 - 18.5, top, 37, 28, ink)
        c.center(String(value), mid - 37, top + 19, 15)
        c.center('+', mid, top + 19, 15)
      })
      return 35 + block.left.length * 28
    }
    case 'pattern': {
      const step = w / block.items.length
      if (step < 25) throw new RangeError('Die Musterreihe ist zu breit.')
      const size = Math.min(step - 5, 37)
      block.items.forEach((motif, i) => {
        const cx = (i + .5) * step
        if (motif) symbol(c, motif, cx, y + size / 2, size)
        else c.line(cx - size / 2, y + size, cx + size / 2, y + size, gray)
      })
      return size + 2
    }
    case 'tens': {
      const cols = Math.min(block.filled.length, Math.max(1, Math.min(3, Math.floor(w / 125))))
      const pitch = Math.min((w / cols - 18) / 10, 15)
      block.filled.forEach((n, i) => {
        const cx = (i % cols + .5) * w / cols
        const top = y + Math.floor(i / cols) * 69
        for (let k = 0; k < 10; k++) {
          c.rect(cx + (k - 5) * pitch + (k < 5 ? -2 : 2), top, pitch, pitch, ink, k < n ? '#42576b' : '#f5f8fa')
        }
        c.center(String(n) + '  +', cx - 31, top + 44, 15)
        c.line(cx - 10, top + 47, cx + 15, top + 47)
        c.center('= 10', cx + 39, top + 44, 15)
      })
      return Math.ceil(block.filled.length / cols) * 69 - 18
    }
    case 'counters': {
      const cols = Math.min(block.pairs.length, Math.max(1, Math.min(2, Math.floor(w / 180))))
      const step = Math.min(18, (w / cols - 18) / 10)
      block.pairs.forEach(([a, b], i) => {
        const cx = (i % cols + .5) * w / cols
        const top = y + Math.floor(i / cols) * 77
        for (let k = 0; k < 10; k++) {
          const filled = block.mode === 'read' && k < a + b
          c.circle(cx + (k - 4.5) * step + (k < 5 ? -3 : 3), top + 12, step * .43,
            filled ? (k < a ? '#426892' : '#f8ae91') : '#ffffff', ink)
        }
        if (block.mode === 'read') c.line(cx - 57, top + 56, cx + 57, top + 56)
        else {
          c.center(a + ' + ' + b + ' =', cx - 18, top + 52, 16)
          c.line(cx + 18, top + 55, cx + 48, top + 55)
        }
      })
      return Math.ceil(block.pairs.length / cols) * 77 - 16
    }
  }
}

export function drawTask(task: Pick<Task, 'prompt' | 'blocks'>, width: number, measure: Measure) {
  const drawing = new Drawing(measure)
  const prompt = wrap(task.prompt, width, 14, measure)
  prompt.forEach((line, i) => drawing.label(line, 0, 13 + i * 18, 14, true))
  let height = 18 * prompt.length
  for (const block of task.blocks) {
    if (height) height += 9
    height += blockContent(drawing, height, width, block)
  }
  return { drawing, height }
}
