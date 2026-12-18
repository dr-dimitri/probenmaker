import { z } from 'zod'
import { hash, sha, version, type Release } from '../src/sync/contract'
import { parsePatch } from '../src/sync/patch'

const decision = z.strictObject({
  version, actor: z.literal(87113560), issue: z.int().positive(), comment: z.int().positive(),
  proposalId: z.uuidv4(), revision: z.int().positive(), digest: sha, before: sha,
  command: z.literal('/freigeben'),
})

// Only a complete, unedited proposal can be approved through the private issue.
export function verifyDecision(proof: unknown, entry: unknown, revision: number, pool?: Release): void {
  const record = decision.parse(proof)
  const patch = parsePatch(z.object({ patch: z.unknown() }).parse(entry).patch)
  const expected = { version: 1, kind: 'approval', patch, paths: patch.changes.map(item => item.path) }
  if (record.revision !== revision || record.proposalId !== patch.proposalId ||
      record.digest !== hash(entry) || record.digest !== hash(expected)) {
    throw new Error('Freigabe passt nicht zum Journaleintrag')
  }
  if (pool && (pool.revision !== revision - 1 ||
      record.before !== hash(pool.tasks.find(task => task.id === patch.taskId)))) {
    throw new Error('Freigabe passt nicht zum bisherigen Poolstand')
  }
}
