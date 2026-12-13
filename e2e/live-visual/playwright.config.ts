import { defineConfig, devices } from '@playwright/test';
import { benchBrowserChannel } from '../support/prodEnv';

// The Live visual safety net: the dev-only gallery (/en/live-gallery, src/components/live/__gallery__)
// screenshotted per item in light, dark and phone (390px) against Playwright's own baselines in
// ./__screenshots__, plus an axe pass per item. Invented fixtures only; no session, no Backend.
//
//   bun run live:gallery:shots               compare against the baselines
//   bun run live:gallery:shots --update-snapshots   (re)write them after an intended change
//   bun run live:a11y                        axe per item, light and dark
//
// Its own dev server on its own port and dist dir, so it never contends with a developer's
// `bun run dev` (the page only exists while NODE_ENV is development: page.dev.tsx).

const PORT = process.env.LIVE_VISUAL_PORT ?? '3147';
const baseURL = process.env.PLAYWRIGHT_BASE_URL || `http://localhost:${PORT}`;

const desktop = {
  ...devices['Desktop Chrome'],
  ...benchBrowserChannel(),
  viewport: { width: 1440, height: 1000 },
};

export default defineConfig({
  testDir: '.',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: 'list',
  timeout: 30 * 60_000,
  snapshotPathTemplate: '{testDir}/__screenshots__/{projectName}/{arg}{ext}',
  expect: {
    timeout: 15_000,
    toHaveScreenshot: {
      animations: 'disabled',
      caret: 'hide',
      maxDiffPixelRatio: 0.01,
      scale: 'css',
    },
  },
  use: {
    baseURL,
    reducedMotion: 'reduce',
    timezoneId: 'UTC',
    locale: 'en-US',
    trace: 'off',
    video: 'off',
  },
  projects: [
    { name: 'light', use: { ...desktop, colorScheme: 'light' } },
    { name: 'dark', use: { ...desktop, colorScheme: 'dark' } },
    {
      name: 'mobile',
      testMatch: /gallery\.visual\.spec\.ts/,
      use: {
        ...devices['Pixel 7'],
        ...benchBrowserChannel(),
        viewport: { width: 390, height: 844 },
        colorScheme: 'light',
      },
    },
  ],
  webServer: {
    command: 'bun run dev',
    cwd: '../..',
    env: {
      NEXT_DIST_DIR: process.env.LIVE_VISUAL_DIST_DIR ?? '.next/live-visual',
      NEXT_TSCONFIG_PATH: process.env.NEXT_TSCONFIG_PATH ?? 'tsconfig.e2e.json',
      PORT,
    },
    url: `${baseURL}/en/live-gallery?lang=en&only=metric_hero`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
