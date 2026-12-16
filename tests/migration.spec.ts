import { expect, test, type Page } from '@playwright/test'
import { pool } from '../src/tasks/catalog'
import { addTask, newExam } from '../src/probe'

async function legacy(page: Page, version: 1 | 2) {
  await page.goto('./logo.svg')
  const [first, second] = pool
  const probe = addTask(newExam(), first)
  probe.sections[0].points = 11
  const task = { ...first, prompt: 'Alte Anpassung', title: 'Alte Fassung', points: 6,
    blocks: first.blocks.map(({ id: _id, ...block }) => block) }
  const tasks = [task, { ...second, id: 'lokal-eigen' }, { ...task, id: 'karten-plus' }]
  await page.evaluate(({ version, tasks, probe }) => new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('probenmaker', version * 10)
    req.onupgradeneeded = () => {
      const probes = req.result.createObjectStore('probes', { keyPath: 'id', autoIncrement: true })
      probes.createIndex('updatedAt', 'updatedAt')
      probes.add({ probe, updatedAt: 123 })
      if (version === 2) {
        const store = req.result.createObjectStore('tasks', { keyPath: 'id' })
        tasks.forEach(item => store.add(item))
      }
    }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => { req.result.close(); resolve() }
  }), { version, tasks, probe })
}

for (const version of [1, 2] as const) test('migriert v' + version + ' und erhält die Probe bei zwei Neustarts', async ({ page }) => {
  await legacy(page, version)
  await page.goto('./')
  for (let i = 0; i < 3; i++) {
    await expect(page.locator('.task-card')).toHaveCount(version === 1 ? 50 : 52)
    if (version === 2) {
      await page.getByLabel('Aufgaben durchsuchen').fill('Alte Anpassung')
      await expect(page.locator('.task-card')).toHaveCount(2)
      await expect(page.locator('.points-caption').first()).toHaveText('6 P.')
    }
    await page.getByRole('button', { name: 'Meine Proben' }).click()
    await page.getByRole('button', { name: 'Öffnen', exact: true }).click()
    await expect(page.locator('.draft-card input[type=number]')).toHaveValue('11')
    if (i < 2) await page.reload()
  }
})

test('ein abgebrochenes Upgrade lässt die alte Datenbank intakt', async ({ page }) => {
  await legacy(page, 2)
  await page.addInitScript(() => {
    if (sessionStorage.failed) return
    const add = IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add = function (...args) {
      if (this.name === 'poolMeta') {
        sessionStorage.failed = '1'
        this.transaction.abort()
      }
      return add.apply(this, args)
    }
  })
  await page.goto('./')
  await expect(page.getByRole('alert')).toBeVisible()
  expect(await page.evaluate(() => new Promise<number>(resolve => {
    const req = indexedDB.open('probenmaker')
    req.onsuccess = () => { resolve(req.result.version); req.result.close() }
  }))).toBe(20)
  await page.reload()
  await expect(page.locator('.task-card')).toHaveCount(52)
})
