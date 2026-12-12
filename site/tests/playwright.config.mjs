// Browser checks for the website (site/) and the demo (demo/). Everything runs locally:
// a tiny static server on 127.0.0.1 and a headless Chromium. Run with `npm test` from site/tests.
import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.SITE_TEST_PORT || 8957);

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.mjs',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  // On GitHub, failures are also shown as notes on the changed lines of the pull request.
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  // Keep traces and screenshots out of the repository when they are written.
  outputDir: process.env.SITE_TEST_OUTPUT || 'test-results',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command: 'node serve.mjs',
    url: `http://127.0.0.1:${PORT}/site/index.html`,
    reuseExistingServer: !process.env.CI,
    env: { SITE_TEST_PORT: String(PORT) },
  },
});
