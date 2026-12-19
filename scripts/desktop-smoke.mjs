import { execSync, spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'

// Keep the smoke profile and services separate from the teacher's installation.
const config = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'))
const env = {
  ...process.env,
  VITE_POOL_KEYS: '{}',
  VITE_INBOX_ORIGIN: '',
  VITE_TURNSTILE_SITE_KEY: '',
  TAURI_CONFIG: JSON.stringify({
    identifier: config.identifier + '.smoke',
    app: { windows: config.app.windows.map(window => ({ ...window, incognito: true })) },
  }),
}

execSync('npm run desktop:assets', { env, stdio: 'inherit' })
const profile = mkdtempSync(join(tmpdir(), 'probenmaker-smoke-'))
env.PROBENMAKER_TEST_DIR = profile
process.on('exit', () => rmSync(profile, { recursive: true, force: true, maxRetries: 3 }))
const sample = join(profile, 'Äpfel und Birnen.probenmaker')
const webExport = JSON.parse(readFileSync('verification/tauschprobe.probenmaker', 'utf8'))
// The editor saves the file with indentation. The compact input makes a
// skipped write distinguishable from a successful round trip.
const input = JSON.stringify(webExport)
writeFileSync(sample, input)
// Each process exits directly after the last SQLite write. No close handler
// or live WebView can carry the draft across these starts.
for (const stage of [1, 2, 3]) {
  const { status, error, stdout } = spawnSync('cargo', [
    'run', '--locked', '--manifest-path', 'src-tauri/Cargo.toml', '--features', 'custom-protocol,smoke',
    '--', ...stage === 1 ? [sample] : [],
  ], { env, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' })
  if (stdout) process.stdout.write(stdout)
  if (error) throw error
  if (status !== 0) process.exit(status ?? 1)
  assert.ok(stdout.includes('DESKTOP_SMOKE_OK_' + stage), 'Unerwarteter Desktop-Teststand')
  if (stage === 1) assert.equal(readFileSync(sample, 'utf8'), input)
}
const output = readFileSync(sample, 'utf8')
assert.notEqual(output, input, 'Die Desktop-App hat die Probe nicht neu gespeichert')
assert.deepEqual(JSON.parse(output), webExport)
console.log('WEB_DESKTOP_ROUNDTRIP_OK')
