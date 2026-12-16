import { defineConfig, devices } from '@playwright/test';

const externalBaseUrl = (
  process.env.PLAYWRIGHT_BASE_URL ||
  process.env.SITE_URL ||
  ''
).replace(/\/+$/, '');

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: {
    timeout: 12_000,
  },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: externalBaseUrl || 'http://localhost:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          args: ['--no-proxy-server'],
        },
      },
    },
    {
      name: 'firefox',
      timeout: 120_000,
      testMatch: /(baseline|responsive-layout)\.spec\.ts/,
      use: {
        ...devices['Desktop Firefox'],
        launchOptions: {
          firefoxUserPrefs: {
            'network.proxy.type': 0,
          },
        },
      },
    },
    {
      name: 'webkit',
      timeout: 120_000,
      testMatch: /(baseline|responsive-layout)\.spec\.ts/,
      use: {
        ...devices['Desktop Safari'],
      },
    },
  ],
  ...(externalBaseUrl
    ? {}
    : {
        webServer: {
          command: 'npm run preview',
          url: 'http://localhost:4173',
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
          timeout: 30_000,
        },
      }),
});
