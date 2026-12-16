import { pointsFor, totalPoints, type Probe, type Section } from '../probe'
import { lisum, type Task } from '../tasks/schema'
import { drawTask } from './blocks'
import { Drawing, blue, gray, ink, mm } from './drawing'
import { height, width, wrap, type Measure } from './layout'
import { footerMotifs } from './symbols'

const margin = 15 * mm
const right = width - margin
const top = margin
const bottom = height - 19 * mm
const table = right - margin
const gutter = 17 * mm
const footer = 51
const padding = 10

export function contentWidth(half: boolean) {
  return table / (half ? 2 : 1) - gutter - 2 * padding
}

function heading(c: Drawing, probe: Probe) {
  const nameEnd = margin + table * .51
  const dateEnd = right - 83
  const date = probe.date.split('-').reverse().join('.')
  c.label('Name:', margin + 8, top + 23, 14, true)
  c.label('Datum: ' + date, nameEnd + 8, top + 23, 14, true)
  c.center('Klasse 1', (dateEnd + right) / 2, top + 23, 14)
  for (const x of [nameEnd, dateEnd]) c.line(x, top, x, top + 36)
  c.line(margin, top + 36, right, top + 36)

  const font = Math.max(12, Math.min(15, (table - 28) / c.measure(probe.title, 1)))
  const title = wrap(probe.title, table - 28, font, c.measure)
  title.forEach((text, i) => c.center(text, width / 2, top + 63 + i * 18, font, true, blue))
  const y = top + 63 + (title.length - 1) * 18
  const areas = new Set(probe.sections.map(s => s.area))
  const subtitle = probe.subtitle?.trim() || (areas.size === 1 ? probe.sections[0].area : '')
  const sub = subtitle ? wrap('(' + subtitle + ')', table - 24, 11, c.measure) : []
  sub.forEach((text, i) => c.center(text, width / 2, y + 17 + 14 * i, 11, true, blue))
  if (!sub.length && !probe.sections.length) c.line(width / 2 - 80, y + 18, width / 2 + 80, y + 18, gray, .55)
  return y + 34 + Math.max(0, sub.length - 1) * 14
}

function taskFor(section: Section, subjectId: string): Pick<Task, 'prompt' | 'blocks'> {
  return section.task ?? {
    prompt: section.title,
    blocks: [section.space ?? { type: 'space', style: subjectId === 'mathematik' ? 'grid' : 'lines', rows: 4 }],
  }
}

type Slot = ReturnType<typeof drawTask> & { number: number; section: Section }
type Row = { slots: Slot[]; height: number; pageBreak: boolean }

function rowsOf(probe: Probe, measure: Measure) {
  const rows: Row[] = []
  for (let i = 0; i < probe.sections.length;) {
    const current = probe.sections[i]
    const next = probe.sections[i + 1]
    const pair = !!(current.task?.half && next?.task?.half && !next.pageBreak)
    const slots = probe.sections.slice(i, i + (pair ? 2 : 1)).map((section, offset) => ({
      ...drawTask(taskFor(section, probe.subjectId), contentWidth(pair), measure),
      section, number: i + offset + 1,
    }))
    rows.push({
      slots,
      height: Math.max(65, ...slots.map(s => s.height + 2 * padding)),
      pageBreak: !!current.pageBreak && i > 0,
    })
    i += slots.length
  }
  return rows
}

function scoring(c: Drawing, x: number, y: number, h: number, n: number, points?: number, offset = padding) {
  c.line(x + gutter, y, x + gutter, y + h)
  c.center(n + '.', x + gutter / 2, y + offset + 13, 14)
  c.line(x + 5, y + h - 10, x + 23, y + h - 10, gray)
  c.label('/' + (points ?? ''), x + 25, y + h - 11, 10, false, ink)
  if (points == null) c.line(x + 30, y + h - 10, x + gutter - 5, y + h - 10, gray)
}

function renderRow(c: Drawing, row: Row, y: number, h: number) {
  c.line(margin, y, right, y)
  row.slots.forEach((slot, i) => {
    const x = margin + i * table / row.slots.length
    if (i) c.line(x, y, x, y + h)
    const offset = Math.min(19, (h - row.height) / 2 + padding)
    scoring(c, x, y, h, slot.number, slot.section.task ? pointsFor(slot.section) : slot.section.points, offset)
    c.place(slot.drawing, x + gutter + padding, y + offset)
  })
}

// Reference proportions of the empty form. Populated rows flow according to their content.
function emptyTable(c: Drawing, start: number, end: number, front: boolean) {
  const parts = front ? [0.16, 0.24, 0.42, 0.18] : [0.32, 0.45, 0.23]
  let y = start
  let n = front ? 1 : 6
  parts.forEach((part, i) => {
    const h = (end - start) * part
    c.line(margin, y, right, y)
    scoring(c, margin, y, h, n++)
    if (front && i === 2) {
      c.line(width / 2, y, width / 2, y + h)
      scoring(c, width / 2, y, h, n++)
    }
    y += h
  })
}

function finish(c: Drawing, probe: Probe) {
  const y = bottom - footer
  c.line(margin, y, right, y)
  c.line(margin + gutter, y, margin + gutter, bottom)
  c.center('Punkte', margin + gutter / 2, y + 15, 9)
  c.line(margin + 4, y + 37, margin + 22, y + 37)
  const total = totalPoints(probe)
  const complete = probe.sections.length && probe.sections.every(s => s.task || s.points != null)
  c.label('/' + (complete ? total : ''), margin + 23, y + 36, total > 999 ? 7 : 10, true)
  if (!complete) c.line(margin + 29, y + 37, margin + gutter - 4, y + 37)
  const middle = (margin + gutter + right) / 2
  c.center('Viel Erfolg!', middle, y + 32, 16)
  footerMotifs(c, middle, y + 25)
}

function credits(c: Drawing, rows: Row[]) {
  const sources = rows.flatMap(r => r.slots).filter(s => s.section.task?.card)
  if (!sources.length) return
  const numbers = sources.map(s => s.number).join(', ')
  c.label('Aufg. ' + numbers + ' nach LISUM (2020), Erfolgreich rechnen lernen · für Probenmaker bearbeitet',
    margin, bottom + 14, 8, false, '#495469', lisum.url)
  c.label('CC BY-SA 4.0 · creativecommons.org/licenses/by-sa/4.0/', margin, bottom + 25, 8, false, '#495469', lisum.licenseUrl)
}

export function duplexLayout(probe: Probe, measure: Measure) {
  const front = new Drawing(measure)
  const firstY = heading(front, probe)
  const pages: Row[][] = [[]]
  let remaining = bottom - firstY
  for (const row of rowsOf(probe, measure)) {
    if (row.height > bottom - top - footer || (!pages[0].length && row.height > remaining)) {
      throw new RangeError('Aufgabe ' + row.slots[0].number + ' ist zu hoch für A4. Bitte verkürze sie oder teile sie auf.')
    }
    if (row.pageBreak || row.height > remaining) {
      pages.push([])
      remaining = bottom - top - footer
    }
    pages[pages.length - 1].push(row)
    remaining -= row.height
  }
  // Keep the two sides of a short exam usable, without separating paired tasks.
  if (pages.length === 1) {
    const rows = pages[0]
    let split = rows.length
    let frontHeight = rows.reduce((sum, row) => sum + row.height, 0)
    let backHeight = 0
    while (split > 1 && frontHeight > backHeight + rows[split - 1].height) {
      const last = rows[--split].height
      frontHeight -= last
      backHeight += last
    }
    pages.push(rows.splice(split))
  }

  return pages.map((rows, index) => {
    const first = index === 0
    const last = index === pages.length - 1
    const c = first ? front : new Drawing(measure)
    const start = first ? firstY : top
    const end = last ? bottom - footer : bottom
    c.rect(margin, top, table, bottom - top, ink, undefined, 1)
    if (!probe.sections.length) emptyTable(c, start, end, first)
    else {
      const room = end - start - rows.reduce((sum, r) => sum + r.height, 0)
      const extra = room / Math.max(1, rows.length)
      let y = start
      for (const row of rows) {
        renderRow(c, row, y, row.height + extra)
        y += row.height + extra
      }
      if (!rows.length) c.line(margin + gutter, start, margin + gutter, end)
    }
    if (last) finish(c, probe)
    credits(c, rows)
    c.label('Seite ' + (index + 1) + ' von ' + pages.length, right - 60, bottom + 16, 9, false, '#495469')
    return c
  })
}
