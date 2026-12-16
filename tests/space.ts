import type { Page } from '@playwright/test'

export async function insertSpace(page: Page, topic: string | { label: string }, ruling?: string) {
  await page.getByRole('button', { name: /^(Schreibfläche|Thema hinzufügen)$/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Schreibfläche hinzufügen' })
  await dialog.getByRole('combobox').selectOption(topic)
  if (ruling) await dialog.getByRole('radio', { name: 'Lineatur ' + ruling }).check()
  await dialog.getByRole('button', { name: 'Einfügen' }).click()
}
