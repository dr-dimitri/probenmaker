import { z } from 'zod'
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js'
import { digest, hash, sha } from '../../src/sync/contract'
import { parsePatch, patchLimit } from '../../src/sync/patch'
import { validWork } from '../../src/sync/proof'
import { admit, Denied, finish, pending, reserveOpening, status, throttle, type Database } from './store'
import { authenticate } from './auth'

export interface Bindings {
  DB: Database
  INBOX_VERIFY_KEY: string
  WRITE_ENABLED: string
}

const encode = (value: string) => new TextEncoder().encode(value)
const decode = (value: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(value)
const uuid = z.uuidv4()
const resultSchema = z.strictObject({
  id: uuid, state: z.enum(['review', 'merged', 'rejected']), pr: z.int().positive().nullable(),
}).refine(value => value.pr !== null || value.state === 'rejected')
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }
const json = (data: unknown, status = 200) => Response.json(data, { headers, status })

async function read(request: Request, limit: number) {
  if (!request.body || Number(request.headers.get('Content-Length')) > limit) throw new Denied(413)
  const reader = request.body.getReader()
  const parts = []
  let length = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.length
    if (length > limit) {
      await reader.cancel()
      throw new Denied(413)
    }
    parts.push(value)
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer())
}

// This endpoint is called only by the private collector. The public service
// holds no GitHub credentials and cannot push, merge, approve or sign anything.
async function collect(request: Request, env: Bindings, path: string, now: number) {
  const body = request.body ? decode(await read(request, 1024)) : ''
  await authenticate(request, body, env.DB, env.INBOX_VERIFY_KEY, now)
  if (env.WRITE_ENABLED !== 'true') throw new Denied(503)
  const db = env.DB
  if (path === '/internal/pending' && request.method === 'POST') return json(await pending(db, now))
  const id = uuid.safeParse(path.split('/').pop())
  if (id.success && path === '/internal/data/' + id.data && request.method === 'GET') {
    const { results } = await db.prepare('SELECT hex(content) AS part FROM parts WHERE job=? ORDER BY seq')
      .bind(id.data).all<{part: string}>()
    if (!results.length) throw new Denied(404)
    return new Response(new Blob(results.map(row => hexToBytes(row.part)), { type: 'application/json' }), { headers })
  }
  if (id.success && path === '/internal/reserve/' + id.data && request.method === 'POST') {
    await reserveOpening(db, id.data, now)
    return json({ ok: true })
  }
  if (path === '/internal/result' && request.method === 'POST') {
    const result = resultSchema.parse(JSON.parse(body))
    await finish(db, result.id, result.state, result.pr, now)
    return json({ ok: true })
  }
  throw new Denied(404)
}

function permittedOrigin(value: string) {
  try {
    const url = new URL(value)
    return url.origin === value && (url.protocol === 'https:' ||
      url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  } catch { return false }
}

async function submit(request: Request, env: Bindings, url: URL, origin: string, now: number) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: {
    ...headers, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Status-Secret, X-Patch-Digest, X-Proof',
    'Access-Control-Max-Age': '600',
  } })
  const raw = sha.safeParse(request.headers.get('X-Status-Secret'))
  if (!raw.success) throw new Denied(400)
  const secret = hash(raw.data)
  const db = env.DB
  if (request.method === 'GET' && url.pathname.startsWith('/api/status/')) {
    const id = uuid.safeParse(url.pathname.slice('/api/status/'.length))
    const row = id.success && await status(db, id.data, secret)
    if (!row) throw new Denied(404)
    return json(row)
  }
  if (request.method !== 'POST' || !['/api/proposals', '/api/challenge'].includes(url.pathname)) throw new Denied(404)
  if (env.WRITE_ENABLED !== 'true' || !env.INBOX_VERIFY_KEY) throw new Denied(503)
  // Generate the service-only key in the Worker. Concurrent first requests
  // all read the same winning value and it never leaves the private database.
  const loadKey = () => db.prepare('SELECT secret FROM proof_key WHERE id=1').first<{ secret: string }>()
  let local = await loadKey()
  if (!local) {
    await db.batch([db.prepare('INSERT OR IGNORE INTO proof_key VALUES(1,?)')
      .bind(bytesToHex(crypto.getRandomValues(new Uint8Array(32))))])
    local = await loadKey()
  }
  if (!local) throw new Denied(503)
  const key = await crypto.subtle.importKey('raw', encode(local.secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
  const sign = async (value: string) => bytesToHex(new Uint8Array(await crypto.subtle.sign('HMAC', key, encode(value))))
  const source = await sign('source/' + (request.headers.get('CF-Connecting-IP') || 'shared'))
  await throttle(db, source, now)
  const bind = (stamp: string, payload: string) => JSON.stringify(['proposal', url.origin, origin, source, secret, stamp, payload])
  if (url.pathname === '/api/challenge') {
    const payload = sha.safeParse(request.headers.get('X-Patch-Digest'))
    if (!payload.success) throw new Denied(400)
    const stamp = now + '.' + crypto.randomUUID()
    return json({ challenge: stamp + '.' + await sign(bind(stamp, payload.data)) })
  }
  if (request.headers.get('Content-Type') !== 'application/json') throw new Denied(400)
  const proof = request.headers.get('X-Proof') ?? ''
  const [stamp, nonce, mac, answer, ...extra] = proof.split('.')
  const challenge = [stamp, nonce, mac].join('.')
  const age = now - Number(stamp)
  if (extra.length || !/^\d{1,7}$/.test(answer) || age < 0 || age >= 300_000 ||
    !validWork(challenge, Number(answer))) throw new Denied(403)
  const data = await read(request, patchLimit)
  if (!await crypto.subtle.verify('HMAC', key, hexToBytes(mac), encode(bind(stamp + '.' + nonce, digest(data))))) {
    throw new Denied(403)
  }
  let patch
  try { patch = parsePatch(JSON.parse(decode(data))) }
  catch { throw new Denied(400) }
  const row = await admit(db, patch, data, source, secret, hash(challenge), now)
  return json(row, 202)
}

export default {
  async fetch(request: Request, env: Bindings) {
    const url = new URL(request.url)
    const origin = request.headers.get('Origin') ?? ''
    const cors = url.pathname.startsWith('/api/') && permittedOrigin(origin)
    let response: Response
    try {
      if (url.pathname === '/' && request.method === 'GET') {
        return new Response('Probenmaker · Private Einreichung von Aufgabenvorschlägen über „Zur Prüfung senden“.', { headers })
      }
      if (url.pathname.startsWith('/internal/')) return await collect(request, env, url.pathname, Date.now())
      if (!cors) throw new Denied(403)
      response = await submit(request, env, url, origin, Date.now())
    } catch (reason) {
      const status = reason instanceof Denied ? reason.status : 503
      response = new Response(null, { status, headers })
      if ([429, 503].includes(status)) response.headers.set('Retry-After', '60')
    }
    if (cors) {
      response.headers.set('Access-Control-Allow-Origin', origin)
      response.headers.set('Access-Control-Expose-Headers', 'Retry-After')
      response.headers.set('Vary', 'Origin')
    }
    return response
  },
}
