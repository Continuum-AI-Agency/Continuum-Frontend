import { defineConfig, devices } from '@playwright/test';
import { benchBrowserChannel } from '../support/prodEnv';

// The planner's failure screens (o1 to o6), drawn by the dev-only harness
// (/es/planner-failures, src/app/[locale]/(dev)/planner-failures) with the real components on
// invented data, screenshotted against Playwright's own baselines in ./__screenshots__.
// No session, no Backend: the harness answers nothing and every planner request waits.
//
//   bunx playwright test --config e2e/planner-visual/playwright.config.ts
//   bunx playwright test --config e2e/planner-visual/playwright.config.ts --update-snapshots
//
// Its own dev server on its own port and dist dir (the page only exists in development).

const PORT = process.env.PLANNER_VISUAL_PORT ?? '3148';
const baseURL = process.env.PLAYWRIGHT_BASE_URL || `http://localhost:${PORT}`;

export default defineConfig({
  testDir: '.',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: 'list',
  timeout: 10 * 60_000,
  snapshotPathTemplate: '{testDir}/__screenshots__/{projectName}/{arg}{ext}',
  use: {
    baseURL,
    reducedMotion: 'reduce',
    timezoneId: 'America/Mexico_City',
    locale: 'es-MX',
    trace: 'off',
    video: 'off',
  },
  projects: [
    {
      name: 'light',
      use: {
        ...devices['Desktop Chrome'],
        ...benchBrowserChannel(),
        viewport: { width: 1440, height: 1000 },
        colorScheme: 'light',
      },
    },
  ],
  webServer: {
    command: 'bun run dev',
    cwd: '../..',
    env: {
      NEXT_DIST_DIR: process.env.PLANNER_VISUAL_DIST_DIR ?? '.next/planner-visual',
      NEXT_TSCONFIG_PATH: process.env.NEXT_TSCONFIG_PATH ?? 'tsconfig.e2e.json',
      PORT,
    },
    url: `${baseURL}/es/planner-failures?shot=o3&lang=es`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
