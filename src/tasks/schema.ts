import { z } from 'zod'
import { subjects } from '../curriculum/grade1'

export const lisum = {
  title: 'Erfolgreich rechnen lernen – Zusatzmaterial zum Diagnosebogen',
  url: 'https://bildungsserver.berlin-brandenburg.de/fileadmin/bbb/unterricht/faecher/naturwissenschaften/mathematik/Materialien_zur_Diagnose_und_Foerderung_im_Mathematikunterricht/Erfolgreich_rechnen_lernen-Zusatzmaterial/Karteikarten.pdf',
  author: 'LISUM, 2020',
  license: 'CC BY-SA 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
}

export const cards = {
  '1a': 1, '1b': 1, '1c/d': 3, '1e': 5, '1h': 7, '2b': 9,
  '3a': 19, '3b': 19, '3c': 21, '3d': 21, '3e': 23, '3f': 23,
  '4a': 33, '4b': 33, '4c': 35, '4d': 35, '4e': 37, '4f': 37,
  '8c': 57, '8d': 57,
}

const text = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\p{Cc}]+$/u)
const number = (max: number) => z.int().min(0).max(max)
const many = <T extends z.ZodType>(item: T, max: number) => z.array(item).min(1).max(max)
export const spaceSchema = z.strictObject({
  type: z.literal('space'),
  style: z.enum(['grid', 'lines', 'primary', 'blank']),
  rows: z.int().min(1).max(10),
})
const symbol = z.enum(['apple', 'fish', 'sun', 'flower', 'star', 'circle', 'square', 'triangle'])
const cell = z.union([number(100), text(3), z.null()])
const image = z.strictObject({
  type: z.literal('image'), alt: text(120),
  data: z.string().max(3_000_000).refine(value =>
    (value.startsWith('data:image/png;base64,iVBORw0KGgo') ||
     value.startsWith('data:image/jpeg;base64,/9j/')) && !/[^a-z0-9+/=]/i.test(value.slice(value.indexOf(',') + 1))),
  heightMm: z.int().min(10).max(125),
})

export const blockSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('text'), text: text(240) }),
  spaceSchema,
  image,
  z.strictObject({
    type: z.literal('cells'), style: z.enum(['boxes', 'equations']),
    rows: many(many(cell, 12), 10),
  }),
  z.strictObject({
    type: z.literal('house'), roof: number(20), left: many(number(20), 8),
  }).refine(h => h.left.every(n => n <= h.roof)),
  z.strictObject({ type: z.literal('tens'), filled: many(number(10), 6) }),
  z.strictObject({
    type: z.literal('counters'),
    pairs: many(z.tuple([number(10), number(10)]).refine(([a, b]) => a + b <= 10), 6),
    mode: z.enum(['color', 'read']),
  }),
  z.strictObject({
    type: z.literal('pictures'),
    items: many(z.strictObject({ symbol, count: z.int().min(1).max(10), second: number(10).optional() }), 4),
    answer: z.enum(['sum', 'word', 'letter', 'count', 'none']),
  }).refine(p => p.items.every(item => (item.count + (item.second ?? 0) <= 10) &&
    (p.answer === 'sum' ? item.second !== undefined : item.second === undefined) &&
    (p.answer !== 'none' || item.count <= 8))),
  z.strictObject({ type: z.literal('pattern'), items: many(symbol.nullable(), 10) }),
])

export const topicIndex = new Map(subjects.flatMap(subject => subject.areas.flatMap(area =>
  area.topics.map(topic => [topic.id, { area, topic, subject }] as const))))

export const taskSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
  topicId: z.string().refine(id => topicIndex.has(id)),
  title: text(80),
  prompt: text(150),
  points: number(99),
  half: z.boolean().optional(),
  card: z.enum(Object.keys(cards) as (keyof typeof cards)[]).optional(),
  blocks: many(blockSchema, 8),
})

export const bankSchema = z.strictObject({
  format: z.literal('probenmaker-aufgaben'),
  version: z.literal(1),
  grade: z.literal(1),
  tasks: many(taskSchema, 200),
}).refine(bank => new Set(bank.tasks.map(task => task.id)).size === bank.tasks.length)

export type Task = z.infer<typeof taskSchema>
export type Block = z.infer<typeof blockSchema>
export type SymbolName = z.infer<typeof symbol>
export type Space = z.infer<typeof spaceSchema>
