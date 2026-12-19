import { invoke } from '@tauri-apps/api/core'
import { readCollection } from '../collection'
import { backup, filename, readBackup } from '../files'
import type { Probe } from '../probe'
import { getSetting, setSetting } from './desktopPool'
import { StaleProbeError, StorageCancelled, type ProbeStore, type SavedProbe } from './contracts'

interface FileInfo {
  path: string
  updatedAt: number
  revision: string
}

interface Folder {
  root: string
  paths: string[]
  grantWarning?: boolean
  missing: boolean
}

export interface LibraryState {
  root: string
  missing: boolean
  unreadable: string[]
  warning?: boolean
}

export const libraryState: LibraryState = { root: '', missing: false, unreadable: [] }

async function command<T>(name: string, args?: Record<string, unknown>) {
  try {
    return await invoke<T>(name, args)
  } catch (reason) {
    if (reason === 'cancelled') throw new StorageCancelled()
    if (reason === 'stale') throw new StaleProbeError()
    throw reason
  }
}

export function basename(path: string) {
  return path.split(/[\\/]/).pop()!
}

function record({ path, revision, updatedAt }: FileInfo, probe: Probe): SavedProbe {
  return { id: path, revision, updatedAt, probe }
}

function fileData(path: string) {
  return command<FileInfo & { data: string }>('read_document', { path })
}

export async function openDocument(path: string) {
  const file = await fileData(path)
  return record(file, await readBackup(new Blob([file.data])))
}

export function selectDocuments(multiple: boolean) {
  return command<string[]>('choose_files', { multiple })
}

export function chooseFolder() {
  return command<string | null>('choose_folder')
}

function fileName(probe: Probe) {
  return filename(probe.title, '.probenmaker')
}

async function encoded(probe: Probe) {
  const { file } = backup(probe)
  // Never replace a working document with a version we could not open again.
  await readBackup(file)
  return file.text()
}

export async function importDocuments(paths: string[]) {
  const results: string[] = []
  for (const path of paths) {
    try {
      const file = await fileData(path)
      for (const { name, probe } of await readCollection(new Blob([file.data]))) {
        if (!probe) {
          results.push(name + ' · Ungültige Probe')
          continue
        }
        try {
          const saved = await command<FileInfo>('import_document', {
            name: fileName(probe), data: await encoded(probe),
          })
          results.push(name + ' · Im Ordner als ' + basename(saved.path))
        } catch { results.push(name + ' · Speichern fehlgeschlagen') }
      }
    } catch { results.push(basename(path) + ' · Ungültige oder nicht lesbare Datei') }
  }
  return results
}

export function createDocumentStore(): ProbeStore {
  async function listProbes() {
    const { root, paths, missing, grantWarning } = await command<Folder>('list_files')
    const records: SavedProbe[] = []
    const unreadable: string[] = []
    const index = new Map<string, { revision: string; text: string }>()
    try {
      for (const [path, entry] of JSON.parse(await getSetting('index') ?? '[]')) {
        if (typeof entry?.text === 'string') index.set(path, entry)
      }
    } catch { index.clear() }
    for (const path of paths) {
      try {
        const saved = await openDocument(path)
        const { probe, revision } = saved
        if (index.get(path)?.revision !== revision) {
          const text = [probe.title, probe.subtitle, ...probe.sections.flatMap(s =>
            [s.title, s.area, s.task?.prompt])].filter(Boolean).join(' ').toLocaleLowerCase('de')
          index.set(path, { revision: revision!, text })
        }
        records.push({ ...saved, searchText: index.get(path)!.text })
      } catch { unreadable.push(path) }
    }
    let warning = grantWarning
    if (!missing) {
      const present = new Set(paths)
      for (const key of index.keys()) if (!present.has(key)) index.delete(key)
      try { await setSetting('index', JSON.stringify([...index])) }
      catch { warning = true }
    }
    Object.assign(libraryState, { root, missing, unreadable, warning })
    return records.sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async function saveProbe(probe: Probe, previous?: SavedProbe) {
    const info = await command<FileInfo>('write_document', {
      name: fileName(probe), path: previous?.id ?? null,
      revision: previous?.revision ?? null, data: await encoded(probe),
    })
    return record(info, probe)
  }

  async function removeProbe({ id, revision }: SavedProbe) {
    await command('delete_document', { path: id, revision })
  }

  return { listProbes, saveProbe, removeProbe }
}
