import type { Page } from '@playwright/test'

export async function insertSpace(page: Page, ruling: string) {
  await page.getByRole('button', { name: 'Schreibfläche', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Schreibfläche hinzufügen' })
  await dialog.getByRole('button', { name: ruling === 'blank' ? 'Zeichenfläche' : 'Lineatur ' + ruling }).click()
}
