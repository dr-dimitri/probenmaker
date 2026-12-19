import { backup, readBackup } from '../files'
import { withTitle, type Probe } from '../probe'
import type { SavedProbe } from './contracts'
import { getSetting, setSetting } from './desktopPool'
import { openDocument } from './documents'

export interface Snapshot {
  at: number
  probe: Probe
  path?: string
  revision?: string
}

// Serialize writes so a slow autosave cannot resurrect an explicitly discarded draft.
let pending = Promise.resolve()
function enqueue(change: () => Promise<void>) {
  const operation = pending.then(change)
  pending = operation.catch(() => {})
  return operation
}

export function autosave(probe?: Probe, record?: SavedProbe) {
  const data = probe ? JSON.stringify({
    probe, at: Date.now(), path: record?.id, revision: record?.revision,
  }) : null
  return enqueue(() => setSetting('recovery', data))
}

export async function recover() {
  const data = await getSetting('recovery')
  if (!data) return
  const snapshot: Snapshot = JSON.parse(data)
  snapshot.probe = await checked(snapshot.probe)
  let original: SavedProbe | undefined
  if (snapshot.path) {
    // A disconnected network drive must not prevent access to the local draft.
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const current = await Promise.race([
        openDocument(snapshot.path),
        new Promise<undefined>(resolve => { timer = setTimeout(() => resolve(undefined), 2500) }),
      ])
      if (current && current.revision === snapshot.revision) original = current
    } catch { /* The disconnected document remains recoverable as a copy. */ }
    finally { clearTimeout(timer) }
  }
  return { snapshot, original }
}

export async function checked(probe: Probe) {
  const verified = await readBackup(backup(withTitle(probe)).file)
  return { ...verified, title: probe.title }
}

export async function recent() {
  return JSON.parse(await getSetting('recent') ?? '[]') as string[]
}

export async function historyFor(path: string) {
  return JSON.parse(await getSetting('history:' + path) ?? '[]') as Snapshot[]
}

export function remember(path: string, previous?: SavedProbe) {
  return enqueue(async () => {
    const paths = (await recent()).filter(item => item !== path)
    await setSetting('recent', JSON.stringify([path, ...paths].slice(0, 20)))
    if (previous?.id !== path) return
    const entries = await historyFor(path)
    entries.unshift({ at: previous.updatedAt, probe: previous.probe })
    // Bound the number and total size even for image-heavy probes.
    const retained = []
    let size = 0
    for (const entry of entries.slice(0, 5)) {
      size += new Blob([JSON.stringify(entry)]).size
      if (size > 48 * 1024 * 1024) break
      retained.push(entry)
    }
    await setSetting('history:' + path, JSON.stringify(retained))
  })
}

export function moveHistory(path: string, to?: string) {
  return enqueue(async () => {
    const paths = (await recent()).filter(item => item !== path && item !== to)
    if (to) {
      paths.unshift(to)
      await setSetting('history:' + to, await getSetting('history:' + path))
    }
    await setSetting('recent', JSON.stringify(paths))
    await setSetting('history:' + path, null)
  })
}
