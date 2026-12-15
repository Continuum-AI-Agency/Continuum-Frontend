import { defineConfig, devices } from '@playwright/test';
import { benchBrowserChannel } from '../support/prodEnv';

// Ejecutar against its owner-approved mockup (2026-12-15) and an overlap audit across widths,
// themes, languages and both views, on the dev-only harness (/live-execute, page.dev.tsx).
// Invented fixtures only; no session, no Backend.
//
//   EXECUTE_SHOTS_DIR=<dir> [EXECUTE_REFERENCE=<mockup.html>] bun run live:execute:check
//
// The mockup is kept outside the repo (it shows a client's figures); without EXECUTE_REFERENCE the
// pixel comparison is skipped and only the audit runs. Screenshots and the JSON report go to
// EXECUTE_SHOTS_DIR, never into the repo.
//
// Its own dev server on its own port and dist dir, so it never contends with a developer's
// `bun run dev` (the page only exists while NODE_ENV is development).

const PORT = process.env.LIVE_EXECUTE_PORT ?? '3151';
const baseURL = process.env.PLAYWRIGHT_BASE_URL || `http://localhost:${PORT}`;

export default defineConfig({
  testDir: '.',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: 'list',
  timeout: 30 * 60_000,
  expect: { timeout: 15_000 },
  use: {
    ...devices['Desktop Chrome'],
    ...benchBrowserChannel(),
    baseURL,
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    timezoneId: 'UTC',
    locale: 'es-ES',
    trace: 'off',
    video: 'off',
  },
  webServer: {
    command: 'bun run dev',
    cwd: '../..',
    env: {
      NEXT_DIST_DIR: process.env.LIVE_EXECUTE_DIST_DIR ?? '.next/live-execute',
      NEXT_TSCONFIG_PATH: process.env.NEXT_TSCONFIG_PATH ?? 'tsconfig.e2e.json',
      PORT,
    },
    url: `${baseURL}/live-execute?lang=es`,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
