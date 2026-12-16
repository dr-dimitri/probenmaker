import { build } from 'esbuild'
import { cp, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

const [site, repo] = process.argv.slice(2)
if (!site || !repo) throw new Error('Verzeichnisse für Sites und den privaten Posteingang angeben.')
await mkdir(join(site, 'drizzle'), { recursive: true })
await mkdir(join(repo, '.github/workflows'), { recursive: true })
await build({ entryPoints: ['server/inbox/worker.ts'], outfile: join(site, 'worker/index.js'),
  bundle: true, minify: true, platform: 'browser', format: 'esm', target: 'es2022' })
await cp('server/inbox/0000_inbox.sql', join(site, 'drizzle/0000_inbox.sql'))
await build({ entryPoints: ['server/inbox/run.ts'], outfile: join(repo, 'abholen.mjs'), bundle: true, minify: true,
  external: ['sharp'], platform: 'node', format: 'esm', target: 'node24' })
await cp('server/inbox/eingang.yml', join(repo, '.github/workflows/eingang.yml'))
