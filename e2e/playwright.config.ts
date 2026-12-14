import { defineConfig, devices } from '@playwright/test';

import { WEB_URL } from './stack.ts';

const ci = process.env['CI'] === 'true';

/**
 * End-to-end tests against the real web app and API, backed by throwaway Postgres and Redis
 * containers (global-setup.ts). Locally they run in the installed Chrome; CI installs Chromium.
 * The extension tests always use Playwright's Chromium (`playwright install chromium`), since
 * branded Chrome no longer loads unpacked extensions from the command line.
 */
export default defineConfig({
  testDir: './tests',
  globalSetup: './global-setup.ts',
  fullyParallel: true,
  forbidOnly: ci,
  retries: 0,
  ...(ci ? { workers: 2 } : {}),
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 30_000,
  use: {
    baseURL: WEB_URL,
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
    ...(ci ? {} : { channel: 'chrome' }),
  },
});
