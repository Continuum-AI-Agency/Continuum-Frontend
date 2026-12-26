// The bench's isolated runtime: the local stack (refused unless loopback), the bench's own Backend
// on BE_PORT with the egress-fence preload, and the Frontend env. Nothing here prints a key value;
// only key NAMES ever reach a log.

import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { livePlaywrightRuns, redisKeysToBlank } from '../publishTargetsBench';
import {
  assertLoopback,
  BE_PORT,
  BE_URL,
  BENCH,
  FE_ORIGIN,
  FE_PORT,
  TAP_PORT,
  TAP_URL,
} from './plan';

const FRONTEND_DIR = path.resolve(__dirname, '../../..');
const ROOT = path.resolve(FRONTEND_DIR, '..');
const BACKEND_DIR = path.join(ROOT, 'Continuum-Backend');

export type StackStatus = {
  API_URL: string;
  ANON_KEY: string;
  SERVICE_ROLE_KEY: string;
  DB_URL: string;
};

/** `supabase status -o env` for this checkout's workdir; refuses a non-loopback API or DB. */
export function localStackStatus(): StackStatus {
  const raw = execFileSync('supabase', ['status', '-o', 'env', '--workdir', '.'], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const values: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
    if (match?.[1] && match[2] !== undefined) values[match[1]] = match[2];
  }
  const status = {
    API_URL: assertLoopback('API_URL', values.API_URL),
    DB_URL: assertLoopback('DB_URL', values.DB_URL),
    ANON_KEY: values.ANON_KEY ?? '',
    SERVICE_ROLE_KEY: values.SERVICE_ROLE_KEY ?? '',
  };
  if (!status.ANON_KEY || !status.SERVICE_ROLE_KEY) {
    throw new Error(`[${BENCH}] the local stack is not up: \`bun run supabase:start\`.`);
  }
  return status;
}

function listening(port: number): string[] {
  try {
    return execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], {
      encoding: 'utf8',
    })
      .split('\n')
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** This process and the wrappers that launched it (`bunx playwright test` → node → runner). */
function ancestors(): Set<number> {
  const seen = new Set<number>([process.pid]);
  let pid = process.pid;
  for (let depth = 0; depth < 8 && pid > 1; depth++) {
    try {
      pid = Number(execFileSync('ps', ['-o', 'ppid=', '-p', String(pid)], { encoding: 'utf8' }));
    } catch {
      break;
    }
    if (!Number.isInteger(pid) || pid <= 1) break;
    seen.add(pid);
  }
  return seen;
}

/** Refuses a taken port, another live Playwright run, or an off-box API URL in this shell. */
export function preflight(ports: number[] = [FE_PORT, BE_PORT, TAP_PORT]): void {
  for (const port of ports) {
    if (listening(port).length > 0)
      throw new Error(`[${BENCH}] port ${port} is taken; stop it first.`);
  }
  const own = ancestors();
  const others = livePlaywrightRuns().filter((pid) => !own.has(Number(pid)));
  if (others.length > 0) {
    throw new Error(
      `[${BENCH}] another Playwright run is live (${others.length}); run one at a time.`,
    );
  }
  for (const key of [
    'NEXT_PUBLIC_API_URL',
    'API_URL',
    'NEXT_PUBLIC_SUPABASE_URL',
    'SUPABASE_URL',
  ]) {
    const value = process.env[key];
    if (value) assertLoopback(key, value);
  }
}

/** The Frontend's env: the local stack, this bench's Backend, every cache key blanked. */
export function frontendEnv(status: StackStatus): Record<string, string> {
  const blanks = Object.fromEntries(redisKeysToBlank().map((key) => [key, '']));
  return {
    ...blanks,
    PORT: String(FE_PORT),
    NEXT_DIST_DIR: '.next/organic-v2-e2e',
    NEXT_TSCONFIG_PATH: 'tsconfig.e2e.json',
    NEXT_TELEMETRY_DISABLED: '1',
    NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: status.ANON_KEY,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY: status.ANON_KEY,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_OR_ANON_KEY: status.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
    NEXT_PUBLIC_API_URL: BE_URL,
    API_URL: BE_URL,
    API_BASE_URL: BE_URL,
    NEXT_PUBLIC_APP_URL: FE_ORIGIN,
    NEXT_PUBLIC_POSTHOG_KEY: '',
    NEXT_PUBLIC_SENTRY_DSN: '',
    SENTRY_DSN: '',
  };
}

function signalGroup(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-pid, signal);
  } catch {
    try {
      process.kill(pid, signal);
    } catch {
      // already gone
    }
  }
}

async function healthy(url: string): Promise<boolean> {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(2_000) })).ok;
  } catch {
    return false;
  }
}

export type BenchBackend = { stop: () => Promise<void> };

/**
 * This checkout's Backend on BE_PORT against the local stack: workers off, cache keys removed,
 * Supabase keys local, and the egress-fence preload in front of App/Index.ts. Output goes to
 * RUN_DIR/backend.log only.
 */
export async function startBenchBackend(
  status: StackStatus,
  runDir: string,
): Promise<BenchBackend> {
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? '',
    HOME: process.env.HOME ?? '',
    TMPDIR: path.join(runDir, 'tmp'),
    INTEGRATIONS_DOMAIN: 'localhost',
    SECRET_KEY: randomBytes(32).toString('hex'),
    ORGANIC_TOOL_APPROVAL_SECRET: randomBytes(32).toString('hex'),
    META_APP_ID: 'local-only',
    META_APP_SECRET: 'local-only',
    GOOGLE_CLIENT_ID: 'local-only',
    GOOGLE_CLIENT_SECRET: 'local-only',
    VERTEX_PROJECT_ID: 'offline',
    SUPABASE_URL: status.API_URL,
    SUPABASE_PROJECT_URL: status.API_URL,
    SUPABASE_ANON_KEY: status.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
    SUPABASE_DB_URL: status.DB_URL,
    PORT: String(BE_PORT),
    HOST: '127.0.0.1',
    ALLOWED_ORIGINS: [FE_ORIGIN, `http://127.0.0.1:${FE_PORT}`].join(','),
    APP_PUBLIC_URL: FE_ORIGIN,
    MCP_JOB_WORKER_ENABLED: 'false',
    BACKGROUND_WORKERS_ENABLED: 'false',
    ORGANIC_JOB_WORKER_ENABLED: 'false',
    JAINA_REPORT_ARTIFACT_WORKER_ENABLED: 'false',
    BRAND_REPORT_JOB_WORKER_ENABLED: 'false',
    STRATEGIC_RECONCILER_ENABLED: 'false',
    PREVIEW_RECONCILER_DISABLED: 'true',
    OV2_TAP_PORT: String(TAP_PORT),
    OV2_BACKEND_DIR: BACKEND_DIR,
  };
  for (const key of ['SUPABASE_URL', 'SUPABASE_DB_URL', 'ALLOWED_ORIGINS'] as const) {
    for (const value of env[key]?.split(',') ?? []) assertLoopback(key, value);
  }
  const preload = path.join(FRONTEND_DIR, 'e2e/support/organicV2/backendPreload.ts');
  fs.mkdirSync(path.join(runDir, 'tmp'), { recursive: true });
  const logFile = path.join(runDir, 'backend.log');
  fs.writeFileSync(logFile, '');
  const child: ChildProcess = spawn(
    'bun',
    ['--no-env-file', '--preload', preload, 'App/Index.ts'],
    {
      cwd: BACKEND_DIR,
      detached: true,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const append = (chunk: Buffer) => fs.appendFileSync(logFile, chunk);
  child.stdout?.on('data', append);
  child.stderr?.on('data', append);
  let exited = false;
  child.once('exit', () => {
    exited = true;
  });
  const pid = child.pid;
  if (!pid) throw new Error(`[${BENCH}] the Backend did not spawn.`);
  const stop = async () => {
    if (exited) return;
    signalGroup(pid, 'SIGTERM');
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        signalGroup(pid, 'SIGKILL');
        resolve(null);
      }, 8_000);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve(null);
      });
    });
  };
  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline) {
    if ((await healthy(`${BE_URL}/healthz`)) && (await healthy(`${TAP_URL}/health`)))
      return { stop };
    if (exited) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  await stop();
  throw new Error(`[${BENCH}] the Backend never became healthy; see RUN_DIR/backend.log.`);
}

export function pinnedRevisions(): Record<string, string> {
  const head = (cwd: string) => {
    try {
      return execFileSync('git', ['-C', cwd, 'rev-parse', '--short=12', 'HEAD'], {
        encoding: 'utf8',
      }).trim();
    } catch {
      return 'unknown';
    }
  };
  return { root: head(ROOT), frontend: head(FRONTEND_DIR), backend: head(BACKEND_DIR) };
}
