import { expect, it } from 'vitest'
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { seal } from '../../scripts/sign-pool.mjs'
import { publish } from '../../server/publication'
import { curve, filename, verifyFile, verifyManifest } from './manifest'
import { pool } from '../tasks/catalog'

it('prüft Übergabe und Signatur auf getrennten Ständen ohne produktive Schlüssel', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'signatur-'))
  const base = join(directory, 'manifest.json')
  const pair = await crypto.subtle.generateKey(curve, true, ['sign', 'verify'])
  const encode = async (format, key) => Buffer.from(await crypto.subtle.exportKey(format, key)).toString('base64')
  const secret = await encode('pkcs8', pair.privateKey)
  const keys = { test: await encode('spki', pair.publicKey) }
  const first = { version: 1, kind: 'update', tasks: [], deleted: [] }
  const second = { ...first, tasks: [{ ...pool[0], prompt: 'Geprüfter Auftrag' }] }
  await publish(directory, [first], keys, { id: 'test', key: pair.privateKey })
  const stage = join(directory, 'candidate')
  const prepare = changes => publish(directory, changes, keys, { stage })
  await prepare([first])
  expect(await readdir(directory)).not.toContain('candidate')
  await expect(prepare([first, second, second])).rejects.toThrow('eigene Freigabe')
  const expected = await prepare([first, second])
  const before = await readFile(base)
  const output = join(directory, 'sealed')
  await seal(base, stage, output, keys, 'test', secret)
  const signed = JSON.parse(await readFile(join(output, 'manifest.json')))
  const head = await verifyManifest(signed, keys)
  expect(head.revision).toBe(2)
  const delta = head.deltas.at(-1)
  expect(verifyFile(await readFile(join(output, filename(delta))), delta, false).tasks).toEqual(second.tasks)
  expect(verifyFile(await readFile(join(output, filename(head.full))), head.full, true)).toEqual(expected.pool)
  expect(await readdir(output)).toHaveLength(3)
  expect(await readFile(base)).toEqual(before)
  const fail = name => seal(base, stage, join(directory, name), keys, 'test', secret)
  await writeFile(base, JSON.stringify(signed))
  await expect(fail('stale')).rejects.toThrow('Ausgangsstand')
  await writeFile(base, JSON.stringify({ ...signed, history: '0'.repeat(64) }))
  await expect(fail('invalid')).rejects.toThrow('Ausgangssignatur')
  await writeFile(base, before)
  await writeFile(join(stage, 'full.json'), '{}')
  await expect(fail('modified')).rejects.toThrow('verändert')
  await writeFile(join(stage, 'extra.json'), '{}')
  await expect(fail('extra')).rejects.toThrow('Übergabe')
})
