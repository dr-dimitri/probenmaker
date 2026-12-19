import { expect, it, vi } from 'vitest'
import { newExam } from '../probe'
import { propose } from '../sync/patch'
import { edit } from '../sync/state'
import { fillExample } from '../tasks/catalog'
import { StaleProbeError, type PoolStore, type ProbeStore } from './contracts'

// Each adapter supplies an empty store and, for native dialogs, a fresh destination per copy.
export function probeStoreTests(create: () => ProbeStore) {
  it('speichert vollständige Proben und lässt Kopien unabhängig bearbeiten', async () => {
    const store = create()
    const draft = fillExample(newExam())
    draft.sections[0].points = 0
    draft.sections[2].pageBreak = true
    const saved = await store.saveProbe(draft)
    const copy = await store.saveProbe({ ...draft, title: 'Kopie' })
    expect(copy.id).not.toEqual(saved.id)
    const records = await store.listProbes()
    expect(records).toHaveLength(2)
    expect(records.find(item => item.id === saved.id)?.probe).toEqual(draft)
    await store.removeProbe(copy)
    expect((await store.listProbes()).map(item => item.id)).toEqual([saved.id])
  })

  it('verhindert das Überschreiben und Löschen mit veraltetem Stand', async () => {
    const store = create()
    const first = await store.saveProbe(newExam())
    const newer = await store.saveProbe({ ...first.probe, title: 'Neuer Stand' }, first)
    expect(newer.id).toBe(first.id)
    await expect(store.saveProbe(first.probe, first)).rejects.toBeInstanceOf(StaleProbeError)
    await expect(store.removeProbe(first)).rejects.toBeInstanceOf(StaleProbeError)
    expect((await store.listProbes())[0].probe.title).toBe('Neuer Stand')
    await store.removeProbe(newer)
    await expect(store.saveProbe(first.probe, newer)).rejects.toBeInstanceOf(StaleProbeError)
    expect(await store.listProbes()).toHaveLength(0)
  })
}

export function poolStoreTests(create: () => PoolStore) {
  it('speichert Anpassung und Vorschlag gemeinsam und verwirft abgebrochene Änderungen', async () => {
    const store = create()
    const proposal = await store.writePool(state => {
      const row = state.entries.get(state.meta.order[0])!
      edit(row, { ...row.central!, prompt: 'Mein Auftrag' })
      const item = propose(row, state.meta.revision, ['prompt'])
      item.delivery = { state: 'review', secret: 'lokal', next: 0, attempts: 1 }
      state.proposals.set(item.patch.proposalId, item)
      return item
    })
    await expect(store.writePool(state => {
      state.meta.order = []
      state.entries.get(proposal.patch.taskId)!.local = undefined
      state.proposals.get(proposal.patch.proposalId)!.delivery = undefined
      throw new Error('Abbruch')
    })).rejects.toThrow('Abbruch')
    const after = await store.readPool()
    expect(after.meta.order[0]).toBe(proposal.patch.taskId)
    expect(after.entries.get(proposal.patch.taskId)?.local?.prompt).toBe('Mein Auftrag')
    expect(after.proposals.get(proposal.patch.proposalId)).toEqual(proposal)
  })

  it('übernimmt konkurrierende lokale Änderungen auch ohne neue Poolrevision', async () => {
    const store = create()
    const increment = () => store.writePool(state => { state.meta.checked = (state.meta.checked ?? 0) + 1 })
    await Promise.all([increment(), increment()])
    expect((await store.readPool()).meta.checked).toBe(2)
  })

  it('hält die Sperre, bis der richtige Eigentümer sie freigibt', async () => {
    const store = create()
    expect(await store.acquire('update', 'a', 45000)).toBe(true)
    await store.release('update', 'b')
    expect(await store.acquire('update', 'b', 45000)).toBe(false)
    await store.release('update', 'a')
    expect(await store.acquire('update', 'b', 45000)).toBe(true)
  })

  it('meldet den anfänglichen und den neu gespeicherten Stand', async () => {
    const store = create()
    const seen: (number | undefined)[] = []
    const failed = vi.fn()
    const stop = store.watchTasks(catalog => seen.push(catalog.state.meta.checked), failed)
    try {
      await vi.waitFor(() => expect(seen).toContain(undefined))
      await store.writePool(state => { state.meta.checked = 10 })
      await vi.waitFor(() => expect(seen).toContain(10))
      expect(failed).not.toHaveBeenCalled()
    } finally { stop() }
  })
}
