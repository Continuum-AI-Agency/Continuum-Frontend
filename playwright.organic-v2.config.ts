import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { defineConfig } from '@playwright/test';
import { installedChrome } from './e2e/support/installedChrome';
import { frontendEnv, localStackStatus } from './e2e/support/organicV2/env';
import { assertRunId, FE_ORIGIN, FE_PORT, requireRunDir } from './e2e/support/organicV2/plan';

// organic:v2:workspace:e2e:bench — the Organic V2 workspace journey in Google Chrome, in Spanish,
// against the LOCAL Supabase stack, this checkout's Frontend (next dev on :3047) and the bench's
// own Backend (:4047, egress fenced, generator faked at the run queue's seam). See
// docs/organic-v2-browser-validation.md for the runbook, the fences and what stays unexercised.
//
// RUN_DIR (required) bounds every byte of evidence: Playwright output, screenshots, report.json,
// backend.log. OV2_RUN_ID is minted once here and inherited by the workers, so the whole run uses
// one synthetic brand and user.

const runDir = requireRunDir(process.env);
process.env.OV2_RUN_ID ??= `ov2-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
assertRunId(process.env.OV2_RUN_ID);
const status = localStackStatus();

export default defineConfig({
  testDir: './e2e',
  testMatch: /organic-v2-workspace\.bench\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  reporter: [['list'], ['json', { outputFile: path.join(runDir, 'playwright.json') }]],
  outputDir: path.join(runDir, 'playwright'),
  globalSetup: './e2e/support/organicV2/globalSetup.ts',
  timeout: 15 * 60_000,
  expect: { timeout: 45_000 },
  use: {
    baseURL: FE_ORIGIN,
    // A control that never answers fails its step here, not at the 15-minute test limit.
    actionTimeout: 120_000,
    ...installedChrome(),
    headless: true,
    locale: 'es-CO',
    timezoneId: 'America/Bogota',
    colorScheme: 'light',
    viewport: { width: 1440, height: 900 },
    // Off: a trace records request headers, and every Backend call carries the user's bearer.
    trace: 'off',
    video: 'off',
    screenshot: 'off',
    serviceWorkers: 'block',
  },
  webServer: {
    // Match FE_ORIGIN so locale rewrites stay inside Next on loopback.
    command: 'next dev --webpack --hostname localhost',
    env: frontendEnv(status),
    port: FE_PORT,
    reuseExistingServer: false,
    timeout: 600_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
