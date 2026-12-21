/**
 * live:gate — "nothing ships if it gets worse" for Live. One command that runs every Live check
 * we already have and exits non-zero when any of them regressed, saying what changed:
 *
 *   cd Continuum-Frontend && bun run live:gate            compare against the committed baselines
 *   cd Continuum-Frontend && bun run live:gate --update   rewrite screenshots, axe and bundle baselines
 *
 * Steps (the fast ones first, so a broken message catalog fails in seconds):
 *   i18n         scripts/live-i18n-check.ts — en/es Live messages say the same things
 *   style        src/components/live/liveStyleRules.test.ts — no hard-coded colours (ratchet)
 *   foldRenders  src/components/live/now/foldRenders.render.test.tsx — a realtime fold redraws one module
 *   bundle       a production build into .next/live-gate; the Live routes' first-load JS against
 *                e2e/live-visual/bundle-baseline.json, allowed to grow LIVE_BUNDLE_GROWTH_PERCENT
 *   visual+axe   the dev gallery (/en/live-gallery) screenshotted light, dark and phone against
 *                e2e/live-visual/__screenshots__, and axe against e2e/live-visual/a11y-baseline.json
 * The build and the gallery run at the same time: the gallery needs a dev server (the page only
 * exists in development), which Playwright starts on a free port with its own dist dir and stops.
 * Baselines move only with --update; a normal run never writes them.
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { checkBundleBudgets } from './check-vercel-bundle-budget.mjs';

const FRONTEND = path.resolve(import.meta.dir, '..');
const MONOREPO = path.resolve(FRONTEND, '..');
const VISUAL_DIR = path.join(FRONTEND, 'e2e', 'live-visual');
const BUNDLE_BASELINE = path.join(VISUAL_DIR, 'bundle-baseline.json');
const BUILD_DIST = '.next/live-gate';
const DEV_DIST = '.next/live-gate-dev';
const LIVE_BUNDLE_GROWTH_PERCENT = 5;
const OUTPUT_TAIL_LINES = 40;
const MAX_DETAIL_LINES = 80;

const update = process.argv.includes('--update');

type StepResult = { name: string; ok: boolean; seconds: number; summary: string; detail: string[] };
type Run = { code: number; output: string };

function run(command: string[], env: Record<string, string> = {}): Promise<Run> {
  return new Promise((resolve) => {
    const child = spawn(command[0] ?? '', command.slice(1), {
      cwd: FRONTEND,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.on('close', (code) => resolve({ code: code ?? 1, output }));
    child.on('error', (error) => resolve({ code: 1, output: String(error) }));
  });
}

async function timed(name: string, body: () => Promise<Omit<StepResult, 'name' | 'seconds'>>) {
  const started = performance.now();
  console.log(`[live:gate] ${name}: running…`);
  const result = await body();
  const seconds = (performance.now() - started) / 1000;
  console.log(
    `[live:gate] ${name}: ${result.ok ? 'PASS' : 'FAIL'} in ${seconds.toFixed(1)}s — ${result.summary}`,
  );
  return { name, seconds, ...result };
}

const tail = (output: string, lines = OUTPUT_TAIL_LINES) =>
  output.trimEnd().split('\n').slice(-lines);

/** A bun:test file: pass/fail counts from its own summary line. */
async function bunTest(file: string) {
  const { code, output } = await run(['bun', 'test', file]);
  const pass = /(\d+) pass/.exec(output)?.[1] ?? '0';
  const fail = /(\d+) fail/.exec(output)?.[1] ?? '0';
  const failing = output
    .split('\n')
    .filter((line) => /^\(fail\)|^error:|Expected|Received/.test(line.trim()));
  return {
    ok: code === 0,
    summary: `${pass} pass, ${fail} fail`,
    detail: code === 0 ? [] : failing.length ? failing.slice(0, OUTPUT_TAIL_LINES) : tail(output),
  };
}

async function i18n() {
  const { code, output } = await run(['bun', 'scripts/live-i18n-check.ts']);
  const lines = output.trim().split('\n');
  return {
    ok: code === 0,
    summary: code === 0 ? (lines.at(-1) ?? 'ok') : 'en/es Live messages differ',
    detail: code === 0 ? [] : tail(output),
  };
}

// ------------------------------------------------------------------------------------------------
// Bundle: the Live routes' first-load JS (every chunk the route loads, shared runtime included).

type Budget = { name: string; source: 'routeFirstLoad'; route: string; baselineBytes: number };
type BudgetResult = {
  name: string;
  actualBytes: number;
  gzipBytes: number;
  maximumBytes: number;
  passed: boolean;
};
const LIVE_ROUTES: ReadonlyArray<Pick<Budget, 'name' | 'route'>> = [
  { name: 'Live (/dashboard)', route: '/dashboard' },
  { name: 'Live share (/live-share/[token])', route: '/live-share/[token]' },
];

function readBundleBaseline(): Budget[] {
  if (!existsSync(BUNDLE_BASELINE)) return [];
  const parsed = JSON.parse(readFileSync(BUNDLE_BASELINE, 'utf8')) as { budgets?: Budget[] };
  return parsed.budgets ?? [];
}

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

async function bundle() {
  const build = await run(
    [
      'node',
      path.join(MONOREPO, 'scripts/factory/slots.mjs'),
      'heavy',
      '--',
      'bunx',
      'next',
      'build',
    ],
    { NEXT_DIST_DIR: BUILD_DIST },
  );
  if (build.code !== 0)
    return { ok: false, summary: 'production build failed', detail: tail(build.output) };

  const baseline = readBundleBaseline();
  const budgets: Budget[] = LIVE_ROUTES.map((route) => ({
    ...route,
    source: 'routeFirstLoad',
    baselineBytes: baseline.find((held) => held.route === route.route)?.baselineBytes ?? 0,
  }));
  // A first run (or a new route) has nothing to compare with: measure, and ask for --update.
  const measured = checkBundleBudgets({
    distDirectory: path.join(FRONTEND, BUILD_DIST),
    configuration: { maxGrowthPercent: LIVE_BUNDLE_GROWTH_PERCENT, budgets },
  }) as BudgetResult[];

  if (update) {
    const next = budgets.map((budget, index) => ({
      ...budget,
      baselineBytes: measured[index]?.actualBytes ?? 0,
    }));
    writeFileSync(
      BUNDLE_BASELINE,
      `${JSON.stringify({ maxGrowthPercent: LIVE_BUNDLE_GROWTH_PERCENT, budgets: next }, null, 2)}\n`,
    );
    return {
      ok: true,
      summary: `baseline rewritten: ${next.map((budget) => `${budget.route} ${kb(budget.baselineBytes)}`).join(', ')}`,
      detail: [],
    };
  }

  const detail: string[] = [];
  let ok = true;
  measured.forEach((result, index) => {
    const budget = budgets[index];
    if (!budget) return;
    if (!budget.baselineBytes) {
      ok = false;
      detail.push(
        `${result.name}: no baseline — run \`bun run live:gate --update\` to record ${kb(result.actualBytes)}`,
      );
      return;
    }
    const delta = result.actualBytes - budget.baselineBytes;
    const line = `${result.name}: ${kb(result.actualBytes)} (${delta >= 0 ? '+' : ''}${kb(delta)} vs baseline ${kb(budget.baselineBytes)}, budget ${kb(result.maximumBytes)}, ${kb(result.gzipBytes)} gzip)`;
    if (!result.passed) {
      ok = false;
      detail.push(`OVER BUDGET by ${kb(result.actualBytes - result.maximumBytes)} — ${line}`);
    } else detail.push(line);
  });
  return {
    ok,
    summary: ok ? `within +${LIVE_BUNDLE_GROWTH_PERCENT}%` : 'Live JS grew past its budget',
    detail,
  };
}

// ------------------------------------------------------------------------------------------------
// Gallery: screenshots (light, dark, mobile) + axe, one Playwright run on its own dev server.

type PwResult = {
  status: string;
  errors?: Array<{ message?: string }>;
  attachments?: Array<{ name: string; path?: string }>;
};
type PwSpec = { title: string; tests: Array<{ projectName: string; results: PwResult[] }> };
type PwSuite = { specs?: PwSpec[]; suites?: PwSuite[] };

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function specsOf(suite: PwSuite): PwSpec[] {
  return [...(suite.specs ?? []), ...(suite.suites ?? []).flatMap(specsOf)];
}

/** What changed: which screenshot (by how many pixels, with its diff image), which axe rule on which item. */
function explain(report: PwSuite): string[] {
  const lines: string[] = [];
  for (const spec of specsOf(report)) {
    for (const test of spec.tests) {
      for (const result of test.results) {
        if (result.status === 'passed' || result.status === 'skipped') continue;
        const diffs = (result.attachments ?? []).filter((attachment) =>
          attachment.name.endsWith('-diff.png'),
        );
        if (diffs[0]?.path)
          lines.push(`diff images (${test.projectName}): ${path.dirname(diffs[0].path)}`);
        for (const error of result.errors ?? []) {
          const message = stripVTControlCharacters(error.message ?? '');
          // The visual spec names each soft assertion "<project>/<item>.png".
          const shot = /^Error: (\S+\.png)\n/.exec(message)?.[1] ?? `${test.projectName}/?`;
          const pixels = /(\d+) pixels \(ratio ([\d.]+)[^)]*\) are different/.exec(message);
          const missing = /A snapshot doesn't exist at ([^\s,]+)/.exec(message);
          const size = /Expected an image (\d+px by \d+px), received (\d+px by \d+px)/.exec(
            message,
          );
          if (size) lines.push(`screenshot changed: ${shot}  size ${size[1]} -> ${size[2]}`);
          else if (pixels)
            lines.push(`screenshot changed: ${shot}  ${pixels[1]} px differ (ratio ${pixels[2]})`);
          else if (missing)
            lines.push(
              `screenshot changed: ${shot}  no baseline (${path.relative(FRONTEND, missing[1] ?? '')})`,
            );
          else if (message.includes('new axe violations'))
            lines.push(
              `axe regressed (${test.projectName}, ${spec.title}): ${message
                .split('\n')
                .filter((line) => /"[^"]+\|[^"]+"/.test(line))
                .map((line) =>
                  line
                    .trim()
                    .replace(/^[+-]\s*/, '')
                    .replace(/,$/, ''),
                )
                .join(' ')}`,
            );
          else
            lines.push(
              `${test.projectName} ${spec.title}: ${message.split('\n').slice(0, 4).join(' ')}`,
            );
        }
      }
    }
  }
  return lines;
}

async function gallery() {
  const port = await freePort();
  const reportFile = path.join(FRONTEND, 'test-results', 'live-gate', 'report.json');
  mkdirSync(path.dirname(reportFile), { recursive: true });
  const { code, output } = await run(
    [
      'bunx',
      'playwright',
      'test',
      '--config',
      'e2e/live-visual/playwright.config.ts',
      '--reporter=line,json',
      '--workers=3',
      '--output',
      'test-results/live-gate/artifacts',
      ...(update ? ['--update-snapshots=changed'] : []),
    ],
    {
      CI: '1', // never reuse someone's server: this run starts and stops its own
      LIVE_VISUAL_PORT: String(port),
      LIVE_VISUAL_DIST_DIR: DEV_DIST,
      PLAYWRIGHT_JSON_OUTPUT_NAME: reportFile,
    },
  );
  const report = existsSync(reportFile)
    ? (JSON.parse(readFileSync(reportFile, 'utf8')) as PwSuite)
    : null;
  const shots = (output.match(/\[live-visual\][^\n]*/g) ?? []).map((line) =>
    line.replace('[live-visual] ', ''),
  );
  const axe = (output.match(/\[live-a11y\][^\n]*/g) ?? []).map((line) =>
    line.replace('[live-a11y] ', ''),
  );
  if (code === 0)
    return {
      ok: true,
      summary: `${shots.length} screenshot runs, ${axe.filter((line) => /violations$/.test(line)).length} axe runs on port ${port}${update ? ' (baselines updated)' : ''}`,
      detail: [...shots, ...axe],
    };
  const changed = report ? explain(report) : [];
  return {
    ok: false,
    summary: `${changed.filter((line) => line.startsWith('screenshot changed')).length} screenshots changed, ${changed.filter((line) => line.startsWith('axe regressed')).length} axe runs regressed`,
    detail: changed.length ? changed : tail(output),
  };
}

// ------------------------------------------------------------------------------------------------

async function main() {
  const started = performance.now();
  const results: StepResult[] = [];
  results.push(await timed('i18n', i18n));
  const [style, fold] = await Promise.all([
    timed('style ratchet', () => bunTest('src/components/live/liveStyleRules.test.ts')),
    timed('foldRenders', () => bunTest('src/components/live/now/foldRenders.render.test.tsx')),
  ]);
  results.push(style, fold);
  const [built, shot] = await Promise.all([
    timed('bundle', bundle),
    timed('visual + axe', gallery),
  ]);
  results.push(built, shot);

  const total = (performance.now() - started) / 1000;
  console.log('\n[live:gate] ─────────────────────────────────────────────');
  for (const result of results) {
    console.log(
      `${result.ok ? 'PASS' : 'FAIL'}  ${result.name.padEnd(14)} ${result.seconds.toFixed(1).padStart(6)}s  ${result.summary}`,
    );
    const shown = result.ok ? (result.name === 'bundle' ? result.detail : []) : result.detail;
    for (const line of shown.slice(0, MAX_DETAIL_LINES)) console.log(`        ${line}`);
    if (shown.length > MAX_DETAIL_LINES)
      console.log(
        `        … and ${shown.length - MAX_DETAIL_LINES} more (test-results/live-gate/report.json)`,
      );
  }
  const failed = results.filter((result) => !result.ok);
  console.log(
    `[live:gate] ${failed.length ? `FAILED (${failed.map((result) => result.name).join(', ')})` : 'all green'} in ${total.toFixed(1)}s`,
  );
  if (failed.length && !update)
    console.log(
      '[live:gate] An intended change? Rewrite the baselines with: bun run live:gate --update',
    );
  process.exit(failed.length ? 1 : 0);
}

await main();
