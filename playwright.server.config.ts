import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests of the real thing: the production build, service worker included, on the real
 * server with a Postgres database. For what the demo can't show: a band on several devices, and
 * going offline. Needs an empty (or its own earlier) database in E2E_DATABASE_URL:
 *
 *   E2E_DATABASE_URL=postgres://user:password@localhost:5432/gigboy_e2e npm run test:e2e:server
 */
const databaseUrl = process.env.E2E_DATABASE_URL;
if (!databaseUrl) throw new Error('Set E2E_DATABASE_URL to a Postgres database these tests may fill.');

const PORT = 6170;

export default defineConfig({
  testDir: 'e2e-server',
  testMatch: '**/*.e2e.ts',
  fullyParallel: true,
  workers: 2, // the count-in is timed: don't starve it
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    trace: 'retain-on-failure',
    launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined },
  },
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // The server serves the app from dist, so that's where this builds it.
    command: 'vite build --logLevel warn && tsx server/db/migrate.ts && tsx server/db/bootstrapAdmin.ts && tsx server/index.ts',
    env: {
      VITE_BASE: '/',
      DATABASE_URL: databaseUrl,
      SESSION_SECRET: 'only-for-tests',
      ATTACHMENTS_DIR: 'test-results/.attachments',
      ADMIN_EMAIL: 'admin@example.com',
      ADMIN_PASSWORD: 'only-for-tests',
      TRUST_PROXY: '1', // each test comes in through a connection of its own, see connection.ts
      PORT: String(PORT),
    },
    url: `http://localhost:${PORT}/api/time`,
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
  },
});
