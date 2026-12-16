import { z } from 'zod'
import { canonical, digest, releaseSchema, revision, sha, version } from './contract'

export const maxFile = 32 * 1024 * 1024
const reference = z.strictObject({ revision: revision.positive(), digest: sha })
const header = z.strictObject({
  version, revision: revision.positive(), previous: revision, history: sha,
  full: reference, deltas: z.array(reference).max(32), key: z.string().regex(/^[a-z0-9-]{1,40}$/),
})
const signed = header.extend({ signature: z.string().length(88) })
export type Header = z.infer<typeof header>
export type Reference = z.infer<typeof reference>
export type Keys = Record<string, string>
export const algorithm = { name: 'ECDSA', hash: 'SHA-256' }
export const curve = { name: 'ECDSA', namedCurve: 'P-256' }
export const bytes = (value: unknown) => new TextEncoder().encode(canonical(value))
export const decode = (encoded: string) => Uint8Array.from(atob(encoded), c => c.charCodeAt(0))
export const filename = (ref: Reference) => ref.revision + '-' + ref.digest + '.json'

export async function verifyManifest(data: unknown, keys: Keys) {
  const { signature, ...manifest } = signed.parse(data)
  if (manifest.revision !== manifest.previous + 1 || manifest.revision !== manifest.full.revision ||
    !Object.hasOwn(keys, manifest.key)) throw new Error('Unbekannter Poolstand')
  const key = await crypto.subtle.importKey('spki', decode(keys[manifest.key]), curve, false, ['verify'])
  if (!await crypto.subtle.verify(algorithm, key, decode(signature), bytes(manifest))) throw new Error('Signatur ungültig')
  return manifest
}

export function verifyFile(data: Uint8Array, ref: Reference, full: boolean) {
  if (data.length > maxFile || digest(data) !== ref.digest) throw new Error('Prüfsumme ungültig')
  const release = releaseSchema.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data)))
  if (release.revision !== ref.revision || release.previous !== (full ? null : ref.revision - 1)) {
    throw new Error('Falsche Revision')
  }
  return release
}
