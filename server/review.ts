import { readFile } from 'node:fs/promises'
import { releaseSchema } from '../src/sync/contract'
import { inspect } from './validation'

const [stateFile, patchFile, ...selection] = process.argv.slice(2)
const state = JSON.parse(await readFile(stateFile, 'utf8'))
state.pool = releaseSchema.parse(state.pool)
const { report, decision } = await inspect(state, await readFile(patchFile), selection.length ? selection : undefined)
console.log(JSON.stringify({ report, decision }, null, 2))
