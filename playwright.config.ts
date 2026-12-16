import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4187'
export default defineConfig({
  testDir: './tests',
  // Four concurrent WebKit instances render the full PDFs on a shared CI runner.
  timeout: process.env.CI ? 90_000 : 30_000,
  expect: { timeout: process.env.CI ? 20_000 : 5000 },
  use: {
    baseURL, locale: 'de-DE', screenshot: 'only-on-failure',
    // Keep browser fixtures independent of the current production journal.
    proxy: { server: 'http://127.0.0.1:9', bypass: '127.0.0.1,localhost' },
  },
  webServer: {
    command: 'npm run preview -- --mode test --host 127.0.0.1 --port 4187 --strictPort',
    url: baseURL,
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit', viewport: { width: 1366, height: 768 } } },
  ],
})
