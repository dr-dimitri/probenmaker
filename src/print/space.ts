import { rulings } from '../rulings'
import type { Space } from '../tasks/schema'
import { Drawing, gray, mm } from './drawing'

const guide = '#8b9eb6'
const baseline = '#496387'

export function spaceHeight({ rows, style }: Space) {
  if (style === 'blank') return rows * 27
  const ruling = rulings[style]
  switch (ruling.guides) {
    case 0:
    case 1: return rows * ruling.mm * mm
    case 2: return ((rows - 1) * 12 + 3 * ruling.mm) * mm
    case 4: return (rows * 3 * ruling.mm + (rows - 1) * 4) * mm
  }
}

function house(c: Drawing, x: number, y: number, step: number) {
  const width = 10 * mm
  c.path(x, y, 'M0 ' + step + ' L' + width / 2 + ' 0 L' + width + ' ' + step + ' Z',
    1, '#f2ccc0', baseline, .6)
  c.rect(x, y + step, width, step, baseline, '#ffffff', .6)
  c.rect(x, y + 2 * step, width, step, baseline, '#dbe6f2', .6)
}

// The editor, thumbnails, A4 preview and PDF all draw the same physical geometry.
export function drawSpace(c: Drawing, x: number, y: number, width: number, space: Space) {
  const h = spaceHeight(space)
  const { rows, style } = space
  if (style === 'blank') {
    c.rect(x, y, width, h, gray, undefined, .6)
    return h
  }
  const ruling = rulings[style]
  const step = ruling.mm * mm
  if (!ruling.guides) {
    // Use whole squares, even when the available width isn't an exact multiple.
    const cols = Math.floor(width / step + 1e-8)
    const left = x + (width - cols * step) / 2
    for (let i = 0; i <= rows; i++) c.line(left, y + i * step, left + cols * step, y + i * step, gray, .55)
    for (let i = 0; i <= cols; i++) c.line(left + i * step, y, left + i * step, y + h, gray, .55)
    return h
  }

  for (let i = 0; i < rows; i++) {
    if (ruling.guides === 1) {
      const bottom = y + (i + 1) * step
      c.line(x, bottom, x + width, bottom, gray, .7)
    } else if (ruling.guides === 2) {
      const top = y + i * 12 * mm + step
      c.line(x, top, x + width, top, guide, .55)
      c.line(x, top + step, x + width, top + step, baseline, .85)
    } else {
      const gap = 4 * mm
      const top = y + i * (3 * step + gap)
      if (i) c.rect(x, top - gap, width, gap, undefined, '#e8eef5')
      if (style === 'line0') house(c, x, top, step)
      const left = style === 'line0' ? x + 12 * mm : x
      for (let j = 0; j < 4; j++) {
        const pos = top + j * step
        c.line(left, pos, x + width, pos, j === 2 ? baseline : guide, j === 2 ? .95 : .55)
      }
    }
  }
  return h
}
