import { defineConfig } from '@playwright/test'
import { requireIsolation } from './isolation'

requireIsolation()
export default defineConfig({
  forbidOnly: true, timeout: 60_000, expect: { timeout: 12_000 },
  testDir: '.', testMatch: '**/*.spec.ts', workers: 1, use: { locale: 'de-DE', screenshot: 'only-on-failure' },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
})
