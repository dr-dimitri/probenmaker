import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { releaseFiles } from './release-files.mjs'

const windows = 'x86_64-pc-windows-msvc'
const mac = 'aarch64-apple-darwin'
const setup = 'Probenmaker-1.2.3-Setup.exe'
const image = 'Probenmaker-1.2.3-arm64.dmg'
const exeName = 'Probenmaker_1.2.3_x64-setup.exe'
const dmgName = 'Probenmaker_1.2.3_aarch64.dmg'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'probenmaker-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

// Synthetic header fragments only. No bundler, compiler or signed artifacts.
function pe(machine = 0x014c) {
  const bytes = Buffer.alloc(256)
  bytes.write('MZ')
  bytes.writeUInt32LE(128, 60)
  bytes.write('PE', 128)
  bytes.writeUInt16LE(machine, 132)
  return bytes
}

const dmg = Buffer.alloc(1024)
dmg.write('koly', 512)

test('Versionsprüfung läuft auch als CLI und akzeptiert nur drei gültige Komponenten', () => {
  const cli = fileURLToPath(new URL('./release-files.mjs', import.meta.url))
  const run = version => spawnSync(process.execPath, [cli, 'version', version], { encoding: 'utf8' })
  assert.equal(run('0.9.65535').stdout.trim(), '0.9.65535')
  assert.equal(run('65536.0.1').status, 1)
  for (const wrong of ['', '1.2', '1.2.3.4', '01.2.3', 'v1.2.3', '1.2.3-beta', '1.2.-1', '1.2.3\n']) {
    assert.throws(() => releaseFiles(['version', wrong]))
  }
  assert.throws(() => releaseFiles(['other', '1.2.3']))
})

test('sammelt beide Plattformen, überspringt Hilfsdateien und überschreibt keine Pakete', t => {
  const dir = fixture(t)
  const assets = join(dir, 'assets')
  writeFileSync(join(dir, exeName), pe())
  writeFileSync(join(dir, dmgName), dmg)
  writeFileSync(join(dir, 'bundle_dmg.sh'), '')
  const collect = target => releaseFiles(['collect', '1.2.3', target, dir, assets])
  collect(windows)
  assert.throws(() => collect(windows))
  assert.throws(() => releaseFiles(['verify', '1.2.3', assets]))
  collect(mac)
  assert.deepEqual(readdirSync(assets).sort(), [setup, image])
  releaseFiles(['verify', '1.2.3', assets])
  writeFileSync(join(assets, setup), pe(0x8664))
  releaseFiles(['verify', '1.2.3', assets])
  writeFileSync(join(assets, 'weitere.msi'), pe())
  assert.throws(() => releaseFiles(['verify', '1.2.3', assets]))
})

test('falsche Version, Architektur und mehrdeutige Bundle-Ordner stoppen die Übernahme', t => {
  const dir = fixture(t)
  const collect = target => releaseFiles(['collect', '1.2.3', target, dir, join(dir, 'assets')])
  writeFileSync(join(dir, 'Probenmaker_1.2.3_universal.dmg'), dmg)
  writeFileSync(join(dir, 'Probenmaker_1.2.4_x64-setup.exe'), pe())
  assert.throws(() => collect('i686-pc-windows-msvc'))
  assert.throws(() => collect(mac))
  assert.throws(() => collect(windows))
  writeFileSync(join(dir, dmgName), dmg)
  assert.throws(() => collect(mac))
})

test('falsche Dateinamen, Ordner, leere und vertauschte Dateien bestehen die Prüfung nicht', t => {
  const dir = fixture(t)
  const verify = () => releaseFiles(['verify', '1.2.3', dir])
  writeFileSync(join(dir, setup), pe())
  writeFileSync(join(dir, image), dmg)
  assert.throws(() => releaseFiles(['verify', '1.2.4', dir]))
  for (const invalid of [Buffer.alloc(0), Buffer.from('MZ'), dmg, pe(0xaa64)]) {
    writeFileSync(join(dir, setup), invalid)
    assert.throws(verify)
  }
  writeFileSync(join(dir, setup), pe())
  writeFileSync(join(dir, image), Buffer.alloc(1024))
  assert.throws(verify)
  const folders = fixture(t)
  mkdirSync(join(folders, setup))
  writeFileSync(join(folders, image), dmg)
  assert.throws(() => releaseFiles(['verify', '1.2.3', folders]))
})
