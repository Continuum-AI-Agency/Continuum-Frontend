import { loadEnvConfig } from '@next/env';
import { defineConfig, devices } from '@playwright/test';
import { installedChrome } from './e2e/support/installedChrome';

// Harness for `drive:import:e2e:bench`.
//
// No Supabase, no Backend, no Google: the spec answers the Backend's Drive routes with
// page.route and the dev-preview harness stands in for Google's Picker iframe. Everything
// between (button, hook, API layer, Zod contracts, consent popup, queue, dialog) is real.
// `NEXT_PUBLIC_API_URL` points at a dead port so nothing reaches a Backend left running.

loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

const PORT = process.env.DRIVE_IMPORT_E2E_PORT ?? '3137';
const baseURL = process.env.PLAYWRIGHT_BASE_URL || `http://127.0.0.1:${PORT}`;
const backendURL = `http://127.0.0.1:${process.env.DRIVE_IMPORT_DEAD_PORT ?? '4497'}`;

export default defineConfig({
  testDir: './e2e',
  testMatch: /drive-import\.bench\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: 'list',
  timeout: 300_000,
  expect: { timeout: 30_000 },
  use: {
    baseURL,
    trace: 'retain-on-failure',
    video: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], ...installedChrome() } }],
  webServer: {
    command: 'bun run dev',
    env: {
      NEXT_DIST_DIR: '.next/drive-import-e2e',
      NEXT_TSCONFIG_PATH: 'tsconfig.e2e.json',
      PORT,
      NEXT_PUBLIC_API_URL: backendURL,
    },
    url: baseURL,
    reuseExistingServer: false,
    timeout: 240_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
