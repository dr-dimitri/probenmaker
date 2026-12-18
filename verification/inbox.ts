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
import { collect, mailbox, mailboxId, type Api } from '../server/inbox/collector'
import { authorize, deliver } from '../server/inbox/issues'
import { complete } from '../server/inbox/editor'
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
  for (const [state, pr, expected] of [['rejected', 1, 200], ['rejected', 2, 409], ['merged', 1, 409], ['review', 1, 409]]) {
    const request = await admin(finish, 'POST', JSON.stringify({ id, state, pr }))
    assert.equal((await receive(request)).status, expected)
    assert.deepEqual(await (await status()).json(), { id, state: 'rejected' })
  }
  env.WRITE_ENABLED = 'false'
  assert.equal((await send(value)).status, 503)
  assert.equal((await receive(await admin(post))).status, 503)
  assert.equal((await status()).status, 200)
  env.WRITE_ENABLED = 'true'
  const service: Api['service'] = async (path, method, body) => {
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
  await testDelivery(changed, service, sql)
  const opposite = JSON.stringify({ id: changed.proposalId, pr: 2, state: 'rejected' })
  assert.equal((await receive(await admin(finish, 'POST', opposite))).status, 409)
  assert.equal(sql.prepare('SELECT state FROM jobs WHERE id=?').get(changed.proposalId)!.state, 'merged')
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
  console.log('Privater Posteingang, D1-Transaktionen, Vorschau, Freigabe, Ablehnung und Wiederholungen geprüft.')
}

async function testDelivery(patch: Patch, service: Api['service'], sql: DatabaseSync) {
  const repository = { id: mailboxId, private: true, full_name: mailbox, default_branch: 'main' }
  const id = patch.proposalId
  const branch = 'heads/vorschlag/' + id
  const sha = 'a'.repeat(40), treeSha = 'b'.repeat(40)
  const blobs = new Map<string, Buffer>()
  type File = { path: string; type: string; mode: string; sha: string; size: number }
  let tree: File[] = []
  const issue = { number: 2, state: 'open', title: 'Änderung · ' + patch.taskId + ' · ' + id,
    user: { login: 'github-actions[bot]' }, body: '' }
  const owner = { login: 'dr-dimitri', id: 87113560 }
  const now = new Date().toISOString()
  const comment = { id: 38, user: owner, body: '/freigeben', created_at: now, updated_at: now,
    issue_url: 'https://api.github.com/repos/' + mailbox + '/issues/' + issue.number }
  const writes: string[] = []
  const github: Api['github'] = async (route, method = 'GET', body, optional) => {
    if (method === 'GET') {
      if (route === '') return repository
      if (route === '/git/ref/' + branch) {
        if (writes.includes('/git/refs')) return { ref: 'refs/' + branch, object: { sha, type: 'commit' } }
        assert.ok(optional)
        return null
      }
      if (route === '/git/commits/' + sha) return { sha, tree: { sha: treeSha }, parents: [] }
      if (route === '/git/trees/' + treeSha) return { sha: treeSha, tree, truncated: false }
      if (route.startsWith('/git/blobs/')) {
        const key = route.slice('/git/blobs/'.length)
        const file = blobs.get(key)
        assert.ok(file)
        return { sha: key, content: file.toString('base64'), encoding: 'base64', size: file.length }
      }
      if (route === '/issues?state=all&per_page=100&page=1') return issue.body ? [issue] : []
      if (route === '/issues/' + issue.number) return issue
      if (route === '/issues/comments/' + comment.id) return comment
      assert.fail('Unerwarteter Lesezugriff ' + route)
    }
    assert.equal(method, 'POST')
    writes.push(route)
    if (route === '/git/blobs') {
      const input = body as { encoding: string; content: string }
      assert.equal(input.encoding, 'base64')
      const data = Buffer.from(input.content, 'base64')
      const key = createHash('sha1').update('blob ' + data.length + '\0').update(data).digest('hex')
      blobs.set(key, data)
      return { sha: key }
    }
    if (route === '/git/trees') {
      const input = body as { tree: File[] }
      assert.deepEqual(input.tree.map(file => file.path), ['vorschlag.json', 'vorschau.json', 'bild-1.png'])
      tree = input.tree.map(file => {
        assert.equal(file.type, 'blob')
        assert.equal(file.mode, '100644')
        const bytes = blobs.get(file.sha)!
        if (file.path === 'vorschlag.json') assert.deepEqual(JSON.parse(bytes.toString()), patch)
        if (file.path === 'vorschau.json') assert.equal(JSON.parse(bytes.toString()).digest, hash(patch))
        if (file.path === 'bild-1.png') assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
        return { ...file, size: bytes.length }
      })
      return { sha: treeSha }
    }
    if (route === '/git/commits') {
      const input = body as { tree: string; parents: string[] }
      assert.equal(input.tree, treeSha)
      assert.deepEqual(input.parents, [])
      return { sha }
    }
    if (route === '/git/refs') {
      assert.deepEqual(body, { ref: 'refs/' + branch, sha })
      return { object: { sha } }
    }
    assert.equal(route, '/issues')
    const input = body as { title: string; body: string }
    assert.equal(input.title, issue.title)
    assert.ok(input.body.includes('Private Änderung'))
    assert.ok(input.body.includes('/blob/' + sha + '/bild-1.png?raw=true'))
    assert.ok(input.body.includes('/blob/' + sha + '/vorschlag.json'))
    assert.ok(!input.body.includes('{{ASSET_ROOT}}'))
    issue.body = input.body.replaceAll('\n', '\r\n')
    throw new Error('Antwort nach Issue-Erstellung verloren')
  }

  const api = { service, github }
  const load = async () => baseline().pool
  const wrong = { service, github: async () => ({ ...repository, private: false }) }
  await assert.rejects(collect(wrong, load), /Falscher Posteingang/)
  const first = await collect(api, load)
  assert.equal(first.revision, 0)
  assert.equal(first.rejected, 1)
  assert.equal(first.items.length, 1)
  const before = hash((await load()).tasks.find(task => task.id === patch.taskId))
  assert.equal(first.items[0].before, before)
  assert.deepEqual(first.items[0].patch, patch)
  await assert.rejects(deliver(first.items, wrong), /Falscher Posteingang/)
  assert.deepEqual(writes, [])
  await assert.rejects(deliver(first.items, api), /Antwort nach Issue-Erstellung verloren/)
  assert.deepEqual(await (await service('pending')).json(), [{ id, pr: null, state: 'waiting' }])
  const retry = await collect(api, load)
  assert.equal(retry.items.length, 1)
  assert.equal(retry.rejected, 0)
  await deliver(retry.items, api)
  const state = () => sql.prepare('SELECT state FROM jobs WHERE id=?').get(id)!.state
  assert.equal(state(), 'review')
  assert.equal(sql.prepare('SELECT count(*) n FROM parts WHERE job=?').get(id)!.n, 0)
  const expected = ['/git/blobs', '/git/blobs', '/git/blobs', '/git/trees', '/git/commits', '/git/refs', '/issues']
  assert.deepEqual(writes, expected)

  const event = () => structuredClone({ repository, issue, comment, action: 'created', sender: owner })
  for (const [command, action] of [['/ablehnen', 'reject'], ['/freigeben', 'approve']]) {
    comment.body = command
    const result = await authorize(event(), github)
    assert.deepEqual(result.patch, patch)
    assert.equal(result.before, before)
    assert.equal(result.action, action)
    assert.equal(result.issue, issue.number)
    assert.equal(result.comment, comment.id)
    assert.equal(result.sha, sha)
  }
  const valid = event()
  const other = { login: 'fremd', id: 1 }
  for (const invalid of [
    { ...valid, action: 'edited' }, { ...valid, action: 'deleted' }, { ...valid, sender: other },
    { ...valid, comment: { ...comment, user: other } }, { ...valid, comment: { ...comment, body: '/freigeben bitte' } },
    { ...valid, issue: { ...issue, body: 'Manipulierte Vorschau' } },
    { ...valid, issue: { ...issue, pull_request: {} } }, { ...valid, issue: { ...issue, user: other } },
    { ...valid, issue: { ...issue, state: 'closed' } }, { ...valid, repository: { ...repository, private: false } },
  ]) await assert.rejects(authorize(invalid, github))
  // Check changes made after the event against the current GitHub objects.
  await assert.rejects(authorize(valid, async route => {
    if (route === '/issues/comments/' + comment.id) throw new Error('Kommentar gelöscht')
    return github(route)
  }), /Kommentar gelöscht/)
  for (const change of [{ user: other }, { body: '/ablehnen' }, { issue_url: comment.issue_url + '0' },
    { updated_at: new Date(Date.now() + 1000).toISOString() }]) {
    Object.assign(comment, change)
    await assert.rejects(authorize(valid, github), /Entscheidung nicht mehr gültig/)
    Object.assign(comment, valid.comment)
  }
  for (const change of [{ body: 'Manipulierte Vorschau' }, { state: 'closed' }, { user: other }]) {
    Object.assign(issue, change)
    await assert.rejects(authorize(valid, github), /Entscheidung nicht mehr gültig/)
    Object.assign(issue, valid.issue)
  }
  // An old review must not be reinterpreted as a decision by the collector.
  issue.state = 'closed'
  sql.prepare('UPDATE jobs SET updated=0 WHERE id=?').run(id)
  assert.deepEqual(await (await service('pending')).json(), [])
  assert.deepEqual(await collect(api, load), { revision: 0, items: [], rejected: 0 })
  const legacy: Api['service'] = async path => {
    assert.equal(path, 'pending')
    return Response.json([{ id, pr: issue.number, state: 'review' }])
  }
  assert.deepEqual(await collect({ github, service: legacy }, load), { revision: 0, items: [], rejected: 0 })
  assert.equal(state(), 'review')
  assert.deepEqual(writes, expected)

  // Replay two independent decisions from the same open review.
  for (const approve of [false, true]) {
    issue.state = 'open'
    comment.body = approve ? '/freigeben' : '/ablehnen'
    sql.prepare("UPDATE jobs SET state='review' WHERE id=?").run(id)
    const base = '1'.repeat(40), baseTree = '2'.repeat(40), newTree = '3'.repeat(40), next = '4'.repeat(40)
    let head = base
    const result = approve ? 'merged' : 'rejected'
    const input = { base, issue: issue.number, comment: comment.id, snapshot: sha,
      action: approve ? 'approve' : 'reject', revision: approve ? 2 : null }
    const ownerEvent = event()
    const order: string[] = []
    let written: File[] = []
    const editorial: Api['github'] = async (route, method = 'GET', body, optional) => {
      if (method === 'GET') {
        if (route === '/git/ref/heads/main') return { object: { sha: head } }
        if (route === '/git/commits/' + base) return { tree: { sha: baseTree } }
        if (route === '/contents/approved/00000002.json?ref=' + base ||
            route === '/contents/decisions/00000002.json?ref=' + base) {
          assert.ok(optional)
          return null
        }
        const file = written.find(file => route === '/contents/' + file.path + '?ref=' + next)
        if (file) return { type: 'file', encoding: 'base64', content: blobs.get(file.sha)!.toString('base64') }
        return github(route)
      }
      order.push(route)
      if (route === '/git/blobs') return github(route, method, body)
      if (route === '/git/trees') {
        assert.equal(method, 'POST')
        const input = body as { base_tree: string; tree: File[] }
        assert.equal(input.base_tree, baseTree)
        assert.deepEqual(input.tree.map(file => file.path), ['approved/00000002.json', 'decisions/00000002.json'])
        const [entry, proof] = input.tree.map(file => {
          assert.equal(file.type, 'blob')
          assert.equal(file.mode, '100644')
          return JSON.parse(blobs.get(file.sha)!.toString())
        })
        assert.deepEqual(entry, { version: 1, kind: 'approval', patch, paths: ['prompt'] })
        assert.deepEqual(proof, { version: 1, actor: owner.id, issue: issue.number, comment: comment.id, proposalId: id,
          revision: 2, digest: hash(entry), before, command: '/freigeben' })
        written = input.tree
        return { sha: newTree }
      }
      if (route === '/git/commits') {
        assert.equal(method, 'POST')
        const input = body as { tree: string; parents: string[] }
        assert.equal(input.tree, newTree)
        assert.deepEqual(input.parents, [base])
        return { sha: next }
      }
      if (route === '/git/refs/heads/main') {
        assert.equal(method, 'PATCH')
        assert.equal(head, base)
        assert.deepEqual(body, { sha: next, force: false })
        head = next
        return { object: { sha: head } }
      }
      assert.equal(state(), result)
      if (route === '/issues/' + issue.number + '/comments') {
        assert.equal(method, 'POST')
        assert.match((body as { body: string }).body, approve ? /Freigegeben/ : /Abgelehnt/)
        return {}
      }
      assert.equal(route, '/issues/' + issue.number)
      assert.equal(method, 'PATCH')
      assert.deepEqual(body, { state: 'closed', state_reason: approve ? 'completed' : 'not_planned' })
      issue.state = 'closed'
      return issue
    }
    let lost = true
    const report: Api['service'] = async (path, method, body) => {
      assert.equal(path, 'result')
      assert.equal(method, 'POST')
      if (approve && head === base) {
        assert.deepEqual(JSON.parse(body!), { id, pr: issue.number, state: 'review' })
        order.push('review')
        return service(path, method, body)
      }
      assert.deepEqual(JSON.parse(body!), { id, pr: issue.number, state: result })
      assert.equal(head, approve ? next : base)
      const response = await service(path, method, body)
      order.push(path)
      if (lost) {
        lost = false
        throw new Error('Antwort nach Statusspeicherung verloren')
      }
      return response
    }
    const editor = { github: editorial, service: report }
    for (const change of [{ base: next }, { snapshot: next }, { comment: 320 }, { issue: 99 }]) {
      await assert.rejects(complete(ownerEvent, { ...input, ...change }, editor), /Stand geändert/)
    }
    await assert.rejects(complete(ownerEvent, { ...input, revision: approve ? null : 2 }, editor), /Unvollständige Entscheidung/)
    assert.deepEqual(order, [])
    await assert.rejects(complete(ownerEvent, input, editor), /Antwort nach Statusspeicherung verloren/)
    assert.equal(state(), result)
    assert.equal(issue.state, 'open')
    const retry = { ...input, base: head }
    if (approve) {
      const proofPath = '/contents/decisions/00000002.json?ref=' + head
      const mismatch: Api['github'] = async (route, ...args) => {
        const answer = await editorial(route, ...args)
        if (route !== proofPath) return answer
        const proof = JSON.parse(Buffer.from(answer.content, 'base64').toString())
        return { ...answer, content: Buffer.from(JSON.stringify({ ...proof, issue: 99 })).toString('base64') }
      }
      await assert.rejects(complete(ownerEvent, retry, { ...editor, github: mismatch }), /Anderer Vorschlag/)
    }
    await complete(ownerEvent, retry, editor)
    assert.equal(issue.state, 'closed')
    await assert.rejects(complete(ownerEvent, retry, editor), /Entscheidung nicht mehr gültig/)
    const changes = approve ? ['review', '/git/blobs', '/git/blobs', '/git/trees', '/git/commits', '/git/refs/heads/main'] : []
    assert.deepEqual(order, [...changes, 'result', 'result', '/issues/2/comments', '/issues/2'])
    assert.equal(head, approve ? next : base)
    assert.equal(state(), result)
  }
}
