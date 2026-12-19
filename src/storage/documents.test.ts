import { beforeEach, expect, it, vi } from 'vitest'
import { backup } from '../files'
import { newExam } from '../probe'
import { StorageCancelled } from './contracts'
import { chooseFolder, createDocumentStore, importDocuments, libraryState, openDocument } from './documents'
import { probeStoreTests } from './storeTests'

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }))
vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('./desktopPool', () => ({
  getSetting: async (key: string) => settings.get(key) ?? null,
  setSetting: async (key: string, value: string) => settings.set(key, value),
}))

const settings = new Map<string, string>()
const files = new Map<string, { path: string; updatedAt: number; revision: string; data: string }>()
const root = '/Proben'
let clock = 0

function put(path: string, data: string) {
  const updatedAt = ++clock
  const revision = String(updatedAt)
  files.set(path, { path, updatedAt, revision, data })
  return { path, updatedAt, revision }
}

beforeEach(() => {
  files.clear()
  settings.clear()
  invoke.mockReset().mockImplementation(async (command, args) => {
    const file = files.get(args?.path)
    switch (command) {
      case 'list_files':
        return { root, missing: false, paths: [...files.keys()].filter(path => path.startsWith(root + '/')) }
      case 'read_document':
        if (!file) throw 'missing'
        return file
      case 'write_document':
        if (args.path === null) return put(root + '/' + args.name, args.data)
        if (!file || args.revision !== file.revision) throw 'stale'
        return put(file.path, args.data)
      case 'delete_document':
        if (!file || args.revision !== file.revision) throw 'stale'
        files.delete(file.path)
        return
      case 'import_document':
        return put(root + '/' + args.name, args.data)
      default:
        throw new Error('Unerwarteter Aufruf ' + command)
    }
  })
})

probeStoreTests(createDocumentStore)

it('behält nach Abbruch das Original und den bisherigen Ordner', async () => {
  const store = createDocumentStore()
  const saved = await store.saveProbe(newExam())
  invoke.mockRejectedValueOnce('cancelled')
  await expect(store.saveProbe({ ...saved.probe, title: 'Kopie' })).rejects.toBeInstanceOf(StorageCancelled)
  expect(files.size).toBe(1)
  await expect(openDocument(String(saved.id))).resolves.toEqual(saved)
  settings.set('folder', root)
  invoke.mockResolvedValueOnce(null)
  await expect(chooseFolder()).resolves.toBeNull()
  expect(settings.get('folder')).toBe(root)
})

it('prüft ungültige Daten vor dem Schreiben und meldet Schreibfehler', async () => {
  const store = createDocumentStore()
  const saved = await store.saveProbe(newExam())
  invoke.mockClear()
  await expect(store.saveProbe({ ...saved.probe, date: '2026-02-31' }, saved)).rejects.toThrow()
  expect(invoke).not.toHaveBeenCalled()
  invoke.mockRejectedValueOnce('no-space')
  await expect(store.saveProbe({ ...saved.probe, title: 'Änderung' }, saved)).rejects.toBe('no-space')
  await expect(openDocument(String(saved.id))).resolves.toEqual(saved)
})

it('behält den Index bei getrenntem Laufwerk und liest nach Wiederverbindung den Dateistand', async () => {
  const store = createDocumentStore()
  const saved = await store.saveProbe(newExam())
  await store.listProbes()
  const index = settings.get('index')
  expect(index).toContain(saved.id)
  invoke.mockResolvedValueOnce({ root, missing: true, paths: [] })
  await expect(store.listProbes()).resolves.toEqual([])
  expect(libraryState.missing).toBe(true)
  expect(settings.get('index')).toBe(index)
  files.delete(String(saved.id))
  put('/Proben/Neu.probenmaker', await backup({ ...newExam(), title: 'Andere Probe' }).file.text())
  put('/Proben/Kaputt.probenmaker', '{')
  const records = await store.listProbes()
  expect(records.map(row => row.probe.title)).toEqual(['Andere Probe'])
  expect(libraryState).toMatchObject({ root, missing: false, unreadable: ['/Proben/Kaputt.probenmaker'] })
  expect(settings.get('index')).not.toContain(saved.id)
})

it('baut einen beschädigten Suchindex aus den Dateien neu auf', async () => {
  const store = createDocumentStore()
  const saved = await store.saveProbe({ ...newExam(), title: 'Übung für Äpfel' })
  for (const damaged of ['{', JSON.stringify([[saved.id, { revision: saved.revision, text: 42 }]])]) {
    settings.set('index', damaged)
    const [item] = await store.listProbes()
    expect(item.searchText).toContain('übung für äpfel')
    expect(settings.get('index')).toContain('übung für äpfel')
  }
})

it('importiert gültige Einzeldateien und Sammlungseinträge trotz fehlerhafter Nachbarn', async () => {
  const first = { ...newExam(), title: 'Äpfel' }
  const second = { ...newExam(), title: 'Birnen' }
  const valid = JSON.parse(await backup(first).file.text())
  const invalid = { ...valid, probe: { ...first, title: 'Unbekannt', subjectId: 'fehlt' } }
  put('/Archiv/Sammlung.json', JSON.stringify({
    format: 'probenmaker-sammlung', version: 1, probes: [invalid, valid],
  }))
  put('/Archiv/Birnen.probenmaker.json', await backup(second).file.text())
  const report = await importDocuments(['C:\\Import\\Fehlt.json', ...files.keys()])
  expect(report).toEqual([
    'Fehlt.json · Ungültige oder nicht lesbare Datei',
    'Unbekannt · Ungültige Probe',
    'Äpfel · Im Ordner als Äpfel.probenmaker',
    'Birnen · Im Ordner als Birnen.probenmaker',
  ])
  expect((await createDocumentStore().listProbes()).map(row => row.probe)).toEqual([second, first])
})
