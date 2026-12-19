import { z } from 'zod'
import { subjectOf } from '../probe'
import { matchDetails } from '../search'
import { topicIndex } from '../tasks/schema'
import type { SavedProbe } from './contracts'

export const notesSchema = z.record(z.string(), z.object({
  favorite: z.boolean().optional(), hidden: z.boolean().optional(), tags: z.array(z.string()).optional(),
}))
export type Notes = z.infer<typeof notesSchema>

export const emptyFilter = { query: '', subject: '', topic: '', year: '', date: '', grade: '' }
export const views = { all: 'Alle', favorite: 'Favoriten', recent: 'Zuletzt geöffnet', hidden: 'Ausgeblendet' }
export type View = keyof typeof views
export type Sort = 'changed' | 'title' | 'date'

export function schoolYear(date: string) {
  if (!date) return 'Ohne Datum'
  const [year, month] = date.split('-').map(Number)
  const start = month >= 8 ? year : year - 1
  return start + '/' + (start + 1)
}

export function visibleRecords(records: SavedProbe[], notes: Notes, recent: string[],
  filter: typeof emptyFilter, view: View, sort: Sort) {
  const ranks = new Map(recent.map((path, index) => [path, index]))
  const matches = records.filter(({ id, probe, searchText }) => {
    const details = notes[id]
    if (Boolean(details?.hidden) !== (view === 'hidden')) return false
    if (view === 'favorite' && !details?.favorite) return false
    if (view === 'recent' && !ranks.has(String(id))) return false
    if (filter.subject && probe.subjectId !== filter.subject) return false
    if (filter.year && schoolYear(probe.date) !== filter.year) return false
    if (filter.date && probe.date !== filter.date) return false
    // readBackup accepts only grade 1 for every supported file version.
    if (filter.grade && filter.grade !== '1') return false
    if (filter.topic && !probe.sections.some(s => s.topicId === filter.topic)) return false
    if (!filter.query.trim()) return true
    const topics = probe.sections.map(s => s.topicId && topicIndex.get(s.topicId)?.topic.title)
    const fields = [String(id), probe.title, subjectOf(probe).name, ...(details?.tags ?? []),
      ...topics, searchText].filter((value): value is string => !!value)
    return matchDetails(filter.query, fields, []) !== null
  })
  return matches.sort((a, b) => {
    if (view === 'recent') return ranks.get(String(a.id))! - ranks.get(String(b.id))!
    if (sort === 'title') return a.probe.title.localeCompare(b.probe.title, 'de', { numeric: true })
    if (sort === 'date') return b.probe.date.localeCompare(a.probe.date)
    return b.updatedAt - a.updatedAt
  })
}
