import { expect, it, vi } from 'vitest'
import { sign, advance, baseline } from '../../server/publication'
import { pool } from '../tasks/catalog'
import { bytes, curve, decode, filename } from './manifest'
import { digest, hash } from './contract'
import { commitUpdate, configuredSource, downloadUpdate, maxInterval, retryDelay, type Source } from './update'
import { edit, initialState } from './state'

async function setup(count = 3) {
  const keys = await crypto.subtle.generateKey(curve, true, ['sign', 'verify']) as CryptoKeyPair
  let state = baseline()
  const files = new Map<string, Uint8Array<ArrayBuffer>>()
  const deltas = []
  function add(data: typeof state.pool) {
    const ref = { digest: digest(bytes(data)), revision: data.revision }
    files.set(filename(ref), bytes(data))
    return ref
  }
  for (let i = 1; i <= count; i++) {
    const result = await advance(state, { kind: 'update', version: 1, tasks: [{ ...pool[0], title: 'T' + i, prompt: 'P' + i }], deleted: [] })
    deltas.push(add(result.delta))
    state = result.state
  }
  const full = add(state.pool)
  const manifest = await sign({ version: 1, revision: count, previous: count - 1, history: hash(''),
    key: 'test', full, deltas }, keys.privateKey)
  files.set('manifest.json', bytes(manifest))
  const requests: string[] = []
  const source: Source = { root: '', keys: { test: Buffer.from(await crypto.subtle.exportKey('spki', keys.publicKey)).toString('base64') },
    fetch: async (url, options) => {
      requests.push(String(url))
      if (new Headers(options?.headers).get('If-None-Match') === '"latest"') return new Response(null, { status: 304 })
      const file = files.get(String(url))
      return new Response(file, { status: file ? 200 : 404, headers: { ETag: '"latest"' } })
    } }
  return { files, requests, source, full: filename(full), deltas: deltas.map(filename) }
}

const signal = new AbortController().signal

it('verwendet den öffentlichen Prüfschlüssel und respektiert einen ausgeschalteten Abruf', async () => {
  try {
    vi.stubEnv('VITE_POOL_KEYS', undefined)
    vi.stubEnv('VITE_POOL_ROOT', undefined)
    const source = configuredSource()!
    expect(source.root).toBe('https://raw.githubusercontent.com/dr-dimitri/probenmaker-pool/main/')
    expect(Object.keys(source.keys).length).toBeGreaterThan(0)
    for (const encoded of Object.values(source.keys)) {
      const key = await crypto.subtle.importKey('spki', decode(encoded), curve, false, ['verify'])
      expect(key.type).toBe('public')
    }
    for (const config of ['{}', '', 'null', '[]', 'invalid']) {
      vi.stubEnv('VITE_POOL_KEYS', config)
      expect(configuredSource()).toBeUndefined()
    }
  } finally { vi.unstubAllEnvs() }
})

it('liest nur fehlende Dateien und gleicht mit dem aktuellen Tabstand ab', async () => {
  const { requests, source, deltas } = await setup(1)
  const before = initialState(), current = initialState()
  const update = await downloadUpdate(source, before, signal)
  const entry = current.entries.get(pool[0].id)!
  edit(entry, { ...pool[0], prompt: 'Änderung im zweiten Tab' })
  commitUpdate(current, before, update)
  expect(current.entries.get(entry.id)?.local).toMatchObject({ title: 'T1', prompt: 'Änderung im zweiten Tab' })
  expect(current.meta).toMatchObject({ revision: 1, etag: '"latest"' })
  expect((await downloadUpdate(source, current, signal)).deliveries).toEqual([])
  expect(requests).toEqual(['manifest.json', deltas[0], 'manifest.json'])
  const after = structuredClone(current)
  commitUpdate(current, before, { deliveries: [], etag: 'alt' })
  expect(current).toEqual(after)
})

it('fällt bei beschädigter Kette zurück und kann nach einer Störung aufholen', async () => {
  const { files, source, full, deltas } = await setup()
  const state = initialState(), old = structuredClone(state)
  const good = files.get(full)!
  files.set(deltas[1], files.get(deltas[2])!)
  files.delete(full)
  await expect(downloadUpdate(source, state, signal)).rejects.toThrow()
  expect(state).toEqual(old)
  files.set(full, good)
  const update = await downloadUpdate(source, state, signal)
  expect(update.deliveries.map(item => item.previous)).toEqual([null])
  commitUpdate(state, old, update)
  expect(state.meta.revision).toBe(3)
  expect(state.entries.get(pool[0].id)?.central?.prompt).toBe('P3')
})

it('achtet auf Wartezeiten und begrenzt Wiederholungsabstände', async () => {
  const { source } = await setup(1)
  for (const status of [429, 503]) {
    source.fetch = vi.fn(async () => new Response(null, { status, headers: { 'Retry-After': '60' } }))
    await expect(downloadUpdate(source, initialState(), signal)).rejects.toMatchObject({ ms: 60_000 })
    expect(source.fetch).toHaveBeenCalledTimes(1)
  }
  expect(retryDelay(1, 60_000)).toBe(60_000)
  const jitter = vi.spyOn(Math, 'random')
  try {
    jitter.mockReturnValue(0)
    expect(retryDelay(100)).toBe(256_000)
    jitter.mockReturnValue(.999)
    expect(retryDelay(100)).toBe(maxInterval)
  } finally { jitter.mockRestore() }
})
