import { lstat, readFile } from 'node:fs/promises'
import { patchLimit } from '../src/sync/patch'
import { editorialState } from './journal'
import { inspect } from './validation'

const [directory, patchFile, ...selection] = process.argv.slice(2)
const stat = await lstat(patchFile)
if (!stat.isFile() || stat.size > patchLimit) throw new RangeError('Ungültige Vorschlagsdatei')
const state = await editorialState(directory)
const { report, decision, approved } = await inspect(state, await readFile(patchFile), selection.length ? selection : undefined)
console.log(JSON.stringify({ revision: state.pool.revision, report, selection: approved.map(item => item.path), decision }, null, 2))
