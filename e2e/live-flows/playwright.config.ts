import { defineConfig, devices } from '@playwright/test';

// Live flows: the launch's safety net for the flows the owner cares about most, on the REAL
// /dashboard page (LiveShell, the real header, chat and canvas), signed in with a session no
// Supabase ever issued and fed invented data (./mock). Nothing leaves the machine:
//   - the Next server's own reads (the session check, app_shell, Now on the server) go to the mock
//     server (./mock/server.ts), which NEXT_PUBLIC_SUPABASE_URL and API_URL point at;
//   - the browser's reads are answered in the page by the same handler (./fixtures.ts), so a test
//     can hold an answer (the three steps of «Aplicando…») or change it (the re-read);
//   - any other request the page makes is aborted.
//
//   bunx playwright test -c e2e/live-flows/playwright.config.ts                  every spec
//   bunx playwright test -c e2e/live-flows/playwright.config.ts ahora-adaptive   one spec
//   LIVE_FLOWS_PORT=3493 LIVE_FLOWS_MOCK_PORT=3494   the two ports (defaults)
//
// Its own dev server, dist dir and ports, so it never reuses a developer's `bun run dev` (which
// talks to a real Supabase).

const PORT = process.env.LIVE_FLOWS_PORT ?? '3493';
const MOCK_PORT = process.env.LIVE_FLOWS_MOCK_PORT ?? '3494';
const MOCK_ORIGIN = `http://127.0.0.1:${MOCK_PORT}`;
const baseURL = `http://localhost:${PORT}`;

process.env.LIVE_FLOWS_MOCK_ORIGIN = MOCK_ORIGIN;
process.env.LIVE_FLOWS_BASE_URL = baseURL;

/** A publishable key's shape; the mock never reads it. */
const ANON_KEY = 'sb_publishable_live-flows-e2e';

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  workers: Number(process.env.LIVE_FLOWS_WORKERS ?? 1),
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list']],
  timeout: 120_000,
  expect: { timeout: 20_000 },
  outputDir: '../../test-results/live-flows',
  use: {
    ...devices['Desktop Chrome'],
    baseURL,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    contextOptions: { reducedMotion: 'reduce' },
    timezoneId: 'America/Mexico_City',
    locale: 'es-MX',
    trace: 'retain-on-failure',
    video: 'off',
  },
  webServer: [
    {
      command: 'bun e2e/live-flows/mock/server.ts',
      cwd: '../..',
      env: {
        LIVE_FLOWS_MOCK_PORT: MOCK_PORT,
        LIVE_FLOWS_MOCK_LOG: process.env.LIVE_FLOWS_MOCK_LOG ?? '',
      },
      url: `${MOCK_ORIGIN}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: 'pipe',
      stderr: 'pipe',
    },
    {
      command: 'bun run dev',
      cwd: '../..',
      env: {
        NEXT_DIST_DIR: process.env.LIVE_FLOWS_DIST_DIR ?? '.next/live-flows',
        NEXT_TSCONFIG_PATH: process.env.NEXT_TSCONFIG_PATH ?? 'tsconfig.e2e.json',
        PORT,
        NEXT_TELEMETRY_DISABLED: '1',
        NEXT_PUBLIC_SUPABASE_URL: MOCK_ORIGIN,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON_KEY,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY: ANON_KEY,
        NEXT_PUBLIC_API_URL: MOCK_ORIGIN,
        API_URL: MOCK_ORIGIN,
        NEXT_PUBLIC_SITE_URL: baseURL,
      },
      url: `${baseURL}/login`,
      reuseExistingServer: false,
      timeout: 300_000,
      stdout: 'pipe',
      stderr: 'pipe',
    },
  ],
});
