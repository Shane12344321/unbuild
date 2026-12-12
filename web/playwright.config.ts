import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:5194';

export default defineConfig({
  testDir: './tests',
  workers: 1,
  preserveOutput: 'failures-only',
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    channel: 'chrome',
    headless: true,
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --port 5194 --host 127.0.0.1 --strictPort',
    url: baseURL,
  },
});
