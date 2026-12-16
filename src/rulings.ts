// Keep the stored keys primary, lines and grid compatible with existing probes.
export const rulings = {
  line0:   { code: '0', guides: 4, mm: 6 },
  primary: { code: '1', guides: 4, mm: 5 },
  line2:   { code: '2', guides: 4, mm: 4 },
  line3:   { code: '3', guides: 2, mm: 3.5 },
  lines:   { code: '4', guides: 1, mm: 10 },
  gridR:   { code: 'R', guides: 0, mm: 10 },
  grid:    { code: '7', guides: 0, mm: 7 },
  grid5:   { code: '5', guides: 0, mm: 5 },
} as const

export type Ruling = keyof typeof rulings
export const rulingIds = Object.keys(rulings) as Ruling[]

export function rulingSize(id: Ruling) {
  return String(rulings[id].mm).replace('.', ',') + ' mm'
}

export function rulingLabel(id: Ruling) {
  return 'Lineatur ' + rulings[id].code + ' · ' + rulingSize(id)
}

export function defaultStyle(subjectId: string): Ruling {
  if (subjectId === 'mathematik') return 'grid'
  if (subjectId === 'deutsch' || subjectId === 'daz') return 'primary'
  return 'lines'
}
