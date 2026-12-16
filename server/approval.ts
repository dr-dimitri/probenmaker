import { z } from 'zod'

// Only GitHub's record of a successful, manually triggered run authorizes a
// snapshot. A newer editorial push, a commit author or a PR cannot authorize it.
const owner = z.object({ id: z.literal(87113560) })
const approval = z.object({
  event: z.literal('workflow_dispatch'),
  conclusion: z.literal('success'),
  path: z.literal('.github/workflows/freigabe.yml'),
  head_branch: z.literal('main'),
  head_repository: z.object({ full_name: z.literal('dr-dimitri/probenmaker') }),
  actor: owner,
  triggering_actor: owner,
  display_title: z.string().regex(/^Freigabe [0-9a-f]{40}$/),
})

export function approvedCommit(response: unknown) {
  const { workflow_runs } = z.object({ workflow_runs: z.array(approval).max(1) }).parse(response)
  return workflow_runs[0]?.display_title.slice('Freigabe '.length)
}
