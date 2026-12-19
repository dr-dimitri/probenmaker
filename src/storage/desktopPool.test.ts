import { invoke } from '@tauri-apps/api/core'
import { expect, it, vi } from 'vitest'
import { createDesktopPool, getSetting, setSetting } from './desktopPool'
import { poolStoreTests } from './storeTests'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))

// Rust tests exercise the real database. Here independent clients share a simulated IPC boundary.
function connect() {
  let generation = 0
  let snapshot: unknown = null
  const leases = new Map()
  const settings = new Map()
  vi.mocked(invoke).mockImplementation(async (command, args) => {
    const input = args as Record<string, unknown>
    switch (command) {
      case 'read_pool':
        return [generation, input.since === generation ? null : snapshot]
      case 'write_pool':
        if (input.generation !== generation) return false
        snapshot = input.data
        generation++
        return true
      case 'acquire_lease':
        if (leases.has(input.name)) return false
        leases.set(input.name, input.owner)
        return true
      case 'release_lease':
        if (leases.get(input.name) === input.owner) leases.delete(input.name)
        return
      case 'get_setting':
        return settings.get(input.key) ?? null
      case 'set_setting':
        settings.set(input.key, input.value)
        return
      default:
        throw new Error(command)
    }
  })
  return createDesktopPool()
}

poolStoreTests(connect)

it('liest nach einem konkurrierenden Schreibvorgang die neueste Fassung ein', async () => {
  const first = connect()
  const second = createDesktopPool()
  const saw = await Promise.all([first, second].map(store =>
    store.writePool(state => state.meta.checked = (state.meta.checked ?? 0) + 1)))
  expect(saw.sort()).toEqual([1, 2])
  expect((await first.readPool()).meta.checked).toBe(2)
})

it('beendet die Beobachtung auch bei ausstehendem Lesezugriff', async () => {
  const store = connect()
  const loaded = vi.fn()
  const failed = vi.fn()
  const stop = store.watchTasks(loaded, failed)
  stop()
  await store.writePool(state => { state.meta.checked = 1 })
  expect(loaded).not.toHaveBeenCalled()
  expect(failed).not.toHaveBeenCalled()
})

it('überschreibt einen unlesbaren Stand nicht mit dem mitgelieferten Aufgabenpool', async () => {
  const store = connect()
  const change = vi.fn()
  vi.mocked(invoke).mockResolvedValueOnce([7, '{'])
  await expect(store.writePool(change)).rejects.toThrow()
  expect(change).not.toHaveBeenCalled()
})

it('kann eine lokale Einstellung lesen und wieder entfernen', async () => {
  connect()
  await setSetting('library', 'Schuljahr')
  expect(await getSetting('library')).toBe('Schuljahr')
  await setSetting('library', null)
  expect(await getSetting('library')).toBeNull()
})
