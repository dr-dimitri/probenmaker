import sharp from 'sharp'
import type { Task } from '../src/tasks/schema'
import { checkSize } from '../src/tasks/transfer'
import { patchLimit, review, type ReviewState } from '../src/sync/patch'

export async function validateTask(task: Task) {
  checkSize(task)
  for (const block of task.blocks) {
    if (block.type !== 'image') continue
    const [mime, encoded] = block.data.split(',')
    const data = Buffer.from(encoded, 'base64')
    if (data.toString('base64') !== encoded) throw new RangeError('Ungültige Bilddaten')
    const image = sharp(data, { limitInputPixels: 8_000_000, failOn: 'warning' })
    const { format, pages } = await image.metadata()
    if (mime !== 'data:image/' + format + ';base64' || (pages && pages > 1)) throw new RangeError('Ungültiges Bild')
    await image.raw().toBuffer()
  }
}

export async function inspect(state: ReviewState, bytes: Uint8Array, selected?: string[]) {
  if (bytes.length > patchLimit) throw new RangeError('Datei zu groß')
  const inspected = review(state, JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)), selected)
  await validateTask(inspected.submitted)
  if (inspected.task) await validateTask(inspected.task)
  return inspected
}
