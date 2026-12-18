import assert from 'node:assert/strict'
import { testInbox } from './inbox'
import { testPreview } from './preview'
import { testQueue } from './queue'
import { join } from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import { requireIsolation, simulation } from './isolation'
import { database, handle, limits, type Policy } from '../server/gate'
import { baseline } from '../server/publication'
import { hash, type Patch } from '../src/sync/contract'
import { pool } from '../src/tasks/catalog'

requireIsolation()
assert.throws(() => simulation('https://example.invalid', true))
assert.throws(() => simulation('http://127.0.0.1', false))
let network = 0
globalThis.fetch = async () => { network++; throw new Error('Netz gesperrt') }

const endpoint = 'http://127.0.0.1/api/proposals'
const secret = randomBytes(32).toString('hex')
const path = join(process.env.HOME!, 'queue.db')
const workers = Array.from({ length: 4 }, () => database(path))
const [db] = workers
const count = () => Number(db.prepare('SELECT count(*) n FROM jobs').get()!.n)
let now = 1_800_000_000_000
let warnings = 0
const policy: Policy = { enabled: () => true, now: () => now, hostname: 'localhost', salt: randomUUID(),
  state: baseline, limits: { ...limits, hourly: 3, task: 30, daily: 5, queue: 4 },
  warn: () => { warnings++ },
  verify: async token => {
    if (token === 'outage') throw new Error()
    return { success: token !== 'invalid', hostname: token === 'wrong' ? 'unknown' : 'localhost',
      action: token === 'action' ? 'login' : 'proposal',
      challenge_ts: new Date(now - (token === 'expired' ? 301_000 : 100)).toISOString() }
  } }

function proposal(value: string): Patch {
  return { format: 'probenmaker-vorschlag', version: 1, create: false, taskId: pool[0].id,
    proposalId: randomUUID(), baseRevision: 0, changes: [{ path: 'prompt', baseHash: hash(pool[0].prompt), op: 'set', value }] }
}
function send(patch: Patch, token: string = randomUUID(), index = 0, key = secret) {
  simulation(endpoint, true)
  const request = new Request(endpoint, { method: 'POST', body: JSON.stringify(patch),
    headers: { 'X-Status-Secret': key, 'X-Turnstile': token, 'Content-Type': 'application/json' } })
  return handle(workers[index % workers.length], policy, request, 'school-' + index % 4)
}
for (const token of ['', 'invalid', 'expired', 'outage', 'action', 'wrong']) {
  assert.ok(!(await send(proposal('A'), token)).ok)
}
assert.equal((await send(proposal('A'.repeat(4_200_000)))).status, 413)
assert.equal((await send(proposal(''))).status, 400)
assert.equal(count(), 0)
const first = proposal('B')
const responses = await Promise.all(Array.from({ length: 50 }, (_, i) => send(first, 'one', i)))
assert.ok(responses.every(response => response.ok))
assert.equal(count(), 1)
assert.equal((await send(proposal('C'), 'one')).status, 403)
assert.equal((await send({ ...proposal('C'), proposalId: first.proposalId })).status, 409)
assert.equal((await (await send(proposal('B'))).json()).id, first.proposalId)
assert.equal(count(), 1)
const query = (key: string) => handle(db, policy, new Request('http://127.0.0.1/api/status/' + first.proposalId,
  { headers: { 'X-Status-Secret': key } }), 'school')
assert.equal((await query(secret)).status, 200)
assert.equal((await query('0'.repeat(64))).status, 404)
now += 3600_001
const group = await Promise.all(Array.from({ length: 20 }, (_, i) => send(proposal('Neu ' + i), randomUUID(), i)))
assert.equal(group.filter(response => response.ok).length, 3)
assert.ok(group.filter(response => !response.ok).every(response => response.status === 429 && response.headers.has('Retry-After')))
assert.equal(count(), 4)
assert.equal(warnings, 1)
now += 3600_001
assert.equal((await send(proposal('voll'))).status, 429)
db.exec("UPDATE jobs SET state='rejected'")
assert.ok((await send(proposal('wieder frei'))).ok)
assert.equal((await send(proposal('Tagesgrenze'))).status, 429)
now += 24 * 3600_001
assert.ok((await send(proposal('Neue Korrektur'))).ok)
policy.enabled = () => false
assert.equal((await send(proposal('Aus'))).status, 503)
db.close()
policy.enabled = () => true
assert.equal((await send(first)).status, 503)
for (const worker of workers.slice(1)) worker.close()
await testQueue(policy, proposal, secret)
await testInbox(proposal)
await testPreview()
assert.equal(network, 0)
console.log('Isolation aktiv. 50 parallele Wiederholungen, 20 konkurrierende Anträge, 0 externe Anfragen, 0 echte Branches, 0 echte PRs, 0 ausgelöste Workflows.')
