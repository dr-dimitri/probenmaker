import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { filename, maxFile, verifyFile, verifyManifest, type Keys } from '../src/sync/manifest'
import publicKeys from '../src/sync/public-keys.json' with { type: 'json' }
import { verifyDecision } from './approval'
import { readJournal } from './journal'
import { publish } from './publication'

async function regular(path: string, limit = 65536) {
  const stat = await lstat(path)
  if (!stat.isFile() || stat.size > limit) throw new Error('Ungültige Datei')
  return readFile(path)
}

export async function prepareNext(editorial: string, output: string, stage: string, keys: Keys) {
  for (const dir of [editorial, output, join(editorial, 'decisions')]) {
    if (!(await lstat(dir)).isDirectory()) throw new Error('Ungültiger Ordner')
  }
  const header = await verifyManifest(JSON.parse((await regular(join(output, 'manifest.json'))).toString()), keys)
  const pool = verifyFile(await regular(join(output, filename(header.full)), maxFile), header.full, true)
  const revision = pool.revision + 1
  const journal = []
  for await (const entry of readJournal(join(editorial, 'approved'))) {
    journal.push(entry)
    // Later approvals need their own signed predecessor and publication run.
    if (journal.length === revision) break
  }
  if (journal.length !== revision) throw new Error('Nächste Revision fehlt')
  const name = String(revision).padStart(8, '0') + '.json'
  const proof = JSON.parse((await regular(join(editorial, 'decisions', name))).toString())
  verifyDecision(proof, journal.at(-1), revision, pool)
  await publish(output, journal, keys, { stage })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await prepareNext('private-data', 'public-data', 'candidate', publicKeys)
}
