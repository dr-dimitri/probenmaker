import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { digest, hash, type Patch, type Release } from '../../src/sync/contract'
import { bytes, filename, verifyFile, verifyManifest, type Keys } from '../../src/sync/manifest'
import { parsePatch } from '../../src/sync/patch'
import { readJournal } from '../journal'
import { advance, baseline } from '../publication'

function approval(patch: Patch) {
  return { version: 1, kind: 'approval', patch, paths: patch.changes.map(change => change.path) }
}

export async function decide(directory: string, output: string, patch: Patch, before: string,
  action: 'approve' | 'reject', keys: Keys): Promise<'publish' | 'published' | 'rejected'> {
  const entry = approval(parsePatch(patch))
  const head = await verifyManifest(JSON.parse(await readFile(join(output, 'manifest.json'), 'utf8')), keys)
  const pool = verifyFile(await readFile(join(output, filename(head.full))), head.full, true)
  const taskHash = (release: Release) => hash(release.tasks.find(task => task.id === patch.taskId))
  let state = baseline()
  let history = hash(state.pool)
  let retry: 'publish' | 'published' | undefined

  for await (const item of readJournal(directory)) {
    const { state: next, delta } = await advance(state, item)
    const signed = delta.revision <= head.revision
    if (signed) {
      history = hash([history, item])
      if (delta.revision === head.revision && (head.history !== history || head.full.digest !== digest(bytes(next.pool)))) {
        throw new Error('Veränderte Historie')
      }
    } else if (action === 'approve') {
      // Only whole, unedited approvals can wait together for publication.
      if (!item || typeof item !== 'object' || !('patch' in item) || hash(item) !== hash(approval(parsePatch(item.patch)))) {
        throw new Error('Abweichender Redaktionsstand')
      }
    }

    // Retry an exact decision even if subsequent revisions changed this task.
    // The preview must match the task immediately before that decision.
    if (delta.receipts.some(receipt => receipt.proposalId === patch.proposalId)) {
      if (action === 'reject') throw new Error('Vorschlag bereits freigegeben')
      if (delta.receipts.length !== entry.paths.length || hash(item) !== hash(entry)) {
        throw new Error('Abweichende Freigabe')
      }
      if (taskHash(state.pool) !== before || (!signed && taskHash(pool) !== before)) {
        throw new Error('Vorschau nicht mehr aktuell')
      }
      retry = signed ? 'published' : 'publish'
    }
    state = next
  }

  if (state.pool.revision < head.revision) throw new Error('Verkürzte Historie')
  if (action === 'reject') return 'rejected'
  if (action !== 'approve') throw new Error('Unbekannte Entscheidung')
  if (retry) return retry
  if (taskHash(pool) !== before || taskHash(state.pool) !== before) throw new Error('Vorschau nicht mehr aktuell')

  // Validate all paths against the queued approvals before appending anything.
  await advance(state, entry)
  const file = join(directory, String(state.pool.revision + 1).padStart(8, '0') + '.json')
  await writeFile(file, JSON.stringify(entry, null, 2) + '\n', { flag: 'wx' })
  return 'publish'
}
