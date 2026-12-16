import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4187'
export default defineConfig({
  testDir: './tests',
  use: { baseURL, locale: 'de-DE', screenshot: 'only-on-failure' },
  webServer: {
    command: 'npm run preview -- --mode test --host 127.0.0.1 --port 4187 --strictPort',
    url: baseURL,
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit', viewport: { width: 1366, height: 768 } } },
  ],
})
