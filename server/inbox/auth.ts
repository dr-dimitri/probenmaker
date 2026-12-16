import { algorithm, curve, decode } from '../../src/sync/manifest'
import { digest } from '../../src/sync/contract'
import { Denied, type Database } from './store'

const encode = (data: string) => new TextEncoder().encode(data)

function message(method: string, url: string, stamp: string, body: string) {
  return encode(JSON.stringify(['probenmaker-inbox', method, url, stamp, digest(encode(body))]))
}

export async function signedRequest(key: CryptoKey, method: string, url: string, body = '') {
  const stamp = Date.now() + '.' + crypto.randomUUID()
  const signature = await crypto.subtle.sign(algorithm, key, message(method, url, stamp, body))
  const proof = stamp + '.' + btoa(String.fromCharCode(...new Uint8Array(signature)))
  return new Request(url, { method, headers: { 'X-Inbox-Proof': proof, 'Content-Type': 'application/json' },
    body: body || undefined, redirect: 'error', signal: AbortSignal.timeout(20_000) })
}

export async function authenticate(request: Request, body: string, db: Database, publicKey: string, now: number) {
  const proof = request.headers.get('X-Inbox-Proof') ?? ''
  if (request.headers.has('Origin') || !/^\d{13}\.[a-f0-9-]{36}\.[a-zA-Z0-9+/]{86}==$/.test(proof)) throw new Denied(403)
  const [stamp, nonce, signature] = proof.split('.')
  if (Math.abs(now - Number(stamp)) > 60_000) throw new Denied(403)
  const key = await crypto.subtle.importKey('spki', decode(publicKey), curve, false, ['verify'])
  if (!await crypto.subtle.verify(algorithm, key, decode(signature),
    message(request.method, request.url, stamp + '.' + nonce, body))) throw new Denied(403)
  const [, stored] = await db.batch([
    db.prepare('DELETE FROM requests WHERE expires<?').bind(now),
    db.prepare('INSERT OR IGNORE INTO requests VALUES(?,?)').bind(nonce, now + 120_000),
  ])
  if (!stored.meta.changes) throw new Denied(403)
}
