import { createSign } from 'node:crypto'
import { target, type Challenge } from './gate'
import { checked, type Provider } from './queue'

function required(name: string) {
  const value = process.env[name]
  if (!value) throw new Error('Dienst nicht eingerichtet')
  return value
}

export async function verifyBot(response: string): Promise<Challenge> {
  const result = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', body: new URLSearchParams({ response, secret: required('TURNSTILE_SECRET') }),
    redirect: 'error', signal: AbortSignal.timeout(10_000),
  })
  if (!result.ok) throw new Error('Prüfung nicht erreichbar')
  return result.json()
}

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
function api(token: string): Provider {
  return { call(path, method = 'GET', body) {
    return fetch('https://api.github.com' + path, { method, redirect: 'error', signal: AbortSignal.timeout(15_000),
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json', 'User-Agent': 'probenmaker-review' },
      body: body === undefined ? undefined : JSON.stringify(body) })
  } }
}

export async function installation(attempts: number): Promise<Provider> {
  const id = required('GH_INSTALLATION')
  if (!/^\d+$/.test(id)) throw new Error('Installation fehlt')
  const now = Math.floor(Date.now() / 1000)
  const claim = b64({ alg: 'RS256', typ: 'JWT' }) + '.' +
    b64({ iss: required('GH_APP_ID'), iat: now - 60, exp: now + 540 })
  const signature = createSign('RSA-SHA256').update(claim).sign(required('GH_APP_KEY'), 'base64url')
  const response = await api(claim + '.' + signature).call('/app/installations/' + id + '/access_tokens', 'POST', {
    repositories: [target.split('/')[1]], permissions: { contents: 'write', pull_requests: 'write' },
  })
  const result = await checked(response, Date.now(), attempts)
  if (!result.token || result.repositories?.length !== 1 || result.repositories[0].full_name !== target ||
      !result.repositories[0].private) throw new Error('Installation nicht freigegeben')
  return api(result.token)
}
