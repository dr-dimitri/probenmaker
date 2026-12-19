import { defineConfig } from '@playwright/test'
import browser from './playwright.config'

const baseURL = 'http://127.0.0.1:4191'
export default defineConfig({
  ...browser,
  testDir: './verification',
  testMatch: '**/desktop*.test.ts',
  outputDir: 'tmp/desktop-tests',
  use: { ...browser.use, baseURL },
  webServer: {
    command: 'npm run preview -- --mode desktop --outDir dist-desktop --host 127.0.0.1 --port 4191 --strictPort',
    url: baseURL,
  },
})
