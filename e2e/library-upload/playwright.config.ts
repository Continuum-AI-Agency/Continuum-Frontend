import { defineConfig, devices } from '@playwright/test';

// Started by cloudbuild.yaml, which brings up the storage server and gateway.ts first.
export default defineConfig({
  testDir: '.',
  workers: 1,
  retries: 0,
  reporter: 'list',
  timeout: 180_000,
  expect: { timeout: 120_000 },
  use: { ...devices['Desktop Chrome'], baseURL: 'https://app.test', ignoreHTTPSErrors: true },
});
