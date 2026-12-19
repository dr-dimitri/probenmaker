import { expect, it } from 'vitest'
import { newExam } from '../probe'
import { fillExample } from '../tasks/catalog'
import { emptyFilter, schoolYear, visibleRecords } from './library'

const probe = fillExample(newExam())
const first = { id: '/A/Probe.probenmaker', probe: { ...probe, date: '2026-07-31' }, updatedAt: 1 }
const second = { id: '/B/Probe.probenmaker', probe: { ...probe, date: '2026-08-01' }, updatedAt: 2 }
const old = { id: '/Alt.probenmaker', probe: newExam(), updatedAt: 3 }
const records = [first, second, old]
const recent = [second.id, old.id, first.id]
const notes = { [second.id]: { tags: ['Übung'], favorite: true }, [old.id]: { hidden: true } }

it('unterscheidet gleichnamige Dateien über den Pfad und lässt ausgeblendete Dateien wiederfinden', () => {
  expect(visibleRecords(records, notes, recent, emptyFilter, 'favorite', 'changed')).toEqual([second])
  expect(visibleRecords(records, notes, recent, emptyFilter, 'recent', 'changed')).toEqual([second, first])
  expect(visibleRecords(records, notes, recent, emptyFilter, 'hidden', 'changed')).toEqual([old])
  expect(visibleRecords(records, notes, recent, { ...emptyFilter, query: 'uebung /B/Probe' }, 'all', 'date'))
    .toEqual([second])
  expect(records).toEqual([first, second, old])
})

it('kombiniert Fach, Thema und Datum, auch ohne gespeichertes Schuljahr', () => {
  const filter = { ...emptyFilter, subject: 'mathematik', grade: '1', topic: probe.sections[0].topicId! }
  expect(visibleRecords(records, {}, recent, filter, 'all', 'date')).toEqual([second, first])
  expect(visibleRecords(records, {}, recent, { ...filter, date: first.probe.date }, 'all', 'date')).toEqual([first])
  expect(visibleRecords(records, {}, recent, { ...filter, subject: 'deutsch' }, 'all', 'date')).toEqual([])
  expect(schoolYear(first.probe.date)).toBe('2025/2026')
  expect(schoolYear(second.probe.date)).toBe('2026/2027')
  expect(visibleRecords(records, {}, recent, { ...emptyFilter, year: 'Ohne Datum' }, 'all', 'title')).toEqual([old])
})
