import { lstat, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { curve, decode } from '../src/sync/manifest'
import { publish } from './publication'

const [input, output] = process.argv.slice(2)
const journal = []
for (const name of (await readdir(input)).sort()) {
  const path = join(input, name)
  const stat = await lstat(path)
  if (!stat.isFile() || stat.size > 32 * 1024 * 1024 ||
    name !== String(journal.length + 1).padStart(8, '0') + '.json') throw new Error('Ungültige Freigabedatei')
  journal.push(JSON.parse(await readFile(path, 'utf8')))
}
const key = await crypto.subtle.importKey('pkcs8', decode(process.env.POOL_PRIVATE_KEY!), curve, false, ['sign'])
await publish(output, journal, JSON.parse(process.env.POOL_KEYS!), { key, id: process.env.POOL_KEY_ID! })
