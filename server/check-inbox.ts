import { lstat, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { advance, baseline } from './publication'
import { inspect } from './validation'
import { patchLimit } from '../src/sync/patch'

const [approved, path] = process.argv.slice(2)
try {
  const stat = await lstat(path)
  if (!stat.isFile() || stat.size > patchLimit) throw new Error()
  let state = baseline()
  for (const name of (await readdir(approved)).sort()) {
    state = (await advance(state, JSON.parse(await readFile(join(approved, name), 'utf8')))).state
  }
  const result = await inspect(state, await readFile(path))
  if (result.report.some(row => row.status === 'conflict')) throw new Error()
} catch {
  // Do not reflect submitted text, filenames or workflow commands into CI logs.
  console.error('Vorschlag ungültig oder redaktionelle Klärung erforderlich.')
  process.exitCode = 1
}
