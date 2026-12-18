import { mkdir, mkdtemp, readdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { verifyDecision } from '../../server/approval'
import { prepareNext } from '../../server/approved-commit'
import { publish } from '../../server/publication'
import { pool } from '../tasks/catalog'
import { hash, type Patch } from './contract'
import { curve, filename } from './manifest'
import { propose } from './patch'
import { edit, emptyEntry } from './state'

const initial = { version: 1, kind: 'update', tasks: [], deleted: [] }
const task = pool[0]
const row = { ...emptyEntry(task.id), central: task }
edit(row, { ...task, prompt: 'Rechne.', title: 'Neuer Titel' })
const { patch } = propose(row, 1, ['prompt', 'title'])

function approval(source: Patch) {
  const entry = { version: 1, kind: 'approval', patch: source, paths: source.changes.map(change => change.path) }
  const proof = {
    version: 1, actor: 87113560, issue: 7, comment: 123, proposalId: source.proposalId,
    revision: 2, digest: hash(entry), before: hash(source.create ? undefined : task), command: '/freigeben',
  }
  return { entry, proof }
}

it('bindet die persönliche Freigabe an genau den vollständigen Vorschlag und die Revision', () => {
  const { entry, proof } = approval(patch)
  verifyDecision(proof, entry, 2)
  for (const change of [
    { version: 2 }, { actor: 1 }, { issue: 0 }, { comment: 1.5 }, { revision: 3 },
    { proposalId: crypto.randomUUID() }, { command: '/freigeben ' }, { extra: 'x' },
    { digest: hash('falsch') }, { before: null },
  ]) expect(() => verifyDecision({ ...proof, ...change }, entry, 2)).toThrow()
  for (const changed of [
    initial, { ...entry, edited: task }, { ...entry, paths: ['prompt'] },
    { ...entry, paths: [...entry.paths].reverse() }, { ...entry, patch: { ...patch, changes: [] } },
  ]) expect(() => verifyDecision({ ...proof, digest: hash(changed) }, changed, 2)).toThrow()
})

async function fixture(source = patch) {
  const root = await mkdtemp(join(tmpdir(), 'freigabe-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const editorial = join(root, 'private'), output = join(root, 'pool'), stage = join(root, 'candidate')
  const approved = join(editorial, 'approved'), decisions = join(editorial, 'decisions')
  await mkdir(approved, { recursive: true })
  await mkdir(decisions)
  await mkdir(output)
  const pair = await crypto.subtle.generateKey(curve, true, ['sign', 'verify']) as CryptoKeyPair
  const keys = { test: Buffer.from(await crypto.subtle.exportKey('spki', pair.publicKey)).toString('base64') }
  await publish(output, [initial], keys, { id: 'test', key: pair.privateKey })
  const { entry, proof } = approval(source)
  const proofPath = join(decisions, '00000002.json')
  await writeFile(join(approved, '00000001.json'), JSON.stringify(initial))
  await writeFile(join(approved, '00000002.json'), JSON.stringify(entry))
  await writeFile(proofPath, JSON.stringify(proof))
  const run = () => prepareNext(editorial, output, stage, keys)
  return { output, stage, approved, decisions, proof, proofPath, run }
}

it('bereitet nur die nächste Revision vor und lässt spätere und private Daten im Redaktionsprojekt', async () => {
  const { run, approved, stage } = await fixture()
  await writeFile(join(approved, '00000003.json'), JSON.stringify({ ...initial, deleted: [pool[1].id] }))
  await run()
  expect((await readdir(stage)).sort()).toEqual(['delta.json', 'full.json', 'revision.json'])
  const delta = JSON.parse(await readFile(join(stage, 'delta.json'), 'utf8'))
  expect(delta).toMatchObject({ revision: 2, deleted: [], tasks: [{ id: task.id, title: 'Neuer Titel' }] })
  expect(delta.receipts).toHaveLength(2)
  const full = JSON.parse(await readFile(join(stage, 'full.json'), 'utf8'))
  expect(full.tasks).toHaveLength(pool.length)
  expect(JSON.stringify(full)).not.toContain('/freigeben')
})

it('akzeptiert für eine neue Aufgabe den Hash einer fehlenden Vorgängeraufgabe', async () => {
  const own = emptyEntry('selbst')
  edit(own, { ...task, id: own.id })
  const { patch } = propose(own, 1, Object.keys(own.edits))
  const { run, stage } = await fixture(patch)
  await run()
  const delta = JSON.parse(await readFile(join(stage, 'delta.json'), 'utf8'))
  expect(delta.tasks).toEqual([{ ...task, id: own.id }])
})

it('verlangt eine passende Vorschau, die unveränderte Historie und den signierten Ausgangsstand', async () => {
  const { run, approved, stage, output, proof, proofPath } = await fixture()
  await writeFile(proofPath, JSON.stringify({ ...proof, before: hash(undefined) }))
  await expect(run()).rejects.toThrow('Poolstand')
  await writeFile(proofPath, JSON.stringify(proof))
  await writeFile(join(approved, '00000001.json'), JSON.stringify({ ...initial, restore: [] }))
  await expect(run()).rejects.toThrow('Veränderte Historie')
  const path = join(output, 'manifest.json')
  const header = JSON.parse(await readFile(path, 'utf8'))
  await writeFile(join(output, filename(header.full)), '{}')
  await expect(run()).rejects.toThrow('Prüfsumme')
  await writeFile(path, JSON.stringify({ ...header, history: hash('falsch') }))
  await expect(run()).rejects.toThrow('Signatur')
  await expect(readdir(stage)).rejects.toMatchObject({ code: 'ENOENT' })
})

it('verlangt einen eigenen Beleg und folgt weder verlinkten Belegen noch Ordnern', async () => {
  const { run, decisions, proofPath, stage } = await fixture()
  await rename(proofPath, proofPath + '-original')
  await expect(run()).rejects.toMatchObject({ code: 'ENOENT' })
  await symlink(proofPath + '-original', proofPath)
  await expect(run()).rejects.toThrow('Ungültige Datei')
  await rename(decisions, decisions + '-original')
  await symlink(decisions + '-original', decisions, 'dir')
  await expect(run()).rejects.toThrow('Ungültiger Ordner')
  await expect(readdir(stage)).rejects.toMatchObject({ code: 'ENOENT' })
})
