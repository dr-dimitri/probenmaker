import { desktopInbox } from './desktopInbox'
import { z } from 'zod'
import { localId } from '../localId'
import { acquire, readPool, release, writePool } from '../storage'
import { digest, hash } from './contract'
import { storeProposal } from './patch'
import type { PoolState, Proposal } from './state'
import { retryDelay } from './update'
import { inbox } from './inbox'
import { solve } from './proof'

const desktop = import.meta.env.MODE === 'desktop'
// A website's challenge and custom API origin do not belong to the local WebView.
export const siteKey = desktop ? '' : import.meta.env.VITE_TURNSTILE_SITE_KEY
const configured = import.meta.env.VITE_INBOX_ORIGIN
const remote = desktop && configured !== '' ? inbox : configured ?? inbox
const endpoint = siteKey ? '' : remote
function send(url: string, init: RequestInit) {
  return desktop ? desktopInbox(url, init) : fetch(url, init)
}
export const canSend = Boolean(siteKey || remote)
const options = { cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' } as const
const response = z.strictObject({ id: z.uuidv4(), state: z.enum(['waiting', 'review', 'merged', 'rejected']) })
export interface Delivery {
  state: z.infer<typeof response>['state'] | 'challenge'
  secret: string
  next: number
  attempts: number
  remote?: string
}

export function label(proposal: Proposal) {
  if (proposal.accepted.length === proposal.patch.changes.length) {
    return proposal.accepted.some(item => item.resultHash !== item.submittedHash) ? 'Redaktionell geändert' : 'Übernommen'
  }
  if (proposal.accepted.length) return 'Teilweise übernommen'
  switch (proposal.delivery?.state) {
    case 'challenge': return 'Versand ausstehend · Spamschutz prüfen'
    case 'waiting': return proposal.delivery.remote ? 'Privat eingegangen · Abholung ausstehend' : 'Eingang noch nicht bestätigt'
    case 'review': return 'In Prüfung bei der Redaktion'
    case 'merged': return 'Freigegeben · Bestätigung im Aufgabenpool ausstehend'
    case 'rejected': return proposal.delivery.remote ? 'Abgelehnt' : 'Versand fehlgeschlagen'
    default: return 'Lokal gespeichert'
  }
}

export function authorizedProposal(state: PoolState, proposal: Proposal) {
  return [...state.proposals.values()].find(previous => previous.delivery &&
    previous.patch.taskId === proposal.patch.taskId && hash(previous.edits) === hash(proposal.edits) &&
    hash(previous.patch.changes) === hash(proposal.patch.changes))
}

export function authorize(state: PoolState, proposal: Proposal) {
  const match = authorizedProposal(state, proposal)
  if (match) return match
  const delivery: Delivery = { state: 'challenge', next: 0, attempts: 0,
    secret: digest(crypto.getRandomValues(new Uint8Array(32))) }
  // The dialog may already have saved the same proposal for an offline export.
  const saved = storeProposal(state, { ...proposal })
  saved.delivery = delivery
  return saved
}

// Proofs never enter IndexedDB. A reload can follow receipts but cannot send
// another POST without a fresh, explicit verification.
const proofs = new Map<string, { token: string; until: number }>()

export async function requestProof(id: string, signal: AbortSignal) {
  const proposal = (await readPool()).proposals.get(id)
  if (!remote || siteKey || proposal?.delivery?.state !== 'challenge') throw new Error('Vorschlag nicht bereit')
  const payload = new TextEncoder().encode(JSON.stringify(proposal.patch))
  const result = await send(remote + '/api/challenge', { ...options, method: 'POST', signal,
    headers: { 'X-Status-Secret': proposal.delivery.secret, 'X-Patch-Digest': digest(payload) } })
  if (!result.ok) throw new Error('Prüfung nicht verfügbar')
  return solve((await result.json()).challenge, signal)
}

export async function confirmed(id: string, token: string) {
  proofs.set(id, { token, until: Date.now() + 270_000 })
  await writePool(state => {
    const delivery = state.proposals.get(id)?.delivery
    if (delivery?.state === 'challenge') {
      delivery.state = 'waiting'
      delivery.next = 0
    }
  })
  await follow(id)
  return (await readPool()).proposals.get(id)?.delivery
}

async function follow(id: string) {
  const owner = localId()
  const lock = 'send/' + id
  if (!await acquire(lock, owner, 35_000)) return
  try {
    const proposal = (await readPool()).proposals.get(id)
    if (!proposal?.delivery || proposal.accepted.length) return
    const delivery = proposal.delivery
    if (delivery.next > Date.now() || ['challenge', 'merged', 'rejected'].includes(delivery.state)) return
    const headers = { 'X-Status-Secret': delivery.secret }
    try {
      let result = await send(endpoint + '/api/status/' + id, { ...options, headers, signal: AbortSignal.timeout(10_000) })
      if (result.status === 404 && !delivery.remote) {
        const proof = proofs.get(id)
        if (!proof || proof.until <= Date.now()) {
          delivery.state = 'challenge'
        } else {
          result = await send(endpoint + '/api/proposals', { ...options, method: 'POST', signal: AbortSignal.timeout(15_000),
            headers: { ...headers, 'Content-Type': 'application/json', [siteKey ? 'X-Turnstile' : 'X-Proof']: proof.token },
            body: JSON.stringify(proposal.patch) })
          if (result.status === 403) delivery.state = 'challenge'
          if ([400, 409, 413].includes(result.status)) delivery.state = 'rejected'
        }
      }
      if (result.ok) {
        const row = response.parse(await result.json())
        delivery.remote = row.id
        delivery.state = row.state
        delivery.attempts = 0
        delivery.next = Date.now() + (siteKey && row.state === 'waiting' ? 15_000 : 300_000)
        proofs.delete(id)
      } else if (['challenge', 'rejected'].includes(delivery.state)) proofs.delete(id)
      else delivery.next = Date.now() + retryDelay(delivery.attempts++, Number(result.headers.get('Retry-After')) * 1000)
    } catch {
      delivery.next = Date.now() + retryDelay(delivery.attempts++)
    }
    await writePool(state => {
      const current = state.proposals.get(id)
      if (current?.delivery?.secret === delivery.secret) current.delivery = delivery
    })
  } finally { await release(lock, owner) }
}

export function watchDelivery() {
  if (!canSend) return
  let busy = false
  async function check() {
    if (busy) return
    busy = true
    try {
      const { proposals } = await readPool()
      for (const [id, item] of proposals) {
        if (item.delivery && !item.accepted.length && item.delivery.next <= Date.now() &&
          ['waiting', 'review'].includes(item.delivery.state)) await follow(id)
      }
    } catch { /* Retry after a storage or network failure. */ }
    finally { busy = false }
  }
  void check()
  const timer = setInterval(check, 15_000)
  window.addEventListener('online', check)
  return () => { clearInterval(timer); window.removeEventListener('online', check) }
}
