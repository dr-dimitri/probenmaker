import { describe, expect, it } from 'vitest'
import { searchAreas, subjects } from './grade1'

describe('Lehrplan für die erste Klasse', () => {
  it('umfasst die zwölf Fachprofile und das jahrgangsübergreifende DaZ-Angebot', () => {
    expect(subjects.filter(s => s.grades === '1/2')).toHaveLength(12)
    expect(subjects.filter(s => s.grades === '1–4').map(s => s.id)).toEqual(['daz'])
    expect(subjects.map(s => s.areas.flatMap(a => a.topics).length))
      .toEqual([17, 13, 15, 5, 4, 4, 9, 14, 10, 10, 10, 7, 19])
  })

  it('ordnet jedes Thema eindeutig seinem Fachlehrplan und Lernbereich zu', () => {
    const ids = new Set<string>()
    for (const subject of subjects) {
      expect(subject.source).toBe('https://www.lehrplanplus.bayern.de/fachlehrplan/grundschule/1/' + subject.id)
      for (const area of subject.areas) {
        expect(area.topics.length).toBeGreaterThan(0)
        for (const topic of area.topics) {
          expect(topic.id.split('/')[0]).toBe(subject.id)
          expect(topic.id.split('/')[1].split('.')[0]).toBe(area.number)
          expect(ids.has(topic.id)).toBe(false)
          ids.add(topic.id)
        }
      }
    }
  })

  it('findet Begriffe, Nummern, Schreibvarianten und ganze Bereiche', () => {
    const [german, math, hsu] = subjects
    expect(searchAreas(german, '  ')).toBe(german.areas)
    expect(searchAreas(german, 'SCHREIBEN 3.2')[0].topics).toHaveLength(1)
    expect(searchAreas(math, 'groessen')[0].topics).toHaveLength(3)
    expect(searchAreas(math, 'plus')[0].topics[0].id).toBe('mathematik/1.2')
    expect(searchAreas(hsu, 'schulweg')[0].topics[0].id).toBe('hsu/5.3')
    expect(searchAreas(german, 'Schulweg')).toEqual([])
  })
})
