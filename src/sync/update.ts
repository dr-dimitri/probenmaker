import { localId } from '../localId'
import { acquire, readPool, release, writePool } from '../storage'
import { checkTask } from '../tasks/transfer'
import { applyRelease, recheck } from './accept'
import { filename, maxFile, verifyFile, verifyManifest, type Keys, type Reference } from './manifest'
import publicKeys from './public-keys.json' with { type: 'json' }
import type { PoolState } from './state'
import type { Release } from './contract'

export interface Source {
  root: string
  keys: Keys
  fetch: typeof fetch
}

const publicRoot = 'https://raw.githubusercontent.com/dr-dimitri/probenmaker-pool/main/'

export function configuredSource(): Source | undefined {
  if (!crypto.subtle) return
  const root = import.meta.env.VITE_POOL_ROOT || publicRoot
  try {
    const config = import.meta.env.VITE_POOL_KEYS
    const keys = config === undefined ? publicKeys : JSON.parse(config)
    if (!keys || typeof keys !== 'object' || Array.isArray(keys) || !Object.keys(keys).length) return
    return { keys, root, fetch: globalThis.fetch.bind(globalThis) }
  }
  catch { return }
}

export async function bounded(response: Response, limit: number) {
  if (!response.ok || !response.body || Number(response.headers.get('Content-Length')) > limit) {
    await response.body?.cancel()
    throw new Error('Daten nicht verfügbar')
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.length
    if (length > limit) {
      await reader.cancel()
      throw new Error('Datei zu groß')
    }
    chunks.push(value)
  }
  const result = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length }
  return result
}

export class Backoff extends Error {
  constructor(readonly ms: number) { super('Später erneut versuchen') }
}

// A download plan is scoped to the committed revision and ETag, never to the
// local edits. These are read again when applying it under the write lock.
export async function downloadUpdate(source: Source, before: PoolState, signal: AbortSignal) {
  const { revision, etag } = before.meta
  const request = async (path: string, tag?: string) => {
    const response = await source.fetch(source.root + path, { cache: 'no-store', credentials: 'omit',
      redirect: 'error', referrerPolicy: 'no-referrer', signal, headers: tag ? { 'If-None-Match': tag } : {} })
    if (response.status === 429 || response.status >= 500) {
      const hint = response.headers.get('Retry-After')
      const seconds = Number(hint)
      throw new Backoff(hint && !Number.isFinite(seconds) ? Date.parse(hint) - Date.now() : seconds * 1000)
    }
    return response
  }
  const response = await request('manifest.json', etag)
  if (response.status === 304 && etag) return { deliveries: [], etag }
  const raw = await bounded(response, 64 * 1024)
  const manifest = await verifyManifest(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)), source.keys)
  const next = response.headers.get('ETag') ?? undefined
  if (manifest.revision < revision) throw new Error('Veraltete Lieferung')
  const deliveries: Release[] = []
  if (manifest.revision === revision) return { deliveries, etag: next }
  let total = 0
  async function load(ref: Reference, full: boolean) {
    const data = await bounded(await request(filename(ref)), full ? maxFile : maxFile - total)
    total += data.length
    const release = verifyFile(data, ref, full)
    for (const task of release.tasks) await checkTask(task)
    deliveries.push(release)
  }
  try {
    const refs = manifest.deltas.filter(ref => ref.revision > revision)
    if (refs.length !== manifest.revision - revision || refs.some((ref, i) => ref.revision !== revision + i + 1)) {
      throw new Error('Lücke')
    }
    for (const ref of refs) await load(ref, false)
    const preview = structuredClone(before)
    for (const delivery of deliveries) applyRelease(preview, delivery)
  } catch (reason) {
    if (signal.aborted || reason instanceof Backoff && reason.ms > 0) throw reason
    deliveries.length = 0
    await load(manifest.full, true)
  }
  return { deliveries, etag: next }
}

export function commitUpdate(state: PoolState, before: PoolState, update: Awaited<ReturnType<typeof downloadUpdate>>) {
  if (state.meta.revision !== before.meta.revision || state.meta.etag !== before.meta.etag) return
  for (const item of update.deliveries) applyRelease(state, item)
  recheck(state)
  state.meta.etag = update.etag
  state.meta.checked = Date.now()
}

export const maxInterval = 5 * 60_000
export function retryDelay(attempt: number, hint = 0) {
  return Math.min(maxInterval, Math.max(hint || 0, (1 + Math.random()) * 2000 * 2 ** Math.min(attempt, 7)))
}

export function watchUpdates(source = configuredSource()) {
  let stopped = false, running = false, attempts = 0, earliest = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let controller: AbortController | undefined
  const owner = localId()
  async function run() {
    if (stopped || running || !source) return
    clearTimeout(timer)
    if (Date.now() < earliest) {
      timer = setTimeout(run, Math.min(earliest - Date.now(), maxInterval))
      return
    }
    running = true
    let delay = maxInterval
    let locked = false
    controller = new AbortController()
    const timeout = setTimeout(() => controller?.abort(), 30_000)
    try {
      locked = await acquire('update', owner, 45_000)
      if (!locked) { delay = 46_000; return }
      const before = await readPool()
      const update = await downloadUpdate(source, before, controller.signal)
      if (!stopped && !controller.signal.aborted) await writePool(state => commitUpdate(state, before, update))
      attempts = 0
    } catch (reason) {
      delay = retryDelay(attempts++, reason instanceof Backoff ? reason.ms : 0)
      earliest = Date.now() + delay
    } finally {
      clearTimeout(timeout)
      if (locked) await release('update', owner).catch(() => undefined)
      running = false
      if (!stopped) timer = setTimeout(run, delay)
    }
  }
  function wake() { if (document.visibilityState === 'visible') void run() }
  void writePool(recheck).catch(() => undefined)
  // The connectivity hint can remain false on a working intranet. Defer the
  // initial request, but keep a timer even if the online event never arrives.
  if (navigator.onLine) void run()
  else if (source) timer = setTimeout(run, maxInterval)
  window.addEventListener('online', run)
  document.addEventListener('visibilitychange', wake)
  return () => {
    stopped = true
    clearTimeout(timer)
    controller?.abort()
    window.removeEventListener('online', run)
    document.removeEventListener('visibilitychange', wake)
  }
}
