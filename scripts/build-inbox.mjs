import { build } from 'esbuild'
import { cp, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

const [site] = process.argv.slice(2)
if (!site) throw new Error('Verzeichnis für den Einreichungsdienst angeben.')
await mkdir(join(site, 'drizzle'), { recursive: true })
await build({ entryPoints: ['server/inbox/worker.ts'], outfile: join(site, 'worker/index.js'),
  bundle: true, minify: true, platform: 'browser', format: 'esm', target: 'es2022' })
await cp('server/inbox/0000_inbox.sql', join(site, 'drizzle/0000_inbox.sql'))
