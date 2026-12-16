import { expect, it } from 'vitest'
import { mkdtemp, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pool } from '../tasks/catalog'
import { publish } from '../../server/publication'
import { curve, filename, verifyFile, verifyManifest } from './manifest'
import { applyRelease } from './accept'
import { edit, initialState } from './state'
import { propose } from './patch'

async function signing(id: string) {
  const pair = await crypto.subtle.generateKey(curve, true, ['sign', 'verify']) as CryptoKeyPair
  return { id, key: pair.privateKey, public: Buffer.from(await crypto.subtle.exportKey('spki', pair.publicKey)).toString('base64') }
}

it('veröffentlicht nur vollständige Stände, holt nach und erlaubt einen Schlüsselwechsel', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pool-'))
  const first = await signing('first'), next = await signing('next')
  const keys = { first: first.public, next: next.public }
  const state = initialState(), row = state.entries.get(pool[0].id)!
  edit(row, { ...pool[0], prompt: 'B' })
  const { patch } = propose(row, 0, ['prompt'])
  const journal: unknown[] = [{ version: 1, kind: 'approval', patch, paths: ['prompt'] }]
  const read = async () => JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'))
  await publish(dir, journal, keys, first)
  const one = await read()
  journal.push({ kind: 'update', version: 1, tasks: [{ ...pool[0], prompt: 'D' }], deleted: [pool[1].id] })
  await expect(publish(dir, journal, keys, next, () => { throw new Error('Abbruch') })).rejects.toThrow()
  expect(await read()).toEqual(one)
  const result = await publish(dir, journal, keys, next)
  const head = await verifyManifest(await read(), keys)
  expect(head.revision).toBe(2)
  await expect(verifyManifest(await read(), { first: first.public })).rejects.toThrow()
  await expect(verifyManifest({ ...one, history: '0'.repeat(64) }, keys)).rejects.toThrow()
  const file = await readFile(join(dir, filename(head.full)))
  const full = verifyFile(file, head.full, true)
  expect(full.receipts[0].proposalId).toBe(patch.proposalId)
  expect(full).toEqual(result.pool)
  const client = initialState()
  for (const ref of head.deltas) applyRelease(client, verifyFile(await readFile(join(dir, filename(ref))), ref, false))
  expect(client.meta.order.map(id => client.entries.get(id)?.central)).toEqual(full.tasks)
  file[0] ^= 1
  expect(() => verifyFile(file, head.full, true)).toThrow()
  const files = await readdir(dir)
  await publish(dir, journal, keys, next)
  expect(await readdir(dir)).toEqual(files)
  for (const tasks of [[pool[0], pool[0]], [{ ...pool[0], topicId: 'x' }], [{ ...pool[0], blocks: [
    { type: 'image', id: 'bild', alt: 'Defekt', heightMm: 30, data: 'data:image/png;base64,iVBORw0KGgo=' }] }]]) {
    await expect(publish(dir, [...journal, { kind: 'update', version: 1, tasks, deleted: [] }], keys, next)).rejects.toThrow()
  }
  await publish(dir, [...journal, { kind: 'update', version: 1, tasks: pool.slice(0, 2),
    restore: [pool[1].id], deleted: [] }], keys, next)
  expect((await read()).revision).toBe(3)
})

it('lässt die Redaktion vor der ersten Freigabe starten und verhindert Lücken im Journal', async () => {
  const { editorialState } = await import('../../server/journal')
  const { writeFile } = await import('node:fs/promises')
  const directory = await mkdtemp(join(tmpdir(), 'journal-'))
  await writeFile(join(directory, '.gitkeep'), '')
  expect((await editorialState(directory)).pool.revision).toBe(0)
  const change = JSON.stringify({ version: 1, kind: 'update', tasks: [{ ...pool[0], prompt: 'Geprüft' }], deleted: [] })
  await writeFile(join(directory, '00000002.json'), change)
  await expect(editorialState(directory)).rejects.toThrow()
  await writeFile(join(directory, '00000001.json'), change)
  const { pool: state } = await editorialState(directory)
  expect(state.revision).toBe(2)
  expect(state.tasks[0].prompt).toBe('Geprüft')
})
