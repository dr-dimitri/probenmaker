import { backup, readBackup } from './files'
import type { Probe } from './probe'
import type { SavedProbe } from './storage/contracts'

const maxCollectionBytes = 128 * 1024 * 1024
type Entry = { name: string; probe?: Probe }

export function collection(records: SavedProbe[]) {
  const header = '{"format":"probenmaker-sammlung","version":1,"probes":['
  const parts: BlobPart[] = [header]
  // The wrapper, separators and closing brackets are ASCII.
  let bytes = header.length + Math.max(0, records.length - 1) + 2
  for (const { probe } of records) {
    const { file } = backup(probe)
    if (file.size > 32 * 1024 * 1024) throw new RangeError('Eine einzelne Probe ist größer als 32 MB.')
    bytes += file.size
    if (bytes > maxCollectionBytes) throw new RangeError('Die Sammlung ist größer als 128 MB.')
    if (parts.length > 1) parts.push(',')
    parts.push(file)
  }
  parts.push(']}')
  const file = new Blob(parts, { type: 'application/json' })
  return { file, filename: 'Alle Proben.probenmaker.json' }
}

export async function readCollection(file: Blob): Promise<Entry[]> {
  if (file.size > maxCollectionBytes) throw new RangeError('Die Sammlung ist größer als 128 MB.')
  const data = JSON.parse(await file.text())
  if (data?.format === 'probenmaker') {
    const probe = await readBackup(file)
    return [{ name: probe.title, probe }]
  }
  if (data?.format !== 'probenmaker-sammlung' || data.version !== 1 || !Array.isArray(data.probes)) {
    throw new Error('Ungültige Probensammlung')
  }

  // Check each snapshot independently, decoding images from only one probe at a time.
  const result: Entry[] = []
  for (const [index, item] of data.probes.entries()) {
    try {
      const probe = await readBackup(new Blob([JSON.stringify(item, null, 2)]))
      result.push({ name: probe.title, probe })
    } catch {
      const title = item?.probe?.title
      const name = typeof title === 'string' && title.trim() ? title.slice(0, 100) : 'Eintrag ' + (index + 1)
      result.push({ name })
    }
  }
  return result
}
