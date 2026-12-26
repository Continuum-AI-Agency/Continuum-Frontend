// Global setup for organic:v2:workspace:e2e:bench. Playwright starts the Frontend web server
// (which owns FE_PORT and refuses a taken one) before this runs, so the port check here covers the
// Backend and tap ports. The Backend is this run's own process; teardown stops it.

import fs from 'node:fs';
import path from 'node:path';
import { localStackStatus, pinnedRevisions, preflight, startBenchBackend } from './env';
import { BE_PORT, BENCH, FE_ORIGIN, requireRunDir, TAP_PORT } from './plan';

export default async function globalSetup(): Promise<() => Promise<void>> {
  const runDir = requireRunDir(process.env);
  fs.mkdirSync(runDir, { recursive: true });
  preflight([BE_PORT, TAP_PORT]);
  const status = localStackStatus();
  fs.writeFileSync(
    path.join(runDir, 'run.json'),
    `${JSON.stringify(
      {
        bench: BENCH,
        runId: process.env.OV2_RUN_ID,
        startedAt: new Date().toISOString(),
        revisions: pinnedRevisions(),
        frontend: FE_ORIGIN,
        backendPort: BE_PORT,
        tapPort: TAP_PORT,
      },
      null,
      2,
    )}\n`,
  );
  const backend = await startBenchBackend(status, runDir);
  return () => backend.stop();
}
