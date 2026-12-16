import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// Generate the precache list after Vite has copied public files and hashed its chunks.
const output = process.argv[2] ? pathToFileURL(path.resolve(process.argv[2]) + '/') : new URL('../dist/', import.meta.url)
const template = await readFile(new URL('./worker.js', import.meta.url), 'utf8')
const files = await readdir(output, { recursive: true, withFileTypes: true })
const assets = files.filter(entry => entry.isFile() && entry.name !== 'sw.js')
  .map(entry => path.relative(fileURLToPath(output), path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
  .sort()

const version = createHash('sha256').update(template)
for (const asset of assets) {
  version.update(asset).update(await readFile(new URL(asset, output)))
}
const build = { assets, version: version.digest('hex').slice(0, 20) }
await writeFile(new URL('sw.js', output), 'const build = ' + JSON.stringify(build) + '\n' + template)
