import { defineConfig, devices } from '@playwright/test';
import { musicBrowserInputs } from './e2e/support/organicMusicBench';

const { config } = musicBrowserInputs();
export default defineConfig({
  testDir: './e2e',
  testMatch: 'organic-music.bench.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  forbidOnly: true,
  outputDir: `${config.outputDir}/playwright-output`,
  reporter: [['list'], ['json', { outputFile: `${config.outputDir}/playwright.json` }]],
  use: {
    actionTimeout: 15_000,
    baseURL: config.frontendUrl,
    storageState: config.storageState,
    timezoneId: 'UTC',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    serviceWorkers: 'block',
    ...devices['Desktop Chrome'],
    launchOptions: {
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'],
    },
  },
  // Servers and fixtures are prerequisites; this bench never starts a production-wired app.
});
