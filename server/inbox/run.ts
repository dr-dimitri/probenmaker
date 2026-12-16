import { curve, decode } from '../../src/sync/manifest'
import { collect, connections, mailbox, mailboxId, publishedPool } from './collector'

const env = process.env
try {
  if (env.GITHUB_REPOSITORY !== mailbox || env.GITHUB_REPOSITORY_ID !== String(mailboxId) ||
    env.GITHUB_REF !== 'refs/heads/main' || !env.INBOX_SIGNING_KEY || !env.GITHUB_TOKEN) throw new Error()
  console.log('Eingangsstufe Konfiguration bestätigt.')
  const key = await crypto.subtle.importKey('pkcs8', decode(env.INBOX_SIGNING_KEY), curve, false, ['sign'])
  console.log('Eingangsstufe Schlüssel geladen.')
  const api = connections(key, env.GITHUB_TOKEN)
  const { revision, reviewed, rejected, failed } = await collect(api, publishedPool)
  console.log(`Poolstand ${revision}. Bearbeitet ${reviewed}, ungültig ${rejected}, zurückgestellt ${failed}.`)
  if (failed) process.exitCode = 1
} catch {
  console.error('Abholung fehlgeschlagen. Dienst, Pool und Repository-Berechtigungen prüfen.')
  process.exitCode = 1
}
