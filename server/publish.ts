import { curve, decode } from '../src/sync/manifest'
import { readJournal } from './journal'
import { publish } from './publication'

const [input, output] = process.argv.slice(2)
const journal = []
for await (const item of readJournal(input)) journal.push(item)
const key = await crypto.subtle.importKey('pkcs8', decode(process.env.POOL_PRIVATE_KEY!), curve, false, ['sign'])
await publish(output, journal, JSON.parse(process.env.POOL_KEYS!), { key, id: process.env.POOL_KEY_ID! })
