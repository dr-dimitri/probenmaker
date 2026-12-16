import { readFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import assert from 'node:assert/strict'

export function requireIsolation() {
  const guard = process.env.PM_GUARD
  assert.ok(guard && process.env.NODE_ENV === 'test')
  assert.ok(!Object.keys(process.env).some(key => /TOKEN|GITHUB|^GH_|SECRET|KEY|ENDPOINT|PROXY|VITE_/.test(key)))
  if (process.platform === 'darwin') {
    assert.throws(() => readFileSync(guard), { code: 'EPERM' })
  } else {
    assert.equal(process.platform, 'linux')
    assert.deepEqual(Object.keys(networkInterfaces()), ['lo'])
  }
}

export function simulation(url: string, simulated: boolean) {
  requireIsolation()
  if (!simulated || new URL(url).origin !== 'http://127.0.0.1') throw new Error('Nur lokale Simulationen zulässig')
}
