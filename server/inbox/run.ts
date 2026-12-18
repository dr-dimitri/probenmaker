import { readFile, writeFile } from 'node:fs/promises'
import { curve, decode } from '../../src/sync/manifest'
import { collect, connections, mailbox, mailboxId, publishedPool } from './collector'
import { deliver } from './issues'
import { complete, prepare } from './editor'

const env = process.env
try {
  const mode = process.argv[2]
  const event = JSON.parse(await readFile(env.GITHUB_EVENT_PATH!, 'utf8'))
  if (env.GITHUB_REPOSITORY !== mailbox || env.GITHUB_REPOSITORY_ID !== String(mailboxId) ||
      env.GITHUB_REF !== 'refs/heads/main' || !env.GITHUB_TOKEN || env.GITHUB_ACTOR_ID !== '87113560' ||
      env.GITHUB_TRIGGERING_ACTOR !== 'dr-dimitri' || event.repository?.private !== true ||
      !['collect', 'deliver', 'prepare', 'complete'].includes(mode) ||
      env.GITHUB_EVENT_NAME !== (['collect', 'deliver'].includes(mode) ? 'workflow_dispatch' : 'issue_comment')) throw new Error()
  const key = env.INBOX_SIGNING_KEY ?
    await crypto.subtle.importKey('pkcs8', decode(env.INBOX_SIGNING_KEY), curve, false, ['sign']) : undefined
  const api = connections(key, env.GITHUB_TOKEN)
  const file = 'auftrag.json'
  const save = (data: unknown) => writeFile(file, JSON.stringify(data), { flag: 'wx' })
  if (mode === 'collect') {
    const { revision, items, rejected } = await collect(api, publishedPool)
    console.log(`Poolstand ${revision}. Vorbereitet ${items.length}, ungültig ${rejected}.`)
    if (items.length) await save(items)
  } else if (mode === 'prepare') {
    await save(await prepare(event, api.github, env.EDITORIAL_HEAD!))
  } else {
    const input = JSON.parse(await readFile(file, 'utf8'))
    if (mode === 'deliver') await deliver(input, api)
    else await complete(event, input, api)
    console.log('Redaktion abgeschlossen.')
  }
} catch {
  // Neither raw inputs nor GitHub error responses belong in workflow logs.
  console.error('Redaktion fehlgeschlagen. Berechtigungen, Issue, Poolstand und mögliche Konflikte prüfen.')
  process.exitCode = 1
}
