import { defineConfig, devices } from '@playwright/test';

/**
 * Browser smoke tests against the demo build (seeded sample band, no backend).
 * Run with `npm run test:e2e`; first time: `npx playwright install chromium`.
 * Set PW_CHROMIUM_PATH to use an already-installed Chromium instead.
 */
const PORT = 4174;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    launchOptions: {
      executablePath: process.env.PW_CHROMIUM_PATH || undefined,
      // A fake microphone, so the tuner can start listening.
      args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `vite build --outDir dist-e2e --logLevel warn && vite preview --outDir dist-e2e --port ${PORT} --strictPort`,
    env: { VITE_DEMO: 'true', VITE_DEMO_AUTOLOGIN: 'true', VITE_BASE: '/' },
    url: `http://localhost:${PORT}`,
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
  },
});
