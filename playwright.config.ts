import { defineConfig, devices } from '@playwright/test';
import { localFixtureAppOrigin } from './tests/e2e/fixture-env';

const connected = process.env.PADELHUB_AUTH_E2E === '1';
const baseURL = connected
  ? localFixtureAppOrigin()
  : (process.env.CI ? 'http://127.0.0.1:3100' : 'http://localhost:3100');
const { hostname, port } = new URL(baseURL);

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    launchOptions: process.env.PLAYWRIGHT_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }
      : undefined,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    // CI already built the app in `npm run check`. Avoid concurrent dev compilation
    // and Fast Refresh manifest writes while browser workers navigate between routes.
    command: process.env.CI
      ? `node scripts/sync-heic-assets.mjs && npm run start -- --hostname ${hostname} --port ${port}`
      : `npm run dev -- --hostname ${hostname} --port ${port}`,
    url: `${baseURL}/en`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
