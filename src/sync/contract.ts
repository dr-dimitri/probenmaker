import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { z } from 'zod'
import { identifier, taskSchema, type Task } from '../tasks/schema'
import { localId } from '../localId'

// Protocol v1 uses JSON numbers and UTF-16 key order. No Unicode or line-ending normalization.
export function canonical(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (typeof value !== 'object') throw new TypeError('Kein JSON-Wert')
  const record = value as Record<string, unknown>
  return '{' + Object.keys(record).sort().map(key => JSON.stringify(key) + ':' + canonical(record[key])).join(',') + '}'
}

export function digest(data: Uint8Array) {
  return bytesToHex(sha256(data))
}

export function hash(value: unknown) {
  return digest(new TextEncoder().encode(canonical(value === undefined ? [1] : [1, value])))
}

export const sha = z.string().regex(/^[0-9a-f]{64}$/)
export const revision = z.int().nonnegative()
export const version = z.literal(1)
export const taskPath = z.string().regex(/^(?:prompt|title|topicId|points|half|order|blocks\/[a-z0-9][a-z0-9-]{0,63}\/(?:type|style|rows|alt|data|heightMm|words|text|left|right|headers|writing|items|unit|mode|symbols|receipts|roof|filled|pairs|answer))$/)
export const syncedTask = taskSchema.refine(task => task.blocks.every(block => block.id))

// Assign once when adopting old packages. Only a unique, identical block may reuse an ID.
export function identify(input: Task, known?: Task): Task {
  const task = taskSchema.parse(input)
  const blocks = task.blocks.map(block => {
    if (block.id) return block
    const matches = known?.blocks.filter(({ id: _id, ...content }) => hash(content) === hash(block))
    const unique = matches?.length === 1 && task.blocks.filter(other => hash(other) === hash(block)).length === 1
    return { ...block, id: unique ? matches[0].id : localId() }
  })
  return syncedTask.parse({ ...task, blocks })
}

export type Fields = Record<string, unknown>
export function fields(task?: Task): Fields {
  if (!task) return {}
  const { id: _id, blocks, ...rest } = syncedTask.parse(task)
  const values: Fields = { ...rest, order: blocks.map(b => b.id) }
  for (const { id, ...block } of blocks) {
    for (const [key, value] of Object.entries(block)) values['blocks/' + id + '/' + key] = value
  }
  return values
}

export function assemble(id: string, values: Fields): Task {
  const order = z.array(identifier).min(1).max(8).parse(values.order)
  const blocks = order.map(id => ({ id }))
  const task: Fields = { id, blocks }
  for (const [path, value] of Object.entries(values)) {
    taskPath.parse(path)
    if (path === 'order') continue
    const [, blockId, key] = path.split('/')
    if (!blockId) task[path] = value
    else {
      const block = blocks.find(b => b.id === blockId)
      if (!block) throw new RangeError('Unbekannter Block')
      Object.assign(block, { [key]: value })
    }
  }
  const parsed = syncedTask.parse(task)
  if (hash(fields(parsed)) !== hash(values)) throw new RangeError('Uneindeutige Feldwerte')
  return parsed
}

const change = { path: taskPath, baseHash: sha.nullable() }
export const operation = z.discriminatedUnion('op', [
  z.strictObject({ ...change, op: z.literal('set'), value: z.json() }),
  z.strictObject({ ...change, op: z.literal('remove') }),
])
export const patchSchema = z.strictObject({
  format: z.literal('probenmaker-vorschlag'), version, proposalId: z.uuidv4(), taskId: identifier,
  baseRevision: revision, create: z.boolean(), changes: z.array(operation).min(1).max(80),
}).refine(({ changes }) => new Set(changes.map(item => item.path)).size === changes.length)

export const receiptSchema = z.strictObject({
  version, proposalId: z.uuidv4(), taskId: identifier, path: taskPath,
  submittedHash: sha, resultHash: sha, revision: revision.positive(),
})
export const releaseSchema = z.strictObject({
  version, revision, previous: revision.nullable(), tasks: z.array(syncedTask).max(5000),
  deleted: z.array(identifier), receipts: z.array(receiptSchema),
}).refine(({ tasks, deleted }) => new Set([...deleted, ...tasks.map(t => t.id)]).size === deleted.length + tasks.length)

export type Patch = z.infer<typeof patchSchema>
export type Receipt = z.infer<typeof receiptSchema>
export type Release = z.infer<typeof releaseSchema>
