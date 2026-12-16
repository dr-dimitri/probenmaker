import { curve, decode } from '../src/sync/manifest'
import publicKeys from '../src/sync/public-keys.json' with { type: 'json' }
import { readJournal } from './journal'
import { publish } from './publication'

const [input, output] = process.argv.slice(2)
const journal = []
for await (const item of readJournal(input)) journal.push(item)
const key = await crypto.subtle.importKey('pkcs8', decode(process.env.POOL_PRIVATE_KEY!), curve, false, ['sign'])
const keys = process.env.POOL_KEYS ? JSON.parse(process.env.POOL_KEYS) : publicKeys
const result = await publish(output, journal, keys, { key, id: process.env.POOL_KEY_ID! }, { single: true })
console.log(`Revision ${result.pool.revision} mit ${result.pool.tasks.length} Aufgaben geprüft.`)
