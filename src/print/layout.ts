import { sectionSpace, subjectOf, type Probe } from '../probe'
import type { Space } from '../tasks/schema'
import { Drawing } from './drawing'
import { drawSpace, spaceHeight } from './space'

// A4, in points measured from the top left. The preview and PDF use the same positions.
export const width = 595.28
export const height = 841.89
const margin = 46
const right = width - margin
const ink = '#21243a'
const accent = '#4940ae'
const rule = '#acb4c7'

type Label = { text: string; x: number; y: number; size: number; color: string; bold: boolean }
type Shape = { kind: 'shape'; x: number; y: number; d: string; scale: number; fill?: string; stroke?: string; weight: number }
type Picture = { kind: 'image'; x: number; y: number; data: string; alt: string; w: number; h: number }
export type Art = Shape | Picture
type Line = { x1: number; y1: number; x2: number; y2: number; color: string; thickness: number }
export interface Sheet {
  labels: Label[]
  lines: Line[]
  art?: Art[]
}
export type Measure = (text: string, size: number) => number

export function wrap(text: string, available: number, size: number, measure: Measure) {
  const lines: string[] = []
  let current = ''
  for (const word of text.split(/\s+/)) {
    if (current && measure(current + ' ' + word, size) > available) {
      lines.push(current)
      current = ''
    }
    if (current) current += ' '
    for (const character of word) {
      if (measure(current + character, size) > available) {
        lines.push(current)
        current = ''
      }
      current += character
    }
  }
  if (current) lines.push(current)
  return lines
}

function fillSpace(sheet: Drawing, top: number, bottom: number, style: Space['style']) {
  const space: Space = { type: 'space', style, rows: 1 }
  while (spaceHeight(space) <= bottom - top) space.rows++
  space.rows--
  if (space.rows) drawSpace(sheet, margin, top, right - margin, space)
}

export function layout(probe: Probe, measure: Measure): Sheet[] {
  const subject = subjectOf(probe)
  const fitted = Math.floor((right - margin) / measure(probe.title, 1))
  const titleSize = Math.max(20, Math.min(24, fitted))
  const title = wrap(probe.title, right - margin, titleSize, measure)
  const nameY = 83 + (title.length - 1) * 29 + 44
  const start = nameY + 53
  const bottom = height - 69
  const date = probe.date.split('-').reverse().join('.')
  const count = Math.max(1, Math.ceil(probe.sections.length / 3))

  return Array.from({ length: count }, (_, page) => {
    const sheet = new Drawing(measure)
    function label(text: string, x: number, y: number, size: number, bold = false, color = ink) {
      sheet.labels.push({ text, x, y, size, color, bold })
    }
    function ruleAt(x1: number, x2: number, y: number, color = rule, thickness = 0.8) {
      sheet.lines.push({ x1, x2, y1: y, y2: y, color, thickness })
    }
    label(subject.name + '   ·   1. Klasse', margin, 47, 12, true, accent)
    title.forEach((text, index) => label(text, margin, 83 + 29 * index, titleSize, true))
    label('Name', margin, nameY, 13)
    ruleAt(margin + 46, 340, nameY + 2, ink)
    label('Datum', 366, nameY, 13)
    if (date) label(date, 420, nameY, 13)
    else ruleAt(419, right, nameY + 2, ink)
    ruleAt(margin, right, nameY + 20, accent, 1.4)

    const sections = probe.sections.slice(page * 3, page * 3 + 3)
    if (sections.length === 0) fillSpace(sheet, start, bottom, subject.id === 'mathematik' ? 'grid' : 'lines')
    sections.forEach((section, index) => {
      const available = (bottom - start) / sections.length
      const y = start + available * index
      const lines = wrap(section.title ?? '', right - margin - 32, 15, measure)
      if (lines.length) label(String(page * 3 + index + 1) + '.', margin, y, 15, true, accent)
      lines.forEach((text, i) => label(text, margin + 32, y + 20 * i, 15, true))
      fillSpace(sheet, y + 20 * lines.length, y + available - 28, sectionSpace(section, subject.id).style)
    })
    ruleAt(margin, right, height - 57)
    label('Seite ' + (page + 1) + ' von ' + count, right - 70, height - 35, 10, false, '#62697d')
    return sheet
  })
}
