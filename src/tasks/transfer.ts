import { drawTask } from '../print/blocks'
import { contentWidth } from '../print/duplex'
import { bankSchema, type Task } from './schema'

export function pack(tasks: Task[]) {
  return new Blob([JSON.stringify({ format: 'probenmaker-aufgaben', version: 1, grade: 1, tasks }, null, 2)],
    { type: 'application/json' })
}

export async function readPack(file: Blob) {
  if (file.size > 32 * 1024 * 1024) throw new RangeError('Eine Aufgabendatei darf bis zu 32 MB groß sein.')
  const result = bankSchema.safeParse(JSON.parse(await file.text()))
  if (!result.success) {
    const path = result.error.issues[0].path.join('.')
    throw new RangeError('Ungültige Aufgabendatei. Bitte prüfe ' + (path || 'Format und Aufgabenkennungen') + '.')
  }
  for (const task of result.data.tasks) await checkTask(task)
  return result.data.tasks
}

// Check both possible widths before any imported drawing reaches the editor.
export function checkSize(task: Pick<Task, 'prompt' | 'blocks' | 'title' | 'half'>) {
  for (const half of task.half ? [false, true] : [false]) {
    const { height } = drawTask(task, contentWidth(half), (text, size) => text.length * size * .58)
    if (height > 590) throw new RangeError('„' + task.title + '“ ist zu hoch für A4. Bitte kürze die Aufgabe.')
  }
}

export async function checkTask(task: Task) {
  checkSize(task)
  for (const block of task.blocks) {
    if (block.type !== 'image') continue
    const picture = new Image()
    picture.src = block.data
    try {
      await picture.decode()
    } catch {
      throw new RangeError('Das Bild in „' + task.title + '“ lässt sich nicht lesen.')
    }
    if (picture.naturalWidth * picture.naturalHeight > 8_000_000) {
      throw new RangeError('Bilder in Aufgabendateien dürfen höchstens 8 Megapixel haben.')
    }
  }
}

// Re-encode user-selected crops locally. Camera orientation is applied and metadata discarded.
export async function embedImage(file: File) {
  if (file.size > 16 * 1024 * 1024 || !['image/png', 'image/jpeg'].includes(file.type)) {
    throw new RangeError('Bitte wähle ein PNG- oder JPEG-Bild mit höchstens 16 MB.')
  }
  const url = URL.createObjectURL(file)
  try {
    const source = new Image()
    source.src = url
    await source.decode()
    const canvas = document.createElement('canvas')
    const factor = Math.min(1, 1800 / source.naturalWidth, 1500 / source.naturalHeight)
    canvas.width = Math.max(1, Math.round(source.naturalWidth * factor))
    canvas.height = Math.max(1, Math.round(source.naturalHeight * factor))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
    const data = canvas.toDataURL(file.type, .9)
    return data.length <= 3_000_000 ? data : canvas.toDataURL('image/jpeg', .75)
  } catch {
    throw new RangeError('Bitte wähle ein lesbares PNG- oder JPEG-Bild.')
  } finally {
    URL.revokeObjectURL(url)
  }
}
