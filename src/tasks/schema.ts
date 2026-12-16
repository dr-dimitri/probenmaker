import { z } from 'zod'
import { subjects } from '../curriculum/grade1'
import { rulingIds } from '../rulings'
import { moneySchema, receiptsSchema, wallsSchema } from './math'

export const identifier = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/)
const blockId = { id: identifier.optional() }

const text = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\p{Cc}]+$/u)
const number = (max: number) => z.int().min(0).max(max)
const many = <T extends z.ZodType>(item: T, max: number) => z.array(item).min(1).max(max)
export const spaceSchema = z.strictObject({
  type: z.literal('space'),
  style: z.enum([...rulingIds, 'blank'] as const),
  rows: z.int().min(1).max(10),
})
const symbol = z.enum([
  'apple', 'fish', 'sun', 'flower', 'star', 'circle', 'square', 'triangle', 'ball', 'kite', 'ice',
  'moon', 'mouse', 'tree', 'house', 'cloud', 'rain', 'snow', 'bee', 'leaf', 'bird', 'eye', 'nose', 'ear', 'book',
  'springTree', 'summerTree', 'autumnTree', 'winterTree',
])
const tile = z.union([text(48), z.strictObject({ symbol })])
const column = z.array(tile).min(2).max(5)
  .refine(items => new Set(items.map(item => JSON.stringify(item))).size === items.length)
const letters = z.string().regex(/^[A-ZÄÖÜ]{2,12}$/)

// Only left to right and top to bottom. A search word needs exactly one location.
const wordGrid = z.strictObject({
  ...blockId, type: z.literal('wordGrid'),
  words: many(letters, 6),
  rows: z.array(letters).min(2).max(10),
}).refine(({ rows, words }) => {
  if (!rows.length || new Set(words).size !== words.length || !rows.every(row => row.length === rows[0].length)) return false
  const columns = [...rows[0]].map((_, i) => rows.map(row => row[i]).join(''))
  return words.every(word => {
    let found = 0
    for (const line of [...rows, ...columns]) {
      for (let i = 0; i < line.length; i++) if (line.startsWith(word, i)) found++
    }
    return found === 1
  })
})
const cell = z.union([number(100), text(3), z.null()])
const image = z.strictObject({
  ...blockId, type: z.literal('image'), alt: text(120),
  data: z.string().max(3_000_000).refine(value =>
    (value.startsWith('data:image/png;base64,iVBORw0KGgo') ||
     value.startsWith('data:image/jpeg;base64,/9j/')) && !/[^a-z0-9+/=]/i.test(value.slice(value.indexOf(',') + 1))),
  heightMm: z.int().min(10).max(125),
})

export const blockSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...blockId, type: z.literal('text'), text: text(240) }),
  spaceSchema.safeExtend(blockId),
  image,
  wordGrid,
  z.strictObject({
    ...blockId, type: z.literal('match'), left: column, right: column,
  }).refine(b => b.left.length === b.right.length),
  z.strictObject({
    ...blockId, type: z.literal('choices'),
    rows: many(z.strictObject({
      cue: tile,
      options: z.array(text(22)).min(2).max(3).refine(options => new Set(options).size === options.length),
    }), 6),
  }),
  z.strictObject({
    ...blockId, type: z.literal('table'),
    headers: z.array(text(18)).min(2).max(5).optional(),
    rows: many(z.array(tile.nullable()).min(2).max(5), 6),
    writing: spaceSchema.optional(),
  }).refine(({ headers, rows, writing }) =>
    rows.every(row => row.length === (headers ?? rows[0]).length) &&
    (!writing || rows.some(row => row.includes(null)))),
  wallsSchema.safeExtend(blockId),
  moneySchema.safeExtend(blockId),
  z.strictObject({
    ...blockId, type: z.literal('prices'), symbols: z.tuple([symbol, symbol]).refine(([a, b]) => a !== b),
    receipts: receiptsSchema,
  }),
  z.strictObject({
    ...blockId, type: z.literal('cells'), style: z.enum(['boxes', 'equations']),
    rows: many(many(cell, 12), 10),
  }),
  z.strictObject({
    ...blockId, type: z.literal('house'), roof: number(20), left: many(number(20), 8),
  }).refine(h => h.left.every(n => n <= h.roof)),
  z.strictObject({ ...blockId, type: z.literal('tens'), filled: many(number(10), 6) }),
  z.strictObject({
    ...blockId, type: z.literal('counters'),
    pairs: many(z.tuple([number(10), number(10)]).refine(([a, b]) => a + b <= 10), 6),
    mode: z.enum(['color', 'read']),
  }),
  z.strictObject({
    ...blockId, type: z.literal('pictures'),
    items: many(z.strictObject({ symbol, count: z.int().min(1).max(10), second: number(10).optional() }), 4),
    answer: z.enum(['sum', 'difference', 'word', 'letter', 'count', 'none']),
    writing: spaceSchema.optional(),
  }).refine(p => (!p.writing || p.answer === 'word') && p.items.every(({ count, second }) => {
    if (p.answer === 'sum') return second !== undefined && count + second <= 10
    if (p.answer === 'difference') return second !== undefined && second <= count
    return second === undefined && (p.answer !== 'none' || count <= 8)
  })),
  z.strictObject({ ...blockId, type: z.literal('pattern'), items: many(symbol.nullable(), 10) }),
])

export const topicIndex = new Map(subjects.flatMap(subject => subject.areas.flatMap(area =>
  area.topics.map(topic => [topic.id, { area, topic, subject }] as const))))

export const maxPromptLength = 150

export const taskSchema = z.strictObject({
  id: identifier,
  topicId: z.string().refine(id => topicIndex.has(id)),
  title: text(80),
  prompt: text(maxPromptLength),
  points: number(99),
  half: z.boolean().optional(),
  blocks: many(blockSchema, 8).refine(blocks => {
    const ids = blocks.flatMap(block => block.id ? [block.id] : [])
    return new Set(ids).size === ids.length
  }),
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
export type Tile = z.infer<typeof tile>
export type Space = z.infer<typeof spaceSchema>

export function writingSpace(block: Block): Space | undefined {
  if (block.type === 'space') return block
  if ((block.type === 'pictures' && block.answer === 'word') ||
      (block.type === 'table' && block.rows.some(row => row.includes(null)))) {
    return block.writing ?? { type: 'space', rows: 1, style: 'primary' }
  }
}
