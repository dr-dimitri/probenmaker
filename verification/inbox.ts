import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { simulation } from './isolation'
import { signedRequest } from '../server/inbox/auth'
import worker from '../server/inbox/worker'
import { admit, Denied } from '../server/inbox/store'
import { curve } from '../src/sync/manifest'
import { digest, hash, type Patch } from '../src/sync/contract'
import { solve } from '../src/sync/proof'
import { collect, mailbox, mailboxId, type connections } from '../server/inbox/collector'
import { baseline } from '../server/publication'

// Execute the production migrations and conditional reservations on SQLite,
// including rollback of the complete batch when a chunk cannot be written.
export function temporaryDb() {
  const sql = new DatabaseSync(':memory:')
  sql.exec(readFileSync(new URL('../server/inbox/0000_inbox.sql', import.meta.url), 'utf8'))
  function prepare(query: string) {
    const stmt = sql.prepare(query)
    let values: (string | number | null | Uint8Array)[] = []
    return {
      bind(...args: (string | number | null | ArrayBuffer)[]) {
        values = args.map(value => value instanceof ArrayBuffer ? new Uint8Array(value) : value)
        return this
      },
      async first<T>() { return (stmt.get(...values) ?? null) as T | null },
      async all<T>() { return { results: stmt.all(...values) as T[] } },
      execute() { return { meta: { changes: Number(stmt.run(...values).changes) } } },
    }
  }
  async function batch(statements: ReturnType<typeof prepare>[]) {
    sql.exec('BEGIN IMMEDIATE')
    try {
      const result = statements.map(item => item.execute())
      sql.exec('COMMIT')
      return result
    } catch (error) {
      sql.exec('ROLLBACK')
      throw error
    }
  }
  return { sql, db: { prepare, batch } }
}

export async function testInbox(proposal: (value: string) => Patch) {
  const root = 'http://127.0.0.1'
  simulation(root, true)
  const { sql, db } = temporaryDb()
  const keys = await crypto.subtle.generateKey(curve, true, ['sign','verify']) as CryptoKeyPair
  const verify = Buffer.from(await crypto.subtle.exportKey('spki', keys.publicKey)).toString('base64')
  const env = { DB: db, WRITE_ENABLED: 'true', INBOX_VERIFY_KEY: verify }
  const receive = (request: Request) => worker.fetch(request, env)
  const admin = async (path: string, method = 'POST', body = '') => signedRequest(keys.privateKey, method, root + path, body)
  const patch = proposal('Änderung')
  const value = JSON.stringify(patch)
  const id = patch.proposalId
  const headers = { Origin: 'http://localhost:4173', 'X-Status-Secret': randomBytes(32).toString('hex'),
    'X-Patch-Digest': digest(Buffer.from(value)), 'Content-Type': 'application/json' }
  const status = (secret = headers['X-Status-Secret']) => receive(new Request(root + '/api/status/' + id, {
    headers: { ...headers, 'X-Status-Secret': secret } }))
  const challenge = await receive(new Request(root + '/api/challenge', { method: 'POST', headers }))
  assert.equal(challenge.headers.get('Access-Control-Allow-Origin'), headers.Origin)
  assert.equal(challenge.status, 200)
  const answer = await solve((await challenge.json()).challenge, AbortSignal.timeout(90_000))
  const send = (body: string, proof = answer, origin = headers.Origin) => receive(new Request(root + '/api/proposals', {
    method: 'POST', headers: { ...headers, Origin: origin, 'X-Proof': proof }, body }))
  assert.equal((await send(value, '')).status, 403)
  assert.equal((await send(value, answer, 'https://other.invalid')).status, 403)
  assert.equal((await send(value + ' ')).status, 403)
  assert.equal((await status()).status, 404)
  const replies = await Promise.all(Array.from({ length: 10 }, () => send(value)))
  assert.deepEqual(replies.map(r => r.status), Array(10).fill(202))
  assert.equal(sql.prepare('SELECT count(*) n FROM jobs').get()!.n, 1)
  assert.equal((await status('0'.repeat(64))).status, 404)
  assert.deepEqual(await (await status()).json(), { id, state: 'waiting' })
  const post = '/internal/pending'
  assert.equal((await receive(new Request(root + post, { method: 'POST' }))).status, 403)
  const signed = await admin(post)
  const replay = signed.clone()
  assert.deepEqual(await (await receive(signed)).json(), [{ id, pr: null, state: 'waiting' }])
  assert.equal((await receive(replay)).status, 403)
  const data = '/internal/data/' + id
  assert.equal((await receive(new Request(root + data, { headers }))).status, 403)
  assert.equal((await receive(await admin(data, 'GET'))).status, 200)
  assert.equal(await (await receive(await admin(data, 'GET'))).text(), value)
  const large = proposal('Aufgabe mit Bild')
  const payload = new Uint8Array(2_100_000)
  payload.set([0xc3, 0xbc], 768 * 1024 - 1)
  await admit(db, large, payload, 'size', hash(randomUUID()), randomUUID(), Date.now())
  const copy = await (await receive(await admin('/internal/data/' + large.proposalId, 'GET'))).arrayBuffer()
  assert.equal(digest(new Uint8Array(copy)), digest(payload))
  const done = JSON.stringify({ id: large.proposalId, pr: null, state: 'rejected' })
  assert.equal((await receive(await admin('/internal/result', 'POST', done))).status, 200)
  assert.equal((await receive(await admin('/internal/reserve/' + id))).status, 200)
  const finish = '/internal/result'
  const forged = await admin(finish, 'POST', JSON.stringify({ id, state: 'merged', pr: 1 }))
  assert.equal((await receive(new Request(forged, { body: '{}' }))).status, 403)
  for (const state of ['review','rejected']) {
    assert.equal((await receive(await admin(finish, 'POST', JSON.stringify({ id, state, pr: 1 })))).status, 200)
    assert.deepEqual(await (await status()).json(), { id, state })
    assert.equal((await receive(await admin(data, 'GET'))).status, 404)
  }
  env.WRITE_ENABLED = 'false'
  assert.equal((await send(value)).status, 503)
  assert.equal((await receive(await admin(post))).status, 503)
  assert.equal((await status()).status, 200)
  env.WRITE_ENABLED = 'true'
  const service: ReturnType<typeof connections>['service'] = async (path, method, body) => {
    const result = await receive(await admin('/internal/' + path, method, body))
    assert.ok(result.ok)
    return result
  }
  const changed = proposal('Private Änderung')
  const invalid = proposal('')
  const put = async (item: Patch) => admit(db, item, Buffer.from(JSON.stringify(item)), 'private',
    hash(randomUUID()), randomUUID(), Date.now())
  await put(changed)
  await put(invalid)
  const branch = 'vorschlag/' + changed.proposalId
  const path = 'inbox/' + changed.proposalId + '.json'
  let blob = '', writes = 0, created = 0
  const github: ReturnType<typeof connections>['github'] = async (route, method = 'GET', body) => {
    if (method !== 'GET') writes++
    if (route === '') return { id: mailboxId, private: true, full_name: mailbox, default_branch: 'main' }
    if (route === '/branches/main') return { commit: { sha: 'a'.repeat(40) } }
    const issue = { number: 2, state: 'open', title: 'Aufgabenvorschlag ' + changed.proposalId,
      user: { login: 'github-actions[bot]' } }
    if (route.startsWith('/issues?')) return created ? [issue] : []
    if (route === '/issues/2') return { ...issue, state: 'closed', state_reason: 'not_planned' }
    if (route === '/git/ref/heads/' + branch) return null
    if (route === '/git/refs') {
      assert.deepEqual(body, { ref: 'refs/heads/' + branch, sha: 'a'.repeat(40) })
      return {}
    }
    if (route === '/contents/' + path + '?ref=' + encodeURIComponent(branch)) return null
    if (route === '/contents/' + path && method === 'PUT') {
      const file = Buffer.from((body as {content: string}).content, 'base64')
      assert.equal((body as {branch: string}).branch, branch)
      assert.deepEqual(JSON.parse(file.toString()), changed)
      blob = createHash('sha1').update('blob ' + file.length + '\0').update(file).digest('hex')
      return {}
    }
    if (route.startsWith('/compare/')) return { ahead_by: 1, files: [{ filename: path, sha: blob, status: 'added' }] }
    if (route === '/issues' && method === 'POST') {
      assert.equal((body as { title: string }).title, issue.title)
      assert.ok((body as { body: string }).body.includes('/blob/' + branch + '/' + path))
      assert.ok(!JSON.stringify(body).includes('Private Änderung'))
      created++
      throw new Error('Antwort nach Issue-Erstellung verloren')
    }
    throw new Error('Unerwartete Route')
  }
  const load = async () => baseline().pool
  await assert.rejects(collect({ service, github: async () => ({ private: false }) }, load))
  const first = await collect({ service, github }, load)
  assert.deepEqual(first, { revision: 0, reviewed: 0, rejected: 1, failed: 1 })
  assert.equal((await collect({ service, github }, load)).reviewed, 1)
  assert.equal(created, 1)
  assert.equal(writes, 3)
  assert.equal((await (await service('pending')).json()).length, 0)
  sql.exec('UPDATE jobs SET updated=0')
  assert.equal((await collect({ service, github }, load)).reviewed, 1)
  assert.equal(sql.prepare('SELECT state FROM jobs WHERE id=?').get(changed.proposalId)!.state, 'rejected')
  assert.equal(writes, 3)
  sql.exec('DELETE FROM tickets; DELETE FROM jobs;')
  const n = Date.now() + 3700_000
  const reserve = (input: Patch, payload = new Uint8Array(1)) =>
    admit(db, input, payload, 'origin', hash(randomUUID()), randomUUID(), n)
  sql.exec("CREATE TRIGGER broken BEFORE INSERT ON parts BEGIN SELECT RAISE(ABORT, 'no space'); END;")
  await assert.rejects(reserve(proposal('full')))
  assert.equal(sql.prepare('SELECT count(*) n FROM jobs').get()!.n, 0)
  sql.exec('DROP TRIGGER broken')
  const many = await Promise.allSettled(Array.from({ length: 20 }, (_, i) =>
    reserve({ ...proposal('Test ' + i), taskId: 'item-' + i })))
  assert.equal(many.filter(r => r.status === 'fulfilled').length, 12)
  assert.ok(many.every(r => r.status === 'fulfilled' || r.reason instanceof Denied && r.reason.status === 429))
  sql.close()
  console.log('Privater Posteingang, Nachweise, D1-Transaktionen, Abholung und Sperren geprüft.')
}
