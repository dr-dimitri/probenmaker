import { spawnSync } from 'node:child_process'
import { mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'

const root = process.cwd()
const scratch = mkdtempSync(join(realpathSync(tmpdir()), 'probenmaker-test-'))
const sentinel = join(scratch, 'blocked')
writeFileSync(sentinel, 'isolation')
const env = { PATH: process.env.PATH, HOME: scratch, TMPDIR: scratch, PM_GUARD: sentinel, NODE_ENV: 'test' }
const browser = process.argv[2] === 'browser'
if (browser) env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH ||
  join(process.env.HOME, process.platform === 'darwin' ? 'Library/Caches/ms-playwright' : '.cache/ms-playwright')
const args = browser ? [process.execPath, 'node_modules/@playwright/test/cli.js', 'test', '-c', 'verification/playwright.config.ts'] :
  [process.execPath, '--import', 'tsx', 'verification/service.ts']
let result
if (process.platform === 'darwin') {
  const profile = `(version 1)(allow default)
    (deny network-outbound)
    (allow network-outbound (remote ip "localhost:*") (remote unix-socket))
    (deny file-read* (literal ${JSON.stringify(sentinel)}) (subpath ${JSON.stringify(join(root, '.git'))})
      (subpath ${JSON.stringify(join(process.env.HOME, '.config/gh'))})
      (subpath ${JSON.stringify(join(process.env.HOME, '.ssh'))})
      (literal ${JSON.stringify(join(process.env.HOME, '.git-credentials'))}))`
  result = spawnSync('/usr/bin/sandbox-exec', ['-p', profile, ...args], { env, stdio: 'inherit' })
} else if (process.platform === 'linux' && Object.keys(networkInterfaces()).join() === 'lo') {
  result = spawnSync(args[0], args.slice(1), { env, stdio: 'inherit' })
} else if (process.platform === 'linux') {
  // CI creates its network namespace before dropping privileges. Developer
  // machines must support unprivileged user/network namespaces or fail closed.
  result = spawnSync('unshare', ['--user', '--map-root-user', '--net', '--',
    'sh', '-ec', 'ip link set lo up; exec "$@"', 'isolated', ...args], { env, stdio: 'inherit' })
}
if (result?.status !== 0) throw new Error('Isolierte Prüfung fehlgeschlagen oder Netzsperre nicht verfügbar')
