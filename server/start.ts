import { createServer } from 'node:http'
import { isIP } from 'node:net'
import { Readable } from 'node:stream'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { database, handle, limits, type Policy } from './gate'
import { installation, verifyBot } from './providers'
import { processOne } from './queue'
import { advance, baseline } from './publication'

const directory = process.env.REVIEW_DIR
const origin = new URL(process.env.APP_ORIGIN!)
if (!directory || origin.protocol !== 'https:' || !process.env.ORIGIN_HMAC ||
  !process.env.GH_APP_KEY || !process.env.GH_APP_ID || !process.env.GH_INSTALLATION ||
  !process.env.TURNSTILE_SECRET) throw new Error('Unvollständige Dienstkonfiguration')

const db = database(join(directory, 'proposals.db'))
let state = baseline()
let ready = false
async function refresh() {
  const folder = join(directory!, 'approved')
  if (!existsSync(folder)) throw new Error('Redaktion fehlt')
  for (;;) {
    const file = join(folder, String(state.pool.revision + 1).padStart(8, '0') + '.json')
    if (!existsSync(file)) break
    state = (await advance(state, JSON.parse(await readFile(file, 'utf8')))).state
  }
  ready = true
}

const policy: Policy = {
  enabled: () => ready && process.env.WRITE_ENABLED === 'true' && !existsSync(join(directory, 'STOP')),
  verify: verifyBot, salt: process.env.ORIGIN_HMAC, state: () => state, hostname: origin.hostname,
  limits, now: Date.now, warn: percent => console.warn('Tageskontingent zu %d %% belegt', percent),
}

await refresh()
setInterval(() => { void refresh().catch(() => { ready = false }) }, 60_000)
setInterval(() => { void processOne(db, policy, installation).catch(() => { ready = false }) }, 2000)

// Only a local, trusted TLS proxy may reach this port. It replaces X-Real-IP.
createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, async (incoming, outgoing) => {
  const address = incoming.headers['x-real-ip']
  if (typeof address !== 'string' || !isIP(address) || (incoming.method === 'POST' && incoming.headers.origin !== origin.origin)) {
    outgoing.writeHead(403).end()
    return
  }
  try {
    const method = incoming.method
    const headers = new Headers()
    for (const [key, value] of Object.entries(incoming.headers)) if (typeof value === 'string') headers.set(key, value)
    const options = { method, headers, duplex: 'half',
      body: method === 'POST' ? Readable.toWeb(incoming) as ReadableStream<Uint8Array> : undefined }
    const result = await handle(db, policy, new Request(origin.origin + incoming.url, options), address)
    outgoing.writeHead(result.status, Object.fromEntries(result.headers)).end(Buffer.from(await result.arrayBuffer()))
  } catch { outgoing.writeHead(503).end() }
}).listen(8791, '127.0.0.1')
