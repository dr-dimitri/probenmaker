import sharp from 'sharp'
import { taskSchema, type Task } from '../src/tasks/schema'
import { checkSize } from '../src/tasks/transfer'
import { patchLimit, review, type ReviewState } from '../src/sync/patch'

async function openImage(value: string) {
  const [mime, encoded] = value.split(',')
  const data = Buffer.from(encoded, 'base64')
  if (data.toString('base64') !== encoded) throw new RangeError('Ungültige Bilddaten')
  const image = sharp(data, { limitInputPixels: 8_000_000, failOn: 'warning' })
  const { format, pages } = await image.metadata()
  if ((format !== 'jpeg' && format !== 'png') || mime !== 'data:image/' + format + ';base64' ||
    (pages && pages > 1)) throw new RangeError('Ungültiges Bild')
  return { image, format, mime }
}

export async function validateTask(task: Task) {
  checkSize(task)
  for (const block of task.blocks) {
    if (block.type !== 'image') continue
    const { image } = await openImage(block.data)
    await image.raw().toBuffer()
  }
}

// Keep the submission and its hashes intact. Re-encode only new pixel data,
// never a previously published JPEG when a later edit just changes the text.
export async function cleanImages(task: Task, previous?: Task) {
  const result = taskSchema.parse(task)
  for (const block of result.blocks) {
    if (block.type !== 'image' || previous?.blocks.some(old =>
      old.type === 'image' && old.id === block.id && old.data === block.data)) continue
    const { image, format, mime } = await openImage(block.data)
    image.autoOrient()
    const bytes = await (format === 'png' ? image.png() : image.jpeg({ quality: 92 })).toBuffer()
    block.data = mime + ',' + bytes.toString('base64')
  }
  return taskSchema.parse(result)
}

export async function inspect(state: ReviewState, bytes: Uint8Array, selected?: string[]) {
  if (bytes.length > patchLimit) throw new RangeError('Datei zu groß')
  const inspected = review(state, JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)), selected)
  await validateTask(inspected.submitted)
  if (inspected.task) await validateTask(inspected.task)
  return inspected
}
