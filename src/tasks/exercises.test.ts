import { expect, it } from 'vitest'
import { searchAreas, subjects } from '../curriculum/grade1'
import { drawTask } from '../print/blocks'
import { contentWidth } from '../print/duplex'
import { pool, searchTasks, taskMatches } from './catalog'
import { blockSchema, topicIndex, writingSpace } from './schema'

it('ordnet Aufgaben nach der geprüften Fähigkeit auch bei gleichen Begriffen den richtigen Fächern zu', () => {
  const cases = [
    ['deutsch', 'Artikel', 'deutsch/4.3', 'de-artikel-wetter'],
    ['deutsch', 'Satzzeichen', 'deutsch/4.3', 'de-satzzeichen'],
    ['deutsch', 'Lesefertigkeit', 'deutsch/2.2', 'de-silben-lesen'],
    ['deutsch', 'Überarbeiten', 'deutsch/3.3', 'de-text-pruefen'],
    ['deutsch', 'Diktat', 'deutsch/4.4', 'de-merkworte'],
    ['hsu', 'Wochentage', 'hsu/4.1', 'hsu-nachbartage'],
    ['hsu', 'Wetter', 'hsu/3.3', 'hsu-wetterwoche'],
    ['hsu', 'Zahnpflege', 'hsu/2.1', 'hsu-zaehne'],
    ['hsu', 'Pflanzen', 'hsu/3.1', 'hsu-bohne'],
    ['hsu', 'Wohlbefinden', 'hsu/2.2', 'hsu-gefuehle'],
    ['hsu', 'orientieren', 'hsu/5.1', 'hsu-plan'],
    ['hsu', 'Gemeinschaft', 'hsu/1.1', 'hsu-gemeinschaft'],
  ]
  for (const [id, term, topic, task] of cases) {
    const subject = subjects.find(s => s.id === id)!
    const topics = searchAreas(subject, term).flatMap(a => a.topics.map(t => t.id))
    expect(topics, term).toContain(topic)
    expect(searchTasks(pool, id, '', [topic]).map(t => t.id), term).toContain(task)
  }
  expect(searchTasks(pool, 'hsu', 'Artikel')).toEqual([])
  expect(searchTasks(pool, 'deutsch', 'Wetter', ['deutsch/4.4'])).toEqual([])
  for (const t of pool.filter(t => t.id.startsWith('de-') || t.id.startsWith('hsu-'))) {
    expect(topicIndex.get(t.topicId)?.subject.id).toBe(t.id.startsWith('de-') ? 'deutsch' : 'hsu')
  }
})

it('zeigt Fundstellen in Wortlisten, Bildzuordnungen, Auswahlzeilen und Plänen', () => {
  const matches = (id: string, word: string) => taskMatches(pool.find(t => t.id === id)!, word)
  expect(matches('de-suchgitter', 'Lupe')).toEqual(['LUPE'])
  expect(matches('de-suchgitter', 'AMONDLNB')).toBeNull()
  expect(matches('de-wort-bild', 'Maus')).toEqual(['Maus'])
  expect(matches('de-artikel-koerper', 'ZaHN')).toEqual(['Zahn · der · die · das'])
  expect(matches('hsu-wochenplan', 'Donnerstag')).toEqual(['Donnerstag'])
  expect(matches('hsu-nachbartage', 'Donnerstag')).toEqual(['□ · Donnerstag · □'])
  expect(matches('hsu-nachbartage', 'Freitag')).toBeNull()
})

it('verlangt vollständige Zuordnungen, unterscheidbare Optionen und rechteckige Tabellen', () => {
  const invalid = [
    { type: 'match', left: ['A', 'B'], right: ['b', 'a', 'c'] },
    { type: 'match', left: ['A', 'A'], right: ['b', 'a'] },
    { type: 'choices', rows: [{ cue: 'Wind', options: ['der', 'der'] }] },
    { type: 'choices', rows: [{ cue: { symbol: 'unknown' }, options: ['a', 'b'] }] },
    { type: 'table', headers: ['Mo', 'Di'], rows: [['Musik', 'Sport', null]] },
    { type: 'table', rows: [['Mo', 'Di'], ['Musik', 'Sport', null]] },
    { type: 'table', rows: [['Mo', 'Di']], writing: { type: 'space', rows: 1, style: 'primary' } },
  ]
  for (const block of invalid) expect(blockSchema.safeParse(block).success).toBe(false)
})

it('erkennt im Suchgitter auch senkrechte, fehlende und doppelte Wörter', () => {
  const valid = (rows: string[], words = ['TAG']) => blockSchema.safeParse({ type: 'wordGrid', rows, words }).success
  expect(valid(['TO', 'AM', 'GA'])).toBe(true)
  expect(valid(['TAG', 'TAG'])).toBe(false)
  expect(valid(['TAG', 'ABL', 'GEL'])).toBe(false)
  expect(valid(['TTT', 'GGG'])).toBe(false)
  expect(valid(['TAG', 'MA'])).toBe(false)
  expect(valid(['TAG', 'MON'], ['TAG', 'TAG'])).toBe(false)
  expect(valid([])).toBe(false)
})

it('setzt die Lineatur nur in die Lücken und hält die Wochentage zusammen', () => {
  const task = pool.find(t => t.id === 'hsu-nachbartage')!
  expect(writingSpace(task.blocks[0])).toEqual({ type: 'space', rows: 1, style: 'primary' })
  const measure = (s: string, size: number) => s.length * size * .58
  const draw = (id: string) => drawTask(pool.find(t => t.id === id)!, contentWidth(false), measure).drawing
  expect(draw(task.id).lines.filter(line => line.color === '#496387')).toHaveLength(6)
  expect(draw('hsu-wetterwoche').labels.map(label => label.text)).toContain('Donnerstag')
})
