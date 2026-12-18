import publicKeys from '../src/sync/public-keys.json' with { type: 'json' }
import { readJournal } from './journal'
import { publish } from './publication'

const [input, output, stage] = process.argv.slice(2)
if (!input || !output || !stage) throw new Error('Journal, Lesepool und neuer Übergabeordner erforderlich')
const journal = []
for await (const item of readJournal(input)) journal.push(item)
const result = await publish(output, journal, publicKeys, { stage })
console.log(`Revision ${result.pool.revision} mit ${result.pool.tasks.length} Aufgaben geprüft.`)
