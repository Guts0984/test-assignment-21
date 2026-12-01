import { defineConfig, devices } from '@playwright/test';

/** The five journeys of the assignment, on a phone-sized screen, against the real stack. */
export default defineConfig({
  testDir: 'e2e',
  // A test that needs a second attempt is a failing test.
  retries: 0,
  workers: 2,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  forbidOnly: true,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:8180',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'phone',
      use: { ...devices['Desktop Chrome'], viewport: { width: 375, height: 812 } },
    },
  ],
});
