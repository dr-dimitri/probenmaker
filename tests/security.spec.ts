import { expect, test } from '@playwright/test'

test('Standardbuild blockiert eingebettete Skripte und fremde Verbindungen', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('button', { name: 'Eigene Aufgaben' })).toBeVisible()
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')
  expect(policy).toContain("script-src 'self';")
  expect(policy).not.toContain('unsafe-')
  expect(policy).toContain("connect-src 'self' https://raw.githubusercontent.com https://probenmaker-eingang.gvcqd9g8bz.chatgpt.site")
  await page.evaluate(() => {
    document.addEventListener('securitypolicyviolation', event => {
      if (event.effectiveDirective.startsWith('script-src')) document.body.dataset.scriptBlocked = 'yes'
      if (event.effectiveDirective === 'connect-src') document.body.dataset.connectBlocked = 'yes'
    })
    const tag = document.createElement('script')
    tag.textContent = 'document.body.dataset.inline = "yes"'
    document.head.append(tag)
    void fetch('https://example.invalid/').catch(() => undefined)
  })
  await expect(page.locator('body')).toHaveAttribute('data-script-blocked', 'yes')
  await expect(page.locator('body')).toHaveAttribute('data-connect-blocked', 'yes')
  await expect(page.locator('body')).not.toHaveAttribute('data-inline', 'yes')
})

test('Importierte Auszeichnungen bleiben in Pool und Vorschau lesbarer Text', async ({ page }) => {
  const prompt = '<b>Male drei Sterne.</b>'
  const task = { id: 'eigene-zeichnung', topicId: 'mathematik/1.1', title: 'Freie Zeichnung',
    prompt, points: 2, blocks: [{ type: 'space', style: 'blank', rows: 4 }] }
  await page.goto('./')
  await page.getByRole('button', { name: 'Eigene Aufgaben' }).click()
  await page.getByText('Datei importieren').click()
  await page.locator('input[name=pack]').setInputFiles({
    name: 'text.aufgaben.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
      format: 'probenmaker-aufgaben', version: 1, grade: 1, tasks: [task],
    })),
  })
  await page.getByRole('button', { name: 'Importieren', exact: true }).click()
  const card = page.locator('.task-card').filter({ hasText: task.title })
  await card.locator('summary').click()
  await expect(card).toContainText(prompt)
  await page.getByRole('button', { name: task.title, exact: true }).click()
  await page.getByRole('button', { name: 'Vorschau' }).click()
  await expect(page.locator('.sheets')).toContainText(prompt)
})
