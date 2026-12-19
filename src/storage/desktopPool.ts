import { invoke } from '@tauri-apps/api/core'
import { catalogFor, initialState, type Entry, type Metadata, type PoolState, type Proposal } from '../sync/state'
import type { PoolStore } from './contracts'

export function getSetting(key: string) {
  return invoke<string | null>('get_setting', { key })
}

export function setSetting(key: string, value: string | null) {
  return invoke<void>('set_setting', { key, value })
}

// Private to this installation. The portable pool backup intentionally omits delivery secrets.
interface StoredPool {
  meta: Metadata
  entries: Entry[]
  proposals: Proposal[]
}

function encode(state: PoolState) {
  return JSON.stringify({
    meta: state.meta, entries: [...state.entries.values()], proposals: [...state.proposals.values()],
  } satisfies StoredPool)
}

function decode(data: string | null): PoolState {
  if (data === null) return initialState()
  const { meta, entries, proposals }: StoredPool = JSON.parse(data)
  return {
    meta,
    entries: new Map(entries.map(entry => [entry.id, entry])),
    proposals: new Map(proposals.map(item => [item.patch.proposalId, item])),
  }
}

function snapshot(since: number | null = null) {
  return invoke<[number, string | null]>('read_pool', { since })
}

export function createDesktopPool(): PoolStore {
  const listeners = new Set<() => void>()

  async function writePool<T>(change: (state: PoolState) => T) {
    // No database transaction spans an IPC call. Retry from a fresh snapshot after a competing commit.
    for (let attempt = 0; attempt < 8; attempt++) {
      const [generation, before] = await snapshot()
      const state = decode(before)
      const result = change(state)
      const data = encode(state)
      if (before === data) return result
      if (await invoke<boolean>('write_pool', { generation, data })) {
        for (const refresh of listeners) refresh()
        return result
      }
    }
    throw new Error('Der Aufgabenpool wird gerade bearbeitet. Bitte erneut versuchen.')
  }

  return {
    async readPool() { return decode((await snapshot())[1]) },
    writePool,
    acquire: (name, owner, ttl) => invoke<boolean>('acquire_lease', { name, owner, ttl }),
    release: (name, owner) => invoke<void>('release_lease', { name, owner }),
    watchTasks(onLoaded, onError) {
      let seen: number | null = null
      let request = 0
      let timer: ReturnType<typeof setTimeout>
      async function refresh() {
        clearTimeout(timer)
        const current = ++request
        try {
          const [generation, data] = await snapshot(seen)
          if (current !== request) return
          if (generation !== seen) {
            onLoaded(catalogFor(decode(data)))
            seen = generation
          }
        } catch {
          if (current !== request) return
          seen = null
          onError()
        }
        // Local writes signal immediately. Other windows only transfer data if the generation changed.
        if (current === request) timer = setTimeout(refresh, 5000)
      }
      listeners.add(refresh)
      void refresh()
      return () => { request++; listeners.delete(refresh); clearTimeout(timer) }
    },
  }
}
