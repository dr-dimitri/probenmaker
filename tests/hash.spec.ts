import { expect, test } from '@playwright/test'
import { build } from 'vite'
import { hash } from '../src/sync/contract'

test('dieselben SHA-256-Werte wie in Node', async ({ page }) => {
  const bundle = await build({ configFile: false, logLevel: 'silent', build: {
    write: false, lib: { entry: 'src/sync/contract.ts', name: 'contract', formats: ['iife'] },
  } })
  if (!Array.isArray(bundle) || bundle[0].output[0].type !== 'chunk') throw new Error('Testmodul fehlt')
  await page.addScriptTag({ content: bundle[0].output[0].code })
  const values = [null, undefined, '', '0', 0, false, 'Ä\nß', 'Ä\r\nß', { z: 1, a: 2 }, [1, 2], [2, 1]]
  expect(await page.evaluate(data => data.map((window as unknown as { contract: { hash: typeof hash } }).contract.hash), values))
    .toEqual(values.map(hash))
})
