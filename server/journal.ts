import { lstat, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { maxFile } from '../src/sync/manifest'
import { advance, baseline } from './publication'

// Preview, CI and publication must use the same ordering and reject gaps.
export async function* readJournal(directory: string) {
  if (!(await lstat(directory)).isDirectory()) throw new Error('Ungültiger Freigabeordner')
  let index = 0
  for (const name of (await readdir(directory)).sort()) {
    if (name === '.gitkeep') continue
    const path = join(directory, name)
    const stat = await lstat(path)
    if (!stat.isFile() || stat.size > maxFile ||
      name !== String(++index).padStart(8, '0') + '.json') throw new Error('Ungültige Freigabedatei')
    yield JSON.parse(await readFile(path, 'utf8')) as unknown
  }
}

export async function editorialState(directory: string) {
  let state = baseline()
  for await (const input of readJournal(directory)) state = (await advance(state, input)).state
  return state
}
