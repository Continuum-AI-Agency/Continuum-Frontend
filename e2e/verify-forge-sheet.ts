import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statfsSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { createBenchRecorder } from './support/benchRecorder';
import { app, auth, checkDisk, localOrigins, scenarios, widths } from './support/forgeSheet';
import type { verifyCase } from './support/forgeSheetJourney';

const publisher =
  '/home/claighmor/Documents/Codex/2026-10-20/we-need-to-find-out-where/outputs/publish-artifacts.py';
const run = crypto.randomUUID();
const staging = '/tmp/' + run;
const destination = 'gs://continuum-production-477821-creative-benchmarks/forge-sheet/' + run + '/';
const recorder = createBenchRecorder('verify:forge-sheet', [
  'Fixture API, local GoTrue, Chrome. No deployed acceptance.',
]);
const gitEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')),
);
function revision(dir: string) {
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', dir, ...args], { env: gitEnv, encoding: 'utf8' }).trim();
  return {
    sha: git('rev-parse', 'HEAD'),
    dirty: Boolean(git('status', '--porcelain', '--ignore-submodules=none')),
  };
}

function disk(starting = false) {
  for (const path of ['.', '/tmp']) {
    const fs = statfsSync(path);
    checkDisk(fs.bavail * fs.bsize, starting);
  }
}
function preflight() {
  disk(true);
  localOrigins(process.env);
  if (!existsSync('.env.local')) throw new Error('Missing local fixture environment');
  const env = parseEnv(readFileSync('.env.local', 'utf8'));
  const origins = localOrigins(env);
  const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (
    env.NEXT_PUBLIC_SUPABASE_URL !== auth ||
    !key ||
    !env.SUPABASE_SERVICE_ROLE_KEY ||
    (env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY &&
      env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY !== key)
  )
    throw new Error('Missing isolated local auth keys');
  return {
    ...origins,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: key,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY: key,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_OR_ANON_KEY: key,
    SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
  };
}

type Result = Awaited<ReturnType<typeof verifyCase>>;
async function coldStart(round: number, env: ReturnType<typeof preflight>, results: Result[]) {
  const { chromium } = await import('playwright');
  const { verifyCase } = await import('./support/forgeSheetJourney');
  const unit = 'forge-sheet-' + run + '-' + round;
  // The application and its descendants inherit a loopback-only cgroup. No unrestricted fallback.
  const next = Bun.spawn(
    [
      'systemd-run',
      '--user',
      '--scope',
      '--quiet',
      '--unit=' + unit,
      '-p',
      'IPAddressDeny=any',
      '-p',
      'IPAddressAllow=localhost',
      'node',
      require.resolve('next/dist/bin/next'),
      'dev',
      '--hostname',
      '127.0.0.1',
      '--port',
      '3115',
    ],
    {
      env: {
        ...env,
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR,
        DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS,
        NEXT_TELEMETRY_DISABLED: '1',
        NEXT_DIST_DIR: '.next/' + unit,
        NEXT_TSCONFIG_PATH: 'tsconfig.e2e.json',
      },
      stdout: 'ignore',
      stderr: 'ignore',
    },
  );
  let low = false;
  function stop() {
    if (next.exitCode === null) {
      try {
        execFileSync('systemctl', ['--user', 'stop', unit + '.scope'], {
          stdio: 'ignore',
          timeout: 10_000,
        });
      } finally {
        if (next.exitCode === null) next.kill();
      }
    }
  }
  const monitor = setInterval(() => {
    try {
      disk();
    } catch {
      low = true;
      stop();
    }
  }, 2000);
  try {
    const deadline = Date.now() + 180_000;
    while (true) {
      if (low || next.exitCode !== null || Date.now() > deadline)
        throw new Error('Isolated Next unavailable');
      try {
        await fetch(app, { redirect: 'manual', signal: AbortSignal.timeout(2000) });
        break;
      } catch {
        await Bun.sleep(500);
      }
    }
    const browser = await chromium.launch({
      channel: 'chrome',
      args: [
        '--disable-background-networking',
        '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      ],
    });
    try {
      for (const width of widths)
        for (const scenario of scenarios) {
          if (low || next.exitCode !== null) throw new Error('Isolated server stopped');
          const name = [round, width, scenario].join('-');
          const result = await verifyCase(browser, width, scenario, (phase, bytes) => {
            disk();
            if (bytes.length > 8 * 1024 ** 2) throw new Error('Screenshot exceeded budget');
            writeFileSync(staging + '/' + name + '-' + phase + '.png', bytes, { flag: 'wx' });
          });
          results.push(result);
          recorder.record(name, result.grade, result.failed ?? undefined);
        }
    } finally {
      await browser.close();
    }
    if (low) throw new Error('Disk safety floor reached');
  } finally {
    clearInterval(monitor);
    stop();
    await next.exited;
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (
    args.length > 1 ||
    (args.length === 1 && !['--preflight-only', '--run-and-publish'].includes(args[0] ?? ''))
  )
    throw new Error('Unknown flag');
  const env = preflight();
  if (args[0] !== '--run-and-publish') {
    recorder.record(
      'preflight only',
      'PASS',
      'No browser, network, publication or release evidence.',
    );
    return;
  }
  if (!existsSync(publisher)) throw new Error('Missing artifact publisher');
  const root = revision('..');
  const frontend = revision('.');
  if (root.dirty || frontend.dirty)
    throw new Error('Missing clean paired checkout. No evidence generated.');
  if (
    await fetch(app, { redirect: 'manual', signal: AbortSignal.timeout(1500) }).then(
      () => true,
      () => false,
    )
  )
    throw new Error('Local app port already in use');
  Object.assign(process.env, env);
  const results: Result[] = [];
  console.log(
    JSON.stringify({ owner: 'Forge', run, staging, destination, budgetMiB: 256, root, frontend }),
  );
  mkdirSync(staging, { mode: 0o700 });
  let complete = false;
  try {
    for (const round of [1, 2]) await coldStart(round, env, results);
    complete = results.length === 2 * widths.length * scenarios.length;
  } catch {
    recorder.record('cold start', 'FAIL', 'Isolated Chrome journey incomplete');
  }
  const clean =
    !root.dirty &&
    !frontend.dirty &&
    [revision('..'), revision('.')].every(
      (end, i) => !end.dirty && end.sha === [root.sha, frontend.sha][i],
    );
  if (!clean) recorder.record('revision', 'FAIL', 'Dirty or changed source');
  {
    // Only sanitized events and cropped fixture checks. Never capture cookies, bodies or raw traces.
    writeFileSync(staging + '/trace.json', JSON.stringify({ root, frontend, complete, results }));
    writeFileSync(staging + '/.artifact-staging', '');
    execFileSync('python3', ['-I', publisher, staging, destination, '--tar', '--apply'], {
      stdio: 'ignore',
    });
    const receipt = JSON.parse(readFileSync(staging + '/.gcs-receipt.json', 'utf8'));
    const object = receipt.objects?.[0];
    if (
      object?.uri !== destination + run + '.tar.zst' ||
      !object.generation ||
      !object.md5Hash ||
      !object.size
    )
      throw new Error('Invalid custody receipt');
    const { uri, generation, md5Hash, size } = object;
    for (const { trace, ...result } of results.slice(0, widths.length * scenarios.length)) {
      const pair = results.filter(
        (r) => r.viewport === result.viewport && r.scenario === result.scenario,
      );
      const repeated =
        pair.length === 2 &&
        pair.every((r) => !r.external && r.failed === result.failed && r.grade === result.grade);
      const eligible =
        complete && clean && repeated && (result.grade === 'FAIL' || !recorder.failed());
      console.log(
        JSON.stringify({
          ...result,
          revision: frontend.sha,
          root: root.sha,
          source: 'local-fixture',
          coldStarts: pair.length,
          evidence: { uri, generation: String(generation), md5Hash, size },
          ...(!eligible ? { ineligible: true } : {}),
        }),
      );
    }
  }
  if (!complete || recorder.failed()) process.exitCode = 1;
}

try {
  await main();
} catch (error) {
  const reason = existsSync(staging)
    ? 'Verification or custody failed. Retain staging and triage within 24 hours.'
    : error instanceof Error &&
        /^(50 GiB|Unexpected |Missing |Hosted Forge|Unknown flag|Local app)/.test(error.message)
      ? error.message
      : 'Local environment refused';
  recorder.record('blocked', 'FAIL', reason);
  process.exitCode = 1;
} finally {
  recorder.print();
}
