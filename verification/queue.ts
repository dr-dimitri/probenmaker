import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { database, handle, target, type Policy } from '../server/gate'
import { processOne, type Provider } from '../server/queue'
import type { Patch } from '../src/sync/contract'
import { simulation } from './isolation'

export function simulatedRepository(patch: Patch, failure = '', number = 7, now = Date.now()) {
  simulation('http://127.0.0.1', true)
  const branch = 'vorschlag/' + patch.proposalId
  let requests = 0, branches = 0, files = 0, prs = 0, dropped = false, closed = false
  const drop = (step: string) => {
    if (!dropped && failure === step) { dropped = true; throw new Error('Verbindung getrennt') }
  }
  let blobSha = ''
  const provider: Provider = {
    async call(route, method = 'GET', data) {
      requests++
      if (!dropped && ['403', '429', 'permission', 'outage'].includes(failure)) {
        dropped = true
        return Response.json({}, { status: failure === 'outage' ? 503 : failure === '429' ? 429 : 403,
          headers: failure === '403' ? { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(now / 1000 + 65) } :
            failure === '429' ? { 'Retry-After': '65' } : {} })
      }
      assert.ok(route.startsWith('/repos/' + target))
      const resource = route.slice(('/repos/' + target).length)
      const pr = { number, head: { ref: branch, repo: { full_name: target } },
        base: { ref: 'main' }, state: closed ? 'closed' : 'open' }
      if (!resource) return Response.json({ private: true, full_name: target, default_branch: 'main' })
      if (resource === '/branches/main') return Response.json({ protected: true, commit: { sha: '123' } })
      if (resource === '/pulls/' + number) return Response.json(pr)
      if (resource.startsWith('/pulls?')) return Response.json(prs ? [pr] : [])
      if (resource === '/git/ref/heads/' + branch) return Response.json({}, { status: branches ? 200 : 404 })
      if (resource === '/git/refs') {
        assert.deepEqual(data, { ref: 'refs/heads/' + branch, sha: '123' })
        branches++
        drop('branch')
        return Response.json({})
      }
      if (resource.startsWith('/contents/inbox/' + patch.proposalId + '.json')) {
        if (method === 'GET') return Response.json({ sha: blobSha }, { status: files ? 200 : 404 })
        const content = Buffer.from((data as { content: string }).content, 'base64')
        assert.deepEqual(JSON.parse(content.toString()), patch)
        blobSha = createHash('sha1').update('blob ' + content.length + '\0').update(content).digest('hex')
        assert.deepEqual(data, { message: 'Aufgabenvorschlag zur Prüfung', branch, content: content.toString('base64') })
        files++
        drop('file')
        return Response.json({})
      }
      if (resource.startsWith('/compare/')) return Response.json({ ahead_by: 1, files: [{
        filename: failure === 'foreign' ? 'anderer-pfad' : 'inbox/' + patch.proposalId + '.json', status: 'added', sha: blobSha,
      }] })
      assert.equal(resource, '/pulls')
      assert.equal(method, 'POST')
      assert.equal((data as { draft: boolean }).draft, true)
      assert.ok(!JSON.stringify(data).includes('@nobody'))
      prs++
      drop('pr')
      return Response.json(pr)
    },
  }
  return { provider, close: () => { closed = true },
    get requests() { return requests }, get prs() { return prs },
    get writes() { return [branches, files, prs] } }
}

export async function testQueue(base: Policy, proposal: (value: string) => Patch, secret: string) {
  simulation('http://127.0.0.1', true)
  for (const failure of ['branch', 'file', 'pr', '403', '429', 'permission', 'outage', 'crash', 'foreign']) {
    let now = base.now()
    const policy = { ...base, now: () => now, enabled: () => true,
      verify: async () => ({ success: true, challenge_ts: new Date(now).toISOString(), action: 'proposal', hostname: 'localhost' }) }
    const path = join(process.env.HOME!, failure + '.db')
    let db = database(path)
    const patch = proposal('Text mit @nobody und ::warning::')
    const submit = (data: Patch) => handle(db, policy, new Request('http://127.0.0.1/api/proposals', {
      method: 'POST', headers: { 'X-Status-Secret': secret, 'Content-Type': 'application/json', 'X-Turnstile': randomUUID() },
      body: JSON.stringify(data) }), 'school')
    assert.ok((await submit(patch)).ok)
    const repo = simulatedRepository(patch, failure, 7, now)
    const connect = async () => repo.provider
    if (failure === 'crash') db.prepare("UPDATE lock SET owner='dead', expires=?").run(now + 60_000)
    await Promise.all([processOne(db, policy, connect), processOne(db, policy, connect)])
    db.close()
    db = database(path)
    if (failure === 'permission' || failure === 'foreign') {
      assert.equal(db.prepare('SELECT state FROM jobs').get()!.state, 'rejected')
      assert.equal(repo.prs, 0)
      db.close()
      continue
    }
    if (['403', '429', 'crash'].includes(failure)) {
      const before = repo.requests
      now += 59_000
      await processOne(db, policy, connect)
      assert.equal(repo.requests, before)
      assert.equal(repo.prs, 0)
    }
    now += 70_000
    await processOne(db, policy, connect)
    assert.equal(db.prepare('SELECT state FROM jobs').get()!.state, 'review', failure)
    assert.deepEqual(repo.writes, [1, 1, 1])
    repo.close()
    now += 901_000
    await processOne(db, policy, connect)
    assert.equal(db.prepare('SELECT state FROM jobs').get()!.state, 'rejected')
    assert.equal(repo.prs, 1)
    db.close()
  }
}
