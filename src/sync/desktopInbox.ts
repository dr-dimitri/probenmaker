import { invoke } from '@tauri-apps/api/core'
import { inbox } from './inbox'
import { patchSchema } from './contract'

export async function desktopInbox(url: string, init: RequestInit) {
  const headers = new Headers(init.headers)
  const secret = headers.get('X-Status-Secret')
  const { pathname: path, origin } = new URL(url)
  if (origin !== inbox) throw new Error('Unbekannter Dienst')
  let request
  if (path === '/api/challenge') {
    request = { kind: 'challenge', digest: headers.get('X-Patch-Digest') }
  } else if (path === '/api/proposals' && typeof init.body === 'string') {
    // Preserve the exact bytes that were bound to the challenge.
    patchSchema.parse(JSON.parse(init.body))
    request = { kind: 'proposal', proof: headers.get('X-Proof'), data: init.body }
  } else if (path.startsWith('/api/status/')) {
    request = { kind: 'status', id: path.slice('/api/status/'.length) }
  } else throw new Error('Unbekannter Vorgang')
  init.signal?.throwIfAborted()
  const [status, body, retry] = await invoke<[number, string, string | null]>('inbox_request', { request, secret })
  init.signal?.throwIfAborted()
  return new Response(body || null, { status, headers: retry ? { 'Retry-After': retry } : {} })
}
