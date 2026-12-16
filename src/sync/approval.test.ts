import { expect, it } from 'vitest'
import { approvedCommit } from '../../server/approval'

it('verlangt eine persönliche GitHub-Freigabe des exakten Redaktionscommits', () => {
  const sha = 'a4'.repeat(20)
  const run = {
    actor: { id: 87113560 }, triggering_actor: { id: 87113560 },
    path: '.github/workflows/freigabe.yml', event: 'workflow_dispatch', conclusion: 'success',
    head_branch: 'main', head_repository: { full_name: 'dr-dimitri/probenmaker' },
    display_title: 'Freigabe ' + sha,
  }
  const read = (update: object) => approvedCommit({ workflow_runs: [{ ...run, ...update }] })
  expect(read({})).toBe(sha)
  expect(approvedCommit({ workflow_runs: [] })).toBeUndefined()
  for (const change of [
    { event: 'push' }, { conclusion: 'skipped' }, { conclusion: 'failure' },
    { actor: { id: 1 } }, { triggering_actor: { id: 1 } }, { head_branch: 'feature' },
    { head_repository: { full_name: 'other/probenmaker' } }, { path: '.github/workflows/pool.yml' },
    { display_title: 'Freigabe main' }, { display_title: 'Freigabe ' + sha + '\ncommit=main' },
  ]) expect(() => read(change)).toThrow()
})
