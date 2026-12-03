/**
 * live:fe:render:bench — the Live page (lane D) and its modules rendered from REAL the bench brand reads.
 *
 * Runs `bun test` over the render bench (scripts/live/live-render.bench.tsx: the real LiveShell,
 * module frames and archetype bodies in happy-dom, from the canvas/sessions the Backend Live
 * service recorded for a beta brand) and the solver's unit tests, then grades every test case into the
 * shared Recorder envelope so the factory runner reads it like any other bench.
 *
 * The fixtures are re-recorded from the live database with
 *   cd ../Continuum-Backend && bun --no-env-file --env-file=.env scripts/live/record-render-fixtures.ts
 * (in-memory Live store, real mapper reads, read-only). This bench does not re-record: it states
 * the recording's age so a stale recording is visible.
 *
 * Run from the monorepo root: bun run live:fe:render:bench
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBenchRecorder } from '../../e2e/support/benchRecorder';
import recording from './fixtures/live-recorded.json';

const here = path.dirname(fileURLToPath(import.meta.url));
const frontend = path.resolve(here, '../..');
const FILES = [
  './scripts/live/live-render.bench.tsx',
  './src/components/live/layout/solver.test.ts',
  './src/lib/live/cache.test.ts',
  // Lane E: the 16 archetype renderers on recorded beta-brand envelopes.
  './src/components/live/archetypes/format.test.ts',
  './src/components/live/archetypes/archetypes.render.test.tsx',
  './src/components/live/archetypes/interactions.render.test.tsx',
  './src/components/live/archetypes/timeseries.chart.render.test.tsx',
  // V2 (lane V0): the five new archetypes and the event_marks overlay, on synthetic shape fixtures.
  './src/components/live/archetypes/v2.render.test.tsx',
];

const ageHours = (Date.now() - Date.parse(recording.recordedAt)) / 3_600_000;
const recorder = createBenchRecorder('live:fe:render:bench', [
  `fixtures: scripts/live/fixtures/live-recorded.json, brand ${recording.brandId}, recorded ${recording.recordedAt} (${ageHours.toFixed(1)}h ago)`,
  `recorded from: ${recording.recordedFrom}`,
  'stood in for: the HTTP client (answers the recorded /api/live responses) and the realtime transport (rows delivered as the trigger would)',
  'not exercised here: the deployed Backend routes and the live:<brand> trigger itself (live:api:e2e:bench and realtime benches own those hops)',
]);

const outDir = mkdtempSync(path.join(tmpdir(), 'live-fe-render-'));
const junit = path.join(outDir, 'junit.xml');
const run = spawnSync(
  process.execPath,
  ['test', ...FILES, '--reporter=junit', `--reporter-outfile=${junit}`, '--timeout=30000'],
  { cwd: frontend, encoding: 'utf8', env: process.env, timeout: 300_000 },
);

let xml = '';
try {
  xml = readFileSync(junit, 'utf8');
} catch {
  recorder.record(
    'bun test produced a report',
    'FAIL',
    (run.stderr || run.stdout || '').slice(-600),
  );
}

const decode = (value: string) =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const cases = [...xml.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)];
for (const match of cases) {
  const attrs = match[1] ?? '';
  const body = match[3] ?? '';
  const name = decode(/\bname="([^"]*)"/.exec(attrs)?.[1] ?? 'unnamed');
  const suite = decode(/\bclassname="([^"]*)"/.exec(attrs)?.[1] ?? '');
  const step = suite ? `${suite} › ${name}` : name;
  if (/<skipped\b/.test(body)) recorder.record(step, 'SKIP');
  else if (/<(failure|error)\b/.test(body)) {
    const message = decode(
      /message="([^"]*)"/.exec(body)?.[1] ?? body.replace(/<[^>]+>/g, ' '),
    ).trim();
    recorder.record(step, 'FAIL', message.slice(0, 400));
  } else recorder.record(step, 'PASS');
}
if (xml && cases.length === 0)
  recorder.record('bun test ran test cases', 'FAIL', 'the report held no test case');
if (run.status !== 0 && !recorder.failed()) {
  recorder.record(
    'bun test exited cleanly',
    'FAIL',
    `exit ${run.status}: ${(run.stderr || '').slice(-600)}`,
  );
}

rmSync(outDir, { recursive: true, force: true });
recorder.print();
process.exit(recorder.failed() ? 1 : 0);
