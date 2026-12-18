// Runs on a clean runner with Node built-ins only. Hash the two releases as
// opaque bytes. Never load the editorial journal, image decoders or npm code.
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'
import { lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const digest = data => createHash('sha256').update(data).digest('hex')
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const publicKey = encoded => ({ key: createPublicKey({ key: Buffer.from(encoded, 'base64'),
  type: 'spki', format: 'der' }), dsaEncoding: 'ieee-p1363' })

// Protocol v1 sorts keys recursively. Reconstruct only the allowed header fields.
function reference({ digest, revision }) {
  if (!sha(digest) || !Number.isSafeInteger(revision) || revision < 1) throw new Error('Ungültige Referenz')
  return { digest, revision }
}

function header({ deltas, full, history, key, revision }) {
  if (!sha(history) || !/^[a-z0-9-]{1,40}$/.test(key) || !Array.isArray(deltas) || deltas.length > 32 ||
      full.revision !== revision || deltas.some((d, i) => d.revision !== revision - deltas.length + i + 1)) {
    throw new Error('Ungültiger Stand')
  }
  return { deltas: deltas.map(reference), full: reference(full), history, key, previous: revision - 1, revision, version: 1 }
}

async function regular(path, max = 65536) {
  const stat = await lstat(path)
  if (!stat.isFile() || !stat.size || stat.size > max) throw new Error('Ungültige Datei')
  return readFile(path)
}

export async function seal(previous, stage, output, keys, id, secret) {
  const old = await regular(previous)
  const signed = JSON.parse(old)
  const prior = header(signed)
  if (signed.version !== 1 || signed.previous !== prior.previous || !Object.hasOwn(keys, prior.key) ||
      !verify('sha256', Buffer.from(JSON.stringify(prior)), publicKey(keys[prior.key]), Buffer.from(signed.signature, 'base64'))) {
    throw new Error('Ausgangssignatur ungültig')
  }
  if (!(await lstat(stage)).isDirectory() || (await readdir(stage)).sort().join('/') !== 'delta.json/full.json/revision.json') {
    throw new Error('Unerwartete Übergabe')
  }
  const record = JSON.parse(await regular(join(stage, 'revision.json')))
  const { revision, history, previous: base } = record
  if (base !== digest(old) || revision !== prior.revision + 1 || !Object.hasOwn(keys, id)) {
    throw new Error('Falscher Ausgangsstand oder Schlüssel')
  }
  await mkdir(output)
  async function copy(name) {
    const data = await regular(join(stage, name + '.json'), 32 * 1024 * 1024)
    const ref = reference({ digest: digest(data), revision })
    if (ref.digest !== record[name]) throw new Error('Daten nach der Prüfung verändert')
    await writeFile(join(output, revision + '-' + ref.digest + '.json'), data, { flag: 'wx' })
    return ref
  }
  const delta = await copy('delta')
  const full = await copy('full')
  const next = header({ revision, history, key: id, full, deltas: [...prior.deltas.slice(-31), delta] })
  const payload = Buffer.from(JSON.stringify(next))
  const key = createPrivateKey({ key: Buffer.from(secret, 'base64'), type: 'pkcs8', format: 'der' })
  const signature = sign('sha256', payload, { key, dsaEncoding: 'ieee-p1363' })
  if (!verify('sha256', payload, publicKey(keys[id]), signature)) throw new Error('Falscher Signierschlüssel')
  await writeFile(join(output, 'manifest.json'), JSON.stringify({ ...next, signature: signature.toString('base64') }),
    { flag: 'wx' })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const keys = JSON.parse(await readFile(new URL('../src/sync/public-keys.json', import.meta.url)))
  await seal('base/manifest.json', 'candidate', 'sealed', keys, process.env.POOL_KEY_ID, process.env.POOL_PRIVATE_KEY)
}
