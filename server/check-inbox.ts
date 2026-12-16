import { lstat, readFile } from 'node:fs/promises'
import { advance } from './publication'
import { editorialState } from './journal'
import { inspect } from './validation'
import { patchLimit } from '../src/sync/patch'
import { maxFile } from '../src/sync/manifest'

const [approved, path, destination] = process.argv.slice(2)
try {
  const stat = await lstat(path)
  const release = destination.startsWith('approved/')
  if (!stat.isFile() || stat.size > (release ? maxFile : patchLimit)) throw new Error()
  const state = await editorialState(approved)
  if (release) {
    if (destination !== 'approved/' + String(state.pool.revision + 1).padStart(8, '0') + '.json') throw new Error()
    await advance(state, JSON.parse(await readFile(path, 'utf8')))
  } else {
    const result = await inspect(state, await readFile(path))
    if (destination !== 'inbox/' + result.patch.proposalId + '.json' ||
      result.report.some(row => row.status === 'conflict')) throw new Error()
  }
} catch {
  // Do not reflect submitted text, filenames or workflow commands into CI logs.
  console.error('Vorschlag ungültig oder redaktionelle Klärung erforderlich.')
  process.exitCode = 1
}
