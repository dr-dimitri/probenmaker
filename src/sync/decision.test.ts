import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { decide } from '../../server/inbox/decision'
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

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'entscheidung-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const directory = join(root, 'approved'), output = join(root, 'pool')
  await mkdir(directory)
  await mkdir(output)
  const pair = await crypto.subtle.generateKey(curve, true, ['sign', 'verify']) as CryptoKeyPair
  const keys = { test: Buffer.from(await crypto.subtle.exportKey('spki', pair.publicKey)).toString('base64') }
  const send = (journal: unknown[]) => publish(output, journal, keys, { id: 'test', key: pair.privateKey })
  const put = (revision: number, entry: unknown) =>
    writeFile(join(directory, String(revision).padStart(8, '0') + '.json'), JSON.stringify(entry))
  const run = (action: 'approve' | 'reject', input: Patch = patch, before = hash(task)) =>
    decide(directory, output, input, before, action, keys)
  await put(1, initial)
  await send([initial])
  return { directory, output, run, put, send }
}

it('bereitet eine vollständige neue Aufgabe vor und wiederholt beide Push-Schritte ohne zweite Freigabe', async () => {
  const { directory, run, put, send } = await fixture()
  const own = emptyEntry('selbst')
  edit(own, { ...task, id: own.id })
  const { patch } = propose(own, 1, Object.keys(own.edits))
  const approve = () => run('approve', patch, hash(undefined))
  expect(await approve()).toBe('publish')
  const entry = JSON.parse(await readFile(join(directory, '00000002.json'), 'utf8'))
  expect(entry).toEqual({ version: 1, kind: 'approval', patch, paths: patch.changes.map(item => item.path) })
  expect(await approve()).toBe('publish')
  expect(await readdir(directory)).toHaveLength(2)
  await expect(run('reject', patch)).rejects.toThrow('bereits freigegeben')
  const released = await send([initial, entry])
  expect(released.pool.receipts).toHaveLength(patch.changes.length)
  expect(await approve()).toBe('published')
  const later = { ...initial, deleted: [own.id] }
  await put(3, later)
  await send([initial, entry, later])
  expect(await approve()).toBe('published')
  await expect(run('reject', patch)).rejects.toThrow('bereits freigegeben')
  await expect(run('approve', { ...patch, baseRevision: 0 })).rejects.toThrow('Abweichende Freigabe')
})

it('lehnt ohne Änderungen ab und übernimmt bei Konflikten keine Teilmenge', async () => {
  const { directory, output, run } = await fixture()
  const files = await readdir(output)
  await expect(run('approve', patch, hash(undefined))).rejects.toThrow('Vorschau')
  const conflict = structuredClone(patch)
  conflict.changes[0].baseHash = hash('Veraltet')
  await expect(run('approve', conflict)).rejects.toThrow('Auswahl')
  expect(await run('reject', conflict)).toBe('rejected')
  expect(await readdir(output)).toEqual(files)
  expect(await readdir(directory)).toEqual(['00000001.json'])
})

it('nimmt weder eine fremde offene Revision noch eine Teilfreigabe derselben ID mit', async () => {
  const { run, put, send, directory } = await fixture()
  await put(2, initial)
  await expect(run('approve')).rejects.toThrow('Redaktionsstand')
  const partial = { version: 1, kind: 'approval', patch, paths: ['prompt'] }
  await put(2, partial)
  await expect(run('approve')).rejects.toThrow('Redaktionsstand')
  await expect(run('reject')).rejects.toThrow('bereits freigegeben')
  await send([initial, partial])
  await expect(run('approve')).rejects.toThrow('Abweichende Freigabe')
  await expect(run('reject')).rejects.toThrow('bereits freigegeben')
  expect(await readdir(directory)).toHaveLength(2)
})

it('reiht unabhängige Freigaben ein und erkennt Wiederholungen vor und nach jedem Pool-Push', async () => {
  const { directory, output, run, send } = await fixture()
  const files = await readdir(output)
  const other = pool[1]
  const second = { ...emptyEntry(other.id), central: other }
  edit(second, { ...other, title: 'Eine weitere Aufgabe' })
  const next = propose(second, 1, ['title']).patch
  const approveNext = () => run('approve', next, hash(other))
  expect(await run('approve')).toBe('publish')
  expect(await approveNext()).toBe('publish')
  expect(await run('approve')).toBe('publish')
  expect(await approveNext()).toBe('publish')
  expect(await readdir(output)).toEqual(files)
  await expect(run('approve', patch, hash(other))).rejects.toThrow('Vorschau')
  await expect(run('approve', { ...patch, baseRevision: 0 })).rejects.toThrow('Abweichende Freigabe')
  await expect(run('reject', next)).rejects.toThrow('bereits freigegeben')
  const firstEntry = JSON.parse(await readFile(join(directory, '00000002.json'), 'utf8'))
  const secondEntry = JSON.parse(await readFile(join(directory, '00000003.json'), 'utf8'))
  await send([initial, firstEntry])
  expect(await run('approve')).toBe('published')
  expect(await approveNext()).toBe('publish')
  await send([initial, firstEntry, secondEntry])
  expect(await run('approve')).toBe('published')
  expect(await approveNext()).toBe('published')
  expect(await readdir(directory)).toHaveLength(3)
})

it('sperrt veraltete Vorschauen auch bei Änderungen anderer Felder derselben Aufgabe', async () => {
  const { directory, run } = await fixture()
  const different = { ...emptyEntry(task.id), central: task }
  edit(different, { ...task, points: task.points + 1 })
  const next = propose(different, 1, ['points']).patch
  expect(await run('approve')).toBe('publish')
  await expect(run('approve', next)).rejects.toThrow('Vorschau')
  await expect(run('approve', next, hash(row.local))).rejects.toThrow('Vorschau')
  expect(await run('reject', next)).toBe('rejected')
  expect(await readdir(directory)).toHaveLength(2)
})

it('prüft bei Wiederholung auch alle späteren wartenden Einträge', async () => {
  const { directory, run, put } = await fixture()
  expect(await run('approve')).toBe('publish')
  const other = pool[1]
  const second = { ...emptyEntry(other.id), central: other }
  edit(second, { ...other, title: 'Vorgeschlagener Titel' })
  const next = propose(second, 1, ['title']).patch
  await put(3, { version: 1, kind: 'approval', patch: next, paths: ['title'],
    edited: { ...other, title: 'Abweichender Titel' } })
  await expect(run('approve')).rejects.toThrow('Redaktionsstand')
  await put(3, initial)
  await expect(run('approve')).rejects.toThrow('Redaktionsstand')
  expect(await readdir(directory)).toHaveLength(3)
})

it('prüft Historie, öffentlichen Datenstand und Signatur vor jeder Entscheidung', async () => {
  const { directory, output, put, run } = await fixture()
  await put(1, { ...initial, restore: [] })
  await expect(run('approve')).rejects.toThrow('Veränderte Historie')
  await expect(run('reject')).rejects.toThrow('Veränderte Historie')
  await put(1, initial)
  const path = join(output, 'manifest.json')
  const head = JSON.parse(await readFile(path, 'utf8'))
  await writeFile(join(output, filename(head.full)), '{}')
  await expect(run('approve')).rejects.toThrow('Prüfsumme')
  await writeFile(path, JSON.stringify({ ...head, history: hash('geändert') }))
  await expect(run('reject')).rejects.toThrow('Signatur')
  expect(await readdir(directory)).toEqual(['00000001.json'])
})
