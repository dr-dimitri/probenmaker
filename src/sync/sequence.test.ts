import { expect, it } from 'vitest'
import { addTask, newExam } from '../probe'
import { pool } from '../tasks/catalog'
import { applyRelease } from './accept'
import { hash, type Receipt, type Release } from './contract'
import { propose, storeProposal } from './patch'
import { active, catalogFor, edit, initialState } from './state'

type Action = 'B' | 'C' | 'reset' | 'publish' | 'match' | 'submit' | 'approve' | 'jump' |
  'delete' | 'rollback' | 'repeat' | 'restart'
const actions: Action[] = ['B', 'C', 'reset', 'publish', 'match', 'submit', 'approve', 'jump',
  'delete', 'rollback', 'repeat', 'restart']

function generate(seed: number) {
  let n = seed
  return Array.from({ length: 60 }, () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return actions[(n >>> 12) % actions.length]
  })
}

// Independent single-field model using plain strings. No production diff,
// comparison or revision helper is used to calculate the expected outcome.
function run(trace: Action[]) {
  const first = { ...pool[0], prompt: 'A' }, id = first.id
  let state = initialState()
  state.entries = new Map([[id, { ...state.entries.get(id)!, central: first }]])
  state.meta.order = [id]
  const draft = addTask(newExam(), first)
  draft.sections[0].points = 17
  let current: string | undefined = 'A', base = 'A', central: string | undefined = 'A'
  let rev = 0, edits = 0
  const submitted = new Map<string, string>()
  const accepted = new Map<string, number>()
  let open: { id: string; value: string; from: string; edit: number } | undefined
  let last: Release | undefined
  const variants = new Set<string | undefined>()
  for (const action of trace) {
    const row = state.entries.get(id)!
    if (action === 'restart') state = structuredClone(state)
    else if (action === 'repeat') {
      if (last) {
        const before = structuredClone(state)
        applyRelease(state, last)
        expect(state).toEqual(before)
      }
    } else if (action === 'submit') {
      if (central && current && current !== central) {
        const item = propose(row, rev, ['prompt'])
        storeProposal(state, item)
        open = { id: item.patch.proposalId, from: base, value: current, edit: edits }
        expect(submitted.has(open.id)).toBe(false)
        submitted.set(open.id, current)
      }
    } else if (action === 'B' || action === 'C' || action === 'reset') {
      if (!current || !central) continue
      const value: string = action === 'reset' ? central : action
      if (current !== value) {
        edit(row, { ...active(row)!, prompt: value })
        edits++
        current = value
        if (value === central) base = central
      }
    } else {
      const receipts: Receipt[] = []
      let next: string | undefined
      if (action === 'approve' || action === 'jump') {
        if (!open || open.from !== central || !current) continue
        const submittedHash = hash(open.value)
        receipts.push({ version: 1, revision: rev + 1, submittedHash, resultHash: submittedHash,
          proposalId: open.id, taskId: id, path: 'prompt' })
        if (edits > open.edit || current === open.value) base = open.value
        next = action === 'approve' ? open.value : 'Später' + rev
        accepted.set(open.id, rev + 1)
        open = undefined
      } else if (action === 'match') next = current
      else if (action === 'delete') next = undefined
      else next = action === 'rollback' ? 'A' : 'Z' + rev
      if (!next) {
        if (current === central) current = undefined
        else if (current) { variants.add(current); variants.add(undefined) }
      } else if (!current || current === base || current === next) {
        current = base = next
      } else if (next !== base) {
        variants.add(current)
        variants.add(next)
      }
      central = next
      last = { version: 1, revision: rev + 1, previous: rev, receipts,
        tasks: next ? [{ ...first, prompt: next }] : [], deleted: next ? [] : [id] }
      rev++
      applyRelease(state, last)
    }
    const result = state.entries.get(id)!
    expect(active(result)?.prompt).toBe(current)
    expect(catalogFor(state).tasks.map(task => task.id)).toEqual(current ? [id] : [])
    expect(result.edits.prompt ?? 0).toBe(edits)
    expect(state.meta.revision).toBe(rev)
    expect(result.central?.prompt).toBe(central)
    expect(state.proposals.size).toBe(submitted.size)
    for (const [proposalId, value] of submitted) {
      const proposal = state.proposals.get(proposalId)!
      expect(proposal.patch.changes).toMatchObject([{ path: 'prompt', value }])
      const revision = accepted.get(proposalId)
      expect(proposal.accepted).toMatchObject(revision ? [{ proposalId, revision, path: 'prompt' }] : [])
    }
    if (current && current !== central) expect(result.bases.prompt?.baseHash).toBe(hash(base))
    expect(new Set(result.variants.map(item => item?.prompt))).toEqual(variants)
    expect(draft.sections[0]).toMatchObject({ task: first, points: 17 })
  }
}

it('prüft reproduzierbare Ereignisfolgen und reduziert Fehler auf eine kurze Spur', () => {
  for (let seed = 1; seed <= 40; seed++) {
    let events = generate(seed)
    try { run(events) }
    catch {
      for (let i = events.length - 1; i >= 0; i--) {
        const shorter = events.filter((_, n) => n !== i)
        try { run(shorter) } catch {
          events = shorter
          // An earlier removal can make a previously required later step redundant.
          i = events.length
        }
      }
      throw new Error('Startwert ' + seed + ', Folge ' + events.join(' → '), { cause: failure(events) })
    }
  }
}, 30_000)

function failure(events: Action[]) {
  try { run(events) } catch (reason) { return reason }
}
