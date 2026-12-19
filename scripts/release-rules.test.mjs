import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from 'yaml'

const read = file => readFileSync(file, 'utf8')
const root = '.github/workflows/'
const file = 'desktop-release.yml'
const release = parse(read(root + file))
const { check, package: packaging, verify, publish } = release.jobs
const platforms = ['x86_64-pc-windows-msvc', 'aarch64-apple-darwin']
const commands = job => job.steps.map(step => step.run).filter(Boolean).join('\n')

test('nur ein expliziter manueller Start auf geprüftem main darf Desktop-Pakete bauen', () => {
  assert.deepEqual(Object.keys(release.on), ['workflow_dispatch'])
  const { version, publish } = release.on.workflow_dispatch.inputs
  assert.equal(version.required, true)
  assert.equal(version.type, 'string')
  assert.equal(version.default, undefined)
  assert.equal(publish.default, false)
  assert.match(check.if, /github.ref == 'refs\/heads\/main'/)
  assert.match(commands(check), /checks.yml desktop.yml/)
  assert.match(commands(check), /head_sha=\$GITHUB_SHA/)
  assert.equal(packaging.needs, 'check')
  assert.equal(packaging.if, 'github.run_attempt == 1')
  assert.equal(packaging.environment, 'desktop-signing')
  assert.deepEqual(Object.keys(release.jobs), ['check', 'package', 'verify', 'publish'])
})

test('genau zwei Zielsysteme und Installer, Veröffentlichung erst nach gemeinsamer Prüfung', () => {
  const targets = packaging.strategy.matrix.include
  assert.deepEqual(targets.map(entry => entry.target), platforms)
  assert.deepEqual(targets.map(entry => entry.bundle), ['nsis', 'dmg'])
  assert.deepEqual([...commands(packaging).matchAll(/--bundles (\w+) --config/g)].map(m => m[1]), ['nsis', 'dmg'])
  assert.equal(verify.needs, 'package')
  assert.match(commands(verify), /release-files.mjs verify/)
  assert.equal(publish.needs, 'verify')
  assert.match(publish.if, /^inputs.publish &&/)
  assert.equal(publish.permissions.contents, 'write')
  assert.equal(release.permissions.contents, 'read')
  assert.equal(parse(read('src-tauri/tauri.conf.json')).bundle.active, false)
})

test('automatische Abläufe, npm-Skripte und Debug-Test starten keinen Release', () => {
  const debug = parse(read(root + 'desktop.yml'))
  assert.deepEqual(debug.jobs.debug.strategy.matrix.include.map(m => m.target), platforms)
  assert.match(commands(debug.jobs.debug), /npm run desktop:smoke/)
  const texts = readdirSync(root).filter(name => name !== file && /\.ya?ml$/.test(name))
    .map(name => read(root + name))
  texts.push(JSON.stringify(JSON.parse(read('package.json')).scripts), read('scripts/desktop-smoke.mjs'))
  for (const text of texts) {
    assert.doesNotMatch(text, /desktop-release\.yml|tauri\s+(build|bundle)|cargo[^\n]*--release|gh release create|workflow_dispatches|gh workflow run/)
  }
})
