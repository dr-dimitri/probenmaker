import type { Probe } from '../probe'
import type { catalogFor, PoolState } from '../sync/state'

export interface SavedProbe {
  id: number | string
  updatedAt: number
  probe: Probe
  revision?: string
  searchText?: string
}

export class StaleProbeError extends Error {}
export class StorageCancelled extends Error {}

export interface ProbeStore {
  listProbes(): Promise<SavedProbe[]>
  // Without a previous record, save an independent copy. Never silently replace a stale one.
  saveProbe(probe: Probe, previous?: SavedProbe): Promise<SavedProbe>
  removeProbe(record: SavedProbe): Promise<void>
}

export interface PoolStore {
  readPool(): Promise<PoolState>
  // The change runs synchronously on a fresh snapshot and may be retried on contention.
  writePool<T>(change: (state: PoolState) => T): Promise<T>
  watchTasks(onLoaded: (catalog: ReturnType<typeof catalogFor>) => void, onError: () => void): () => void
  acquire(name: string, owner: string, ttl: number): Promise<boolean>
  release(name: string, owner: string): Promise<void>
}
