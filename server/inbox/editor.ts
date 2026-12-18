import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { hash } from '../../src/sync/contract'
import { readJournal } from '../journal'
import { verifyDecision } from '../approval'
import { authorize } from './issues'
import type { Api } from './collector'
import keys from '../../src/sync/public-keys.json' with { type: 'json' }

const sha = z.string().regex(/^[0-9a-f]{40}$/)
const filename = (index: number) => String(index).padStart(8, '0') + '.json'
const intent = z.strictObject({
  base: sha, issue: z.int().positive(), comment: z.int().positive(), snapshot: sha,
  action: z.enum(['approve', 'reject']), revision: z.int().positive().nullable(),
})

export async function prepare(event: unknown, github: Api['github'], base: string) {
  const request = await authorize(event, github)
  const { action, patch, before, issue, comment } = request
  const { decide } = await import('./decision')
  await decide('editorial/approved', 'pool', patch, before, action, keys)
  let revision: number | null = null
  let index = 0
  for await (const item of readJournal('editorial/approved')) {
    if (++index === 1) continue // Signed baseline
    const path = 'editorial/decisions/' + filename(index)
    const raw = await readFile(path, 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error
      return null
    })
    if (raw !== null) verifyDecision(JSON.parse(raw), item, index)
    if (action === 'approve' && hash(item) === hash(entryFor(request))) revision = index
    else if (!raw) throw new Error('Freigabebeleg fehlt')
  }
  return intent.parse({ action, base, issue, comment, snapshot: request.sha, revision })
}

type Request = Awaited<ReturnType<typeof authorize>>
function entryFor({ patch }: Request) {
  return { version: 1, kind: 'approval', patch, paths: patch.changes.map(row => row.path) }
}

// Re-read the event, snapshot and live comment on a fresh runner. No path,
// task or command from the preparation artifact is used directly as content.
export async function complete(event: unknown, input: unknown, { github, service }: Api) {
  const { base, revision, ...selection } = intent.parse(input)
  const request = await authorize(event, github)
  const { action, issue, comment, before, patch: { proposalId } } = request
  if (hash(selection) !== hash({ action, issue, comment, snapshot: request.sha }) ||
      (await github('/git/ref/heads/main')).object.sha !== base) throw new Error('Stand geändert')

  if ((action === 'approve') !== (revision !== null)) throw new Error('Unvollständige Entscheidung')
  if (revision !== null) {
    if (action !== 'approve' || revision < 2 || revision > 99999999) throw new Error('Falsche Revision')
    const entry = entryFor(request)
    const proof = { version: 1, actor: 87113560, issue, comment, proposalId, revision,
      digest: hash(entry), before, command: '/freigeben' }
    verifyDecision(proof, entry, revision)
    const existing = await github('/contents/decisions/' + filename(revision) + '?ref=' + base, 'GET', undefined, true)
    if (existing) {
      const prior = JSON.parse(Buffer.from(existing.content, 'base64').toString('utf8'))
      verifyDecision(prior, entry, revision)
      if (prior.issue !== issue || prior.before !== before) throw new Error('Anderer Vorschlag')
    } else {
      // Bind the worker's ticket to this issue and reject previously declined submissions.
      await service('result', 'POST', JSON.stringify({ id: proposalId, pr: issue, state: 'review' }))
      const tree = []
      for (const [folder, data] of [['approved', entry], ['decisions', proof]] as const) {
        const path = folder + '/' + filename(revision)
        if (folder === 'approved' && await github('/contents/' + path + '?ref=' + base, 'GET', undefined, true)) throw new Error('Revision belegt')
        const content = Buffer.from(JSON.stringify(data) + '\n').toString('base64')
        const blob = await github('/git/blobs', 'POST', { encoding: 'base64', content })
        tree.push({ path, type: 'blob', mode: '100644', sha: sha.parse(blob.sha) })
      }
      const root = await github('/git/trees', 'POST', {
        base_tree: sha.parse((await github('/git/commits/' + base)).tree.sha), tree,
      })
      const next = await github('/git/commits', 'POST', {
        message: 'Freigabe aus Issue #' + issue, tree: sha.parse(root.sha), parents: [base],
      })
      await github('/git/refs/heads/main', 'PATCH', { sha: sha.parse(next.sha), force: false })
    }
  }
  const ok = action === 'approve'
  await service('result', 'POST', JSON.stringify({ id: proposalId, pr: issue, state: ok ? 'merged' : 'rejected' }))
  const path = '/issues/' + issue
  await github(path + '/comments', 'POST', { body: ok ?
    'Freigegeben. Die automatische Veröffentlichung folgt. Die App bestätigt die Übernahme nach dem signierten Poolabgleich.' :
    'Abgelehnt. Die Aufgabe bleibt privat.' })
  await github(path, 'PATCH', { state: 'closed', state_reason: ok ? 'completed' : 'not_planned' })
}
