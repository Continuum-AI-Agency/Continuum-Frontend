/**
 * live:browser:bench — the Live page in a real browser, against a real beta brand's data.
 *
 *   bun run live:browser:bench                       (monorepo root)
 *   cd Continuum-Frontend && bun scripts/live/browser.bench.ts [--out <dir>] [--port 3118]
 *
 * MONOREPO ONLY: it boots ../Continuum-Backend from the same tree, which the standalone Frontend
 * repo does not carry.
 *
 * The real chain, every hop real:
 *   1. The Backend booted from THIS tree (../Continuum-Backend, its own .env, background workers,
 *      job workers and Watchman off) on a free loopback port, healthy on its own /healthz nonce,
 *      with the Frontend's origin in its CORS allowlist.
 *   2. The Frontend dev server from this tree on its own dist dir, on production Supabase,
 *      pointed at that Backend (API_URL and NEXT_PUBLIC_API_URL).
 *   3. A real member session for the bench brand's owner (magic link → verifyOtp → the
 *      @supabase/ssr cookie the app writes), pinned to the bench brand (LIVE_BENCH_BRAND_ID, or the
 *      brand it was merged into: a merged brand is inactive and out of the Live beta).
 *   4. Installed Chrome opens /es/dashboard at 1440 and 390 px, light and dark.
 *
 * What it asserts on the RENDERED page:
 *   - Live renders (not the classic Home) and draws every module the Backend's Now holds, each
 *     settled (no `pending` frame left), with no NaN / undefined / [object Object] / Infinity in
 *     any frame, a ready frame never empty, every ready figure label of a kpi_strip / metric_hero
 *     on screen with a digit, and a missing / unavailable frame that says why.
 *   - The layout: no two module cells overlap, no frame overflows sideways, no sideways scroll.
 *   - The canvas stream: the headline first, then the editorial sections (key figures,
 *     protagonists, the named families in order); every module the Backend holds that is not
 *     removed is drawn in full (nothing ages off to a shelf); on desktop the canvas scrolls down
 *     inside its stage and never sideways.
 *   - The header: Ejecutar shows the Backend's own pending count (when deployed), the context meter its
 *     own score, the "…" menu holds the Watchman button (its overlay opens), the context meter
 *     opens its drawer, "Chat" opens the chat drawer, and (desktop) Ahora is a panel tab, with no
 *     side column, so the canvas takes the stage's width.
 *   - The Recipe: a chip opens with at most LIVE_RECIPE_MAX_ALTERNATIVES alternatives.
 *   - Point and ask: a bar (a mark of a breakdown, ranked list, comparison, chart or table) opens
 *     the "ask about this" popover naming what was pointed at.
 *   - The chat box takes text (nothing is sent).
 *   - No uncaught page error; console errors are listed (FAIL when they come from this app).
 * Screenshots (viewport + full canvas, per width × theme, plus every popover) land in --out.
 *
 * It reads, with two kinds of plumbing writes, each put back: the Live rows Now creates on first
 * read and the three modules the bench places (a breakdown, a timeseries, a kpi strip — real reads
 * through POST /api/live/ops, so the page has bars to point at), and the owner's visit row, brand
 * pin and brand preference. Only rows this run created are deleted: other benches write the bench
 * brand's Now too, so a canvas this run created stays when another writer's modules sit on it. A request
 * guard aborts every write a click could reach (execute confirm, inbox decisions, the chat's route
 * and agents, ask scope), so nothing reaches Meta, Google or Instagram and no model is called.
 *
 * Un-exercised, by name: sending a chat turn or a point-and-ask question (they start real agent
 * runs), any inbox decision, a production build (this is a dev server), the realtime socket hop
 * from another writer (nothing else writes during the run).
 */

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LIVE_ACTIONS_HTTP_PATHS,
  LIVE_DEFAULT_NOW_TYPES,
  LIVE_HTTP_PATHS,
  LIVE_RECIPE_MAX_ALTERNATIVES,
  type LiveModule,
  type LiveNowResponse,
} from '@continuum/contracts';
import { type Browser, type BrowserContext, chromium, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import {
  mintSessionBundleForEmail,
  type PlaywrightStorageState,
  pinSessionBrand,
  restoreBrandPreference,
  revokeBenchSession,
  sessionClaimsOf,
} from '../../e2e/support/auth';
import { createBenchRecorder } from '../../e2e/support/benchRecorder';
import { benchBrowserChannel, PROD_SUPABASE_URL } from '../../e2e/support/prodEnv';
import { LIVE_FAMILIES } from '../../src/components/live/layout/families';

const here = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(here, '../..');
const BACKEND_DIR = path.resolve(FRONTEND_DIR, '../Continuum-Backend');

/** Real reads placed on Now so the page holds bars, a chart and a strip of figures. */
const PLACED_TYPES = ['paid-spend-share', 'paid-cpa-trend', 'paid-account-kpis'] as const;
const LIVE_TABLES = ['live_recipe_history', 'live_canvases', 'live_modules'] as const;

const argValue = (flag: string): string | undefined => {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
};
const OUT_DIR = path.resolve(
  argValue('--out') ?? path.join(FRONTEND_DIR, 'test-results/live-browser'),
);
/** Iterating on the V2 surfaces: skip the four V1 viewports (the run says so in its notes). */
const V2_ONLY = process.argv.includes('--v2-only');
/** V2: one screenshot per new surface lands here (default <out>/v2). */
const V2_OUT_DIR = path.resolve(argValue('--v2-out') ?? path.join(OUT_DIR, 'v2'));
/** The deployed Backend admits localhost 3110–3116; the booted one admits this origin by env. */
const FE_PORT = Number(argValue('--port') ?? process.env.LIVE_BROWSER_PORT ?? 3118);
const DIST_DIR = '.next/live-browser';

const notes: string[] = [];
const rec = createBenchRecorder('live:browser:bench', notes);
const check = (step: string, ok: boolean, detail?: string) =>
  rec.record(step, ok ? 'PASS' : 'FAIL', detail);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** A cleanup step that waits on the hosted project at most this long (its auth has stalled). */
const CLEANUP_STEP_MS = 120_000;
/** The hosted project answers 522 in bursts: a cleanup step is tried this many times. */
const CLEANUP_TRIES = 4;
const CLEANUP_BACKOFF_MS = 15_000;
async function bounded<T>(label: string, work: () => Promise<T>): Promise<T> {
  let last: unknown = null;
  for (let attempt = 1; attempt <= CLEANUP_TRIES; attempt += 1) {
    try {
      return await Promise.race([
        work(),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error(`${label}: no answer in ${CLEANUP_STEP_MS / 1000}s`)),
            CLEANUP_STEP_MS,
          ),
        ),
      ]);
    } catch (error) {
      last = error;
      if (attempt < CLEANUP_TRIES) await sleep(CLEANUP_BACKOFF_MS);
    }
  }
  const message = last instanceof Error ? last.message.split('\n')[0] : String(last);
  throw new Error(`${label}: failed ${CLEANUP_TRIES} times; last: ${message?.slice(0, 160)}`);
}

// ── environment ─────────────────────────────────────────────────────────────────────────────

/** KEY=VALUE, literally: the Backend .env holds a value a shell would try to execute. */
function parseEnvFile(file: string): Record<string, string> {
  const parsed: Record<string, string> = {};
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return parsed;
  }
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    parsed[key] = line
      .slice(separator + 1)
      .trim()
      .replace(/^['"]|['"]$/g, '');
  }
  return parsed;
}

const backendEnv = parseEnvFile(path.join(BACKEND_DIR, '.env'));
const SUPABASE_URL = process.env.SUPABASE_URL ?? backendEnv.SUPABASE_URL ?? '';
const ANON_KEY = process.env.SUPABASE_ANON_KEY ?? backendEnv.SUPABASE_ANON_KEY ?? '';
const SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? backendEnv.SUPABASE_SERVICE_ROLE_KEY ?? '';

/** A per-environment bench identity: the process env first, then Continuum-Backend/.env. */
function requireEnv(env: Record<string, string>, key: string): string {
  const value = process.env[key] ?? env[key];
  if (!value) {
    throw new Error(
      `${key} is not set: add it to Continuum-Backend/.env (see the root .env.example) or the environment.`,
    );
  }
  return value;
}

/** The brand and owner every Live browser bench signs in as (Continuum-Backend/.env
 *  LIVE_BENCH_BRAND_ID / LIVE_BENCH_OWNER_EMAIL). */
const CONFIGURED_BRAND_ID = requireEnv(backendEnv, 'LIVE_BENCH_BRAND_ID');
const OWNER_EMAIL = requireEnv(backendEnv, 'LIVE_BENCH_OWNER_EMAIL');
/** The brand the run signs into: the configured one, or the brand it was merged into
 *  (resolveBenchBrand, set in main before anything reads or writes). */
let BRAND_ID = CONFIGURED_BRAND_ID;

const freePort = (): Promise<number> =>
  new Promise((found, failed) => {
    const server = createServer();
    server.once('error', failed);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      server.close(() => found(port));
    });
  });

const portTaken = (port: number): Promise<boolean> =>
  new Promise((answer) => {
    const server = createServer();
    server.once('error', () => answer(true));
    server.listen(port, '0.0.0.0', () => server.close(() => answer(false)));
  });

type Booted = { base: string; log: string; stop: () => void };

async function bootBackend(feOrigin: string): Promise<Booted | null> {
  const port = await freePort();
  const log = path.join(OUT_DIR, `backend-${port}.log`);
  const nonce = `live-browser-bench-${port}-${Date.now()}`;
  const child = Bun.spawn({
    cmd: ['bun', '--no-env-file', 'App/Index.ts'],
    cwd: BACKEND_DIR,
    env: {
      PATH: process.env.PATH ?? '',
      HOME: process.env.HOME ?? '',
      ...backendEnv,
      PORT: String(port),
      HOST: '127.0.0.1',
      GIT_REVISION: nonce,
      ALLOWED_ORIGINS: feOrigin,
      BACKGROUND_WORKERS_ENABLED: 'false',
      BRAND_REPORT_JOB_WORKER_ENABLED: 'false',
      MCP_JOB_WORKER_ENABLED: 'false',
      ORGANIC_JOB_WORKER_ENABLED: 'false',
      WATCHMAN_WORKER_ENABLED: 'false',
      PREVIEW_RECONCILER_DISABLED: 'true',
    },
    // A file, never an undrained pipe: a server that fills a pipe blocks on its next log line.
    stdout: Bun.file(log),
    stderr: Bun.file(log),
  });
  const base = `http://127.0.0.1:${port}`;
  let rev = '';
  for (let i = 0; i < 240 && rev !== nonce && child.exitCode === null; i += 1) {
    rev = await fetch(`${base}/healthz`)
      .then((res) => res.json() as Promise<{ rev?: string }>)
      .then((body) => body.rev ?? '')
      .catch(() => '');
    if (rev !== nonce) await sleep(1000);
  }
  check(
    'backend: booted from this tree, healthy on its own /healthz rev',
    rev === nonce,
    `${base}; log ${log}`,
  );
  if (rev !== nonce) {
    child.kill();
    return null;
  }
  return { base, log, stop: () => child.kill() };
}

/** tsconfig.json without the include globs `next dev` added for this bench's dist dir. */
function withoutDistGlobs(text: string): string {
  const lines = text.split('\n');
  const kept = lines.filter((line) => !line.includes(`"${DIST_DIR}/`));
  if (kept.length === lines.length) return text;
  // The entry before the removed ones may now end the array with a trailing comma.
  return kept.join('\n').replace(/,(\s*\n\s*\])/g, '$1');
}

async function bootFrontend(apiBase: string): Promise<Booted | null> {
  if (await portTaken(FE_PORT)) {
    check('frontend: dev server port free', false, `port ${FE_PORT} is taken; pass --port`);
    return null;
  }
  rmSync(path.join(FRONTEND_DIR, DIST_DIR), { recursive: true, force: true });
  // `next dev` appends this dist dir's type globs to tsconfig.json; they are taken out again, and
  // nothing else in the file is touched (another bench's dev server may be writing its own).
  const tsconfigPath = path.join(FRONTEND_DIR, 'tsconfig.json');
  const hadGlobs = readFileSync(tsconfigPath, 'utf8').includes(`"${DIST_DIR}/`);
  const log = path.join(OUT_DIR, `frontend-${FE_PORT}.log`);
  const child = Bun.spawn({
    cmd: ['bun', 'run', 'dev'],
    cwd: FRONTEND_DIR,
    env: {
      ...process.env,
      PORT: String(FE_PORT),
      NEXT_DIST_DIR: DIST_DIR,
      NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY: ANON_KEY,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_OR_ANON_KEY: ANON_KEY,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON_KEY,
      SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
      API_URL: apiBase,
      NEXT_PUBLIC_API_URL: apiBase,
    },
    stdout: Bun.file(log),
    stderr: Bun.file(log),
  });
  const base = `http://localhost:${FE_PORT}`;
  let up = false;
  for (let i = 0; i < 300 && !up && child.exitCode === null; i += 1) {
    up = await fetch(`${base}/es/login`, { redirect: 'manual' })
      .then((res) => res.status > 0)
      .catch(() => false);
    if (!up) await sleep(1000);
  }
  check(
    'frontend: dev server up on production Supabase, pointed at the booted Backend',
    up,
    `${base}; log ${log}`,
  );
  const stop = () => {
    child.kill();
    if (!hadGlobs)
      writeFileSync(tsconfigPath, withoutDistGlobs(readFileSync(tsconfigPath, 'utf8')));
  };
  if (!up) {
    stop();
    return null;
  }
  return { base, log, stop };
}

// ── the brand's rows, put back as found ─────────────────────────────────────────────────────

const service = () =>
  createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

/**
 * A brand retired by a merge (`brand_profiles.merged_into`) is inactive and leaves the Live beta,
 * so the bench follows it to the brand it was merged into (up to 5 hops, as
 * brand_profiles.resolve_merged_brand does) instead of failing on 403 live_not_enabled.
 */
async function resolveBenchBrand(brandId: string): Promise<string> {
  let current = brandId;
  for (let hop = 0; hop < 5; hop += 1) {
    const { data, error } = await service()
      .schema('brand_profiles')
      .from('brand_profiles')
      .select('merged_into')
      .eq('id', current)
      .maybeSingle();
    if (error) throw new Error(`bench brand read: ${error.message}`);
    const next = (data as { merged_into?: string | null } | null)?.merged_into;
    if (!next) return current;
    current = next;
  }
  return current;
}

type LiveSnapshot = Record<(typeof LIVE_TABLES)[number], Set<string>>;
type VisitRow = { since_at: string; last_seen_at: string } | null;

async function liveRowIds(table: (typeof LIVE_TABLES)[number]): Promise<Set<string>> {
  const { data, error } = await service().from(table).select('id').eq('brand_id', BRAND_ID);
  if (error) throw new Error(`${table} read: ${error.message}`);
  return new Set((data ?? []).map((row) => String((row as { id: string }).id)));
}

async function snapshotLive(): Promise<LiveSnapshot> {
  const [history, canvases, modules] = await Promise.all(LIVE_TABLES.map(liveRowIds));
  return {
    live_recipe_history: history ?? new Set(),
    live_canvases: canvases ?? new Set(),
    live_modules: modules ?? new Set(),
  };
}

/**
 * What a cleanup needs, written as the run goes: when the hosted project stalls through the
 * cleanup (it answers 522 in bursts), the ledger names every row to delete and every value to put
 * back, so the cleanup can be finished by hand afterwards instead of guessed at.
 */
function writeCleanupLedger(ledger: Record<string, unknown>): void {
  try {
    writeFileSync(path.join(OUT_DIR, 'cleanup-ledger.json'), JSON.stringify(ledger, null, 2));
  } catch {
    // The ledger is a convenience for a stalled cleanup; the run's own cleanup still runs.
  }
}

/** The Live rows this run created: the Now canvas when there was none, the seeded and placed modules. */
type LiveMine = { canvases: Set<string>; modules: Set<string> };

/**
 * Deletes only what this run created. Other benches write the bench brand's Now too, so a row that appeared
 * during the run is not assumed to be ours; a canvas this run created is deleted only once it holds
 * no module from another writer (deleting it would take theirs with it).
 */
async function restoreLive(
  mine: LiveMine,
): Promise<{ modules: number; canvases: number; kept: string[]; pruned: number }> {
  if (mine.modules.size === 0 && mine.canvases.size === 0)
    return { modules: 0, canvases: 0, kept: [], pruned: 0 };
  const kept: string[] = [];
  const modules = [...mine.modules];
  if (modules.length > 0) {
    const { error } = await service()
      .from('live_modules')
      .delete()
      .eq('brand_id', BRAND_ID)
      .in('id', modules);
    if (error) throw new Error(`live_modules delete: ${error.message}`);
  }
  let canvases = 0;
  for (const canvasId of mine.canvases) {
    const { count, error } = await service()
      .from('live_modules')
      .select('id', { count: 'exact', head: true })
      .eq('brand_id', BRAND_ID)
      .eq('canvas_id', canvasId);
    if (error) throw new Error(`live_modules count: ${error.message}`);
    if ((count ?? 0) > 0) {
      kept.push(`canvas ${canvasId} kept: it holds ${count} module(s) another writer placed`);
      continue;
    }
    const { error: deleteError } = await service()
      .from('live_canvases')
      .delete()
      .eq('brand_id', BRAND_ID)
      .eq('id', canvasId);
    if (deleteError) throw new Error(`live_canvases delete: ${deleteError.message}`);
    canvases += 1;
  }
  const left = await snapshotLive();
  const leftover = modules.filter((id) => left.live_modules.has(id));
  if (leftover.length > 0) kept.push(`modules still present: ${leftover.length}`);
  const pruned = await pruneCanvasOrder(new Set(modules.filter((id) => !leftover.includes(id))));
  return { modules: modules.length - leftover.length, canvases, kept, pruned };
}

/**
 * A deleted module's id stays in its canvas's module_ids (the order) unless taken out: the order
 * of a canvas that outlives the run loses exactly the deleted ids, every other writer's entry kept.
 */
async function pruneCanvasOrder(deleted: ReadonlySet<string>): Promise<number> {
  if (deleted.size === 0) return 0;
  const { data, error } = await service()
    .from('live_canvases')
    .select('id,module_ids')
    .eq('brand_id', BRAND_ID);
  if (error) throw new Error(`live_canvases read: ${error.message}`);
  let pruned = 0;
  for (const row of (data ?? []) as { id: string; module_ids: string[] | null }[]) {
    const order = row.module_ids ?? [];
    const kept = order.filter((id) => !deleted.has(id));
    if (kept.length === order.length) continue;
    const { error: updateError } = await service()
      .from('live_canvases')
      .update({ module_ids: kept })
      .eq('brand_id', BRAND_ID)
      .eq('id', row.id);
    if (updateError) throw new Error(`live_canvases order: ${updateError.message}`);
    pruned += order.length - kept.length;
  }
  return pruned;
}

/** Modules of the given types that were not on the brand before the run. */
async function newModulesOfTypes(before: LiveSnapshot, types: string[]): Promise<string[]> {
  if (types.length === 0) return [];
  const { data, error } = await service()
    .from('live_modules')
    .select('id')
    .eq('brand_id', BRAND_ID)
    .in('type', types);
  if (error) throw new Error(`live_modules read: ${error.message}`);
  return (data ?? [])
    .map((row) => String((row as { id: string }).id))
    .filter((id) => !before.live_modules.has(id));
}

/** Modules of the placed types created since the run started: a place the client gave up on can
 *  still land on the Backend after the timeout, and it is this run's to delete. */
async function placedSince(startedAt: string, before: LiveSnapshot): Promise<string[]> {
  const { data, error } = await service()
    .from('live_modules')
    .select('id')
    .eq('brand_id', BRAND_ID)
    .in('type', [...PLACED_TYPES])
    .gte('created_at', startedAt);
  if (error) throw new Error(`live_modules read: ${error.message}`);
  return (data ?? [])
    .map((row) => String((row as { id: string }).id))
    .filter((id) => !before.live_modules.has(id));
}

async function readVisit(userId: string): Promise<VisitRow> {
  const { data, error } = await service()
    .from('live_visits')
    .select('since_at,last_seen_at')
    .eq('brand_id', BRAND_ID)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error(`live_visits read: ${error.message}`);
  return (data as VisitRow) ?? null;
}

async function restoreVisit(userId: string, before: VisitRow): Promise<VisitRow> {
  const table = () => service().from('live_visits');
  const { error } = before
    ? await table().upsert(
        { brand_id: BRAND_ID, user_id: userId, ...before },
        { onConflict: 'brand_id,user_id' },
      )
    : await table().delete().eq('brand_id', BRAND_ID).eq('user_id', userId);
  if (error) throw new Error(`live_visits restore: ${error.message}`);
  return readVisit(userId);
}

async function readPreference(userId: string): Promise<string | null> {
  const { data } = await service()
    .schema('brand_profiles')
    .from('user_brand_preferences')
    .select('active_brand_id')
    .eq('user_id', userId)
    .maybeSingle();
  return (data as { active_brand_id?: string } | null)?.active_brand_id ?? null;
}

// ── the Backend, asked directly as the member ───────────────────────────────────────────────

async function api<T>(base: string, token: string, route: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${base}${route}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
    },
  });
  const text = await res.text();
  if (!res.ok)
    throw new Error(`${init?.method ?? 'GET'} ${route} → ${res.status} ${text.slice(0, 200)}`);
  return JSON.parse(text) as T;
}

// ── the page ────────────────────────────────────────────────────────────────────────────────

/** Writes a click could reach. Aborted, so nothing reaches a platform and no agent runs. */
const GUARDED_WRITES = [
  /\/api\/live\/execute\/confirm/,
  /\/api\/live\/actions\/[^/]+\/(approve|reject|revert)/,
  /\/api\/live\/actions\/bulk/,
  /\/api\/live\/route/,
  /\/api\/live\/ask/,
  /\/api\/jaina/,
  /\/api\/organic/,
  /\/api\/live\/context\/answers/,
  // V2: every write a V2 surface can reach (proposals, shares, uploads, dates, a call, the
  // competitor launch record the wall writes when it opens, the organic agent's week plan).
  /\/api\/live\/events(\/|$)/,
  /\/api\/live\/snapshots/,
  /\/api\/live\/modules\/[^/]+\/(visibility|compare)/,
  /\/api\/live\/canvases\/[^/]+\/(visibility|pulse)/,
  /\/api\/live\/scenario\/apply/,
  /\/api\/live\/watchman\/rules\//,
  /\/api\/live\/offline-sales/,
  /\/api\/live\/calls/,
  /\/api\/live\/agency\/(handoff|rules)/,
  /\/api\/live\/creatives\/renewal/,
  /\/api\/live\/competition\/alerts/,
  /\/api\/live\/organic\//,
  /\/api\/live\/knowledge\/(edit|confirm)/,
];

const BAD_TEXT = /\bNaN\b|\bundefined\b|\[object Object\]|\bInfinity\b/;
const FIGURE_ARCHETYPES = new Set(['metric_hero', 'kpi_strip']);
const POINTABLE = ['breakdown', 'ranked_list', 'comparison', 'funnel', 'timeseries', 'table'];

type Variant = {
  name: string;
  width: number;
  height: number;
  scheme: 'light' | 'dark';
  mobile: boolean;
};
const VARIANTS: Variant[] = [
  { name: 'desktop-1440-light', width: 1440, height: 900, scheme: 'light', mobile: false },
  { name: 'desktop-1440-dark', width: 1440, height: 900, scheme: 'dark', mobile: false },
  { name: 'mobile-390-light', width: 390, height: 844, scheme: 'light', mobile: true },
  { name: 'mobile-390-dark', width: 390, height: 844, scheme: 'dark', mobile: true },
];

type ModuleReading = {
  id: string;
  type: string;
  archetype: string;
  envelope: string;
  text: string;
  marks: number;
  /** The canvas section the frame sits in (`headline`, `turn:<n>`, `open`). */
  section: string;
  /** How many px the frame is wider than its box (0 when it fits). */
  overflow: number;
};

async function readModules(page: Page): Promise<ModuleReading[]> {
  return page.$$eval('[data-testid="live-module"]', (nodes) =>
    nodes.map((node) => {
      const element = node as HTMLElement;
      const body = element.querySelector('[data-testid="live-module-body"]') as HTMLElement | null;
      return {
        id: element.dataset.moduleId ?? '',
        type: element.dataset.moduleType ?? '',
        archetype: element.dataset.archetype ?? '',
        envelope: element.dataset.envelope ?? '',
        text: (body ?? element).innerText.trim(),
        marks: body ? body.querySelectorAll('svg, img, canvas').length : 0,
        section: element.closest('[data-testid="live-cell"]')?.getAttribute('data-section') ?? '',
        overflow: Math.max(0, element.scrollWidth - element.clientWidth),
      };
    }),
  );
}

/**
 * Every frame read while it is on screen. The grid skips drawing the named sections that are off
 * screen (LiveGrid.tsx SKIPPED_OFF_SCREEN, content-visibility: auto, 99a5bb6be), so a frame below
 * the fold reads as empty text and no marks until a person scrolls to it. Each frame is scrolled
 * into view and read there, as a person would see it; the page goes back to the top after.
 */
async function readModulesRevealed(page: Page): Promise<ModuleReading[]> {
  const frames = page.locator('[data-testid="live-module"]');
  const count = await frames.count();
  for (let index = 0; index < count; index += 1) {
    await frames
      .nth(index)
      .scrollIntoViewIfNeeded({ timeout: 5_000 })
      .catch(() => undefined);
    await sleep(120);
  }
  await sleep(600);
  const read = new Map<string, ModuleReading>();
  for (let index = 0; index < count; index += 1) {
    const frame = frames.nth(index);
    await frame.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => undefined);
    const one = await frame
      .evaluate((node) => {
        const element = node as HTMLElement;
        const body = element.querySelector(
          '[data-testid="live-module-body"]',
        ) as HTMLElement | null;
        return {
          id: element.dataset.moduleId ?? '',
          type: element.dataset.moduleType ?? '',
          archetype: element.dataset.archetype ?? '',
          envelope: element.dataset.envelope ?? '',
          text: (body ?? element).innerText.trim(),
          marks: body ? body.querySelectorAll('svg, img, canvas').length : 0,
          section: element.closest('[data-testid="live-cell"]')?.getAttribute('data-section') ?? '',
          overflow: Math.max(0, element.scrollWidth - element.clientWidth),
        };
      })
      .catch(() => null);
    if (one) read.set(`${one.id}#${index}`, one);
  }
  await page
    .evaluate(() => {
      const grid = document.querySelector('[data-testid="live-grid"]') as HTMLElement | null;
      grid?.scrollTo({ top: 0 });
      window.scrollTo({ top: 0 });
    })
    .catch(() => undefined);
  await sleep(300);
  return [...read.values()];
}

/** Pairs of module cells whose boxes overlap by more than a pixel. The off-screen sections the
 *  grid skips (content-visibility: auto) keep stale boxes for their cells, so every section is laid
 *  out for the measurement and given back after. */
async function overlappingCells(page: Page): Promise<string[]> {
  await page
    .addStyleTag({
      content: '[data-testid="live-canvas-section"] { content-visibility: visible !important; }',
    })
    .then((tag) => tag.evaluate((node) => node.setAttribute('data-bench-measure-style', '')))
    .catch(() => undefined);
  await sleep(300);
  const hits = await page.$$eval('[data-testid="live-cell"]', (nodes) => {
    const boxes = nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      const id =
        node.querySelector('[data-testid="live-module"]')?.getAttribute('data-module-type') ?? '?';
      return { id, rect };
    });
    const hits: string[] = [];
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i]?.rect;
        const b = boxes[j]?.rect;
        if (!a || !b || a.width === 0 || b.width === 0) continue;
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (x > 1 && y > 1) hits.push(`${boxes[i]?.id} × ${boxes[j]?.id}`);
      }
    }
    return hits;
  });
  await page
    .evaluate(() => document.querySelector('style[data-bench-measure-style]')?.remove())
    .catch(() => undefined);
  return hits;
}

async function sidewaysScroll(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const doc = document.documentElement;
    if (doc.scrollWidth > window.innerWidth + 1)
      return `document ${doc.scrollWidth} > ${window.innerWidth}`;
    const frame = document.querySelector('[data-testid="live-page"]') as HTMLElement | null;
    if (frame && frame.scrollWidth > frame.clientWidth + 1)
      return `live page ${frame.scrollWidth} > ${frame.clientWidth}`;
    return null;
  });
}

/**
 * The canvas stream as drawn: whether the grid scrolls down inside its stage and never sideways,
 * the section keys top to bottom (kpis, lead, family:<family>; "personal:" inside the reader's own
 * layer), and whether the headline sits
 * above every section.
 */
async function canvasStream(page: Page): Promise<{
  scrollsDown: boolean;
  sideways: number;
  sections: string[];
  headlineFirst: boolean;
  headlineId: string;
}> {
  return page.evaluate(() => {
    const grid = document.querySelector('[data-testid="live-grid"]') as HTMLElement | null;
    const style = grid ? getComputedStyle(grid) : null;
    const sections = [
      ...document.querySelectorAll<HTMLElement>('[data-testid="live-canvas-section"]'),
    ];
    const headline = document.querySelector<HTMLElement>('[data-testid="live-zone-headline"]');
    const firstSection = sections[0];
    const headlineFirst =
      !headline ||
      !firstSection ||
      Boolean(headline.compareDocumentPosition(firstSection) & Node.DOCUMENT_POSITION_FOLLOWING);
    return {
      scrollsDown: style ? ['auto', 'scroll'].includes(style.overflowY) : false,
      sideways: grid ? Math.max(0, grid.scrollWidth - grid.clientWidth) : 0,
      sections: sections.map(
        (section) =>
          `${section.closest('[data-testid="live-now-personal-layer"]') ? 'personal:' : ''}${section.dataset.section ?? ''}`,
      ),
      headlineFirst,
      headlineId:
        headline?.querySelector('[data-testid="live-module"]')?.getAttribute('data-module-id') ??
        '',
    };
  });
}

/**
 * The editorial canvas's section order (solver.ts streamProblems, since 9e564e9db): the key
 * figures, the protagonists, then the named families in LIVE_FAMILIES order, each at most once.
 */
function sectionsInEditorialOrder(drawn: readonly string[]): boolean {
  // Now draws two streams (owner decision 2026-12-13, LiveCanvasView `layered`): the shared base,
  // then the reader's personal layer ("personal:" here); each keeps the order on its own, and the
  // personal layer sits below the whole base.
  const personalAt = drawn.findIndex((key) => key.startsWith('personal:'));
  if (personalAt >= 0 && drawn.slice(personalAt).some((key) => !key.startsWith('personal:')))
    return false;
  const base = personalAt >= 0 ? drawn.slice(0, personalAt) : [...drawn];
  const personal = personalAt >= 0 ? drawn.slice(personalAt).map((key) => key.slice(9)) : [];
  return inOrder(base) && inOrder(personal);
}

function inOrder(keys: readonly string[]): boolean {
  const rankOf = (key: string) => {
    if (key === 'kpis') return 0;
    if (key === 'lead') return 1;
    const family = key.startsWith('family:') ? key.slice('family:'.length) : '';
    const at = (LIVE_FAMILIES as readonly string[]).indexOf(family);
    return at >= 0 ? 2 + at : Number.NaN;
  };
  const ranks = keys.map(rankOf);
  return ranks.every((rank, index) => rank > (index === 0 ? -1 : (ranks[index - 1] ?? Infinity)));
}

/** V3.1: the header's tools live in its "…" menu; opens it (idempotent). */
async function openHeaderMenu(page: Page): Promise<void> {
  const trigger = page.getByTestId('live-header-menu');
  if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
  await page.getByTestId('live-header-menu-panel').waitFor({ state: 'visible', timeout: 10_000 });
}

/**
 * The canvas's share items (link, PDF, Pulse) are a header menu of their own since the top bars
 * (LiveHeader.tsx `live-share-menu` → `live-share-menu-panel`); on a phone that chip is hidden and
 * the same items are the "…" menu's Compartir submenu (`live-menu-share`). The toolbar the "…"
 * menu used to hold (CanvasShareActions, `live-share-actions`) is no longer drawn.
 */
async function openShareMenu(page: Page): Promise<void> {
  const chip = page.getByTestId('live-share-menu');
  if (await chip.isVisible().catch(() => false)) {
    if ((await chip.getAttribute('aria-expanded')) !== 'true') await chip.click();
    await page.getByTestId('live-share-menu-panel').waitFor({ state: 'visible', timeout: 10_000 });
    return;
  }
  await openHeaderMenu(page);
  const submenu = page.getByTestId('live-menu-share');
  await submenu.hover();
  await submenu.click({ timeout: 10_000 }).catch(() => undefined);
  await page.getByTestId('live-share').waitFor({ state: 'visible', timeout: 10_000 });
}

/** The profile menu (the sidebar's avatar; on a phone the sidebar is a sheet its trigger opens),
 *  where the agency tools moved (ProfileMenu.tsx `profile-agency`). */
async function openProfileMenu(page: Page): Promise<void> {
  const trigger = page.locator('[data-testid="profile-menu-trigger"]:visible').first();
  if ((await trigger.count()) === 0) {
    await page.locator('[data-sidebar="trigger"]:visible').first().click({ timeout: 10_000 });
    await sleep(500);
  }
  await page
    .locator('[data-testid="profile-menu-trigger"]:visible')
    .first()
    .click({ timeout: 10_000 });
  await page.getByTestId('profile-menu').waitFor({ state: 'visible', timeout: 10_000 });
}

/** V3.1: the chat is a drawer the header's "Chat" opens (idempotent). On a phone the header's
 *  Chat chip is hidden (LiveHeader.tsx, `max-sm:hidden`) and Chat is a row of its "…" menu
 *  (`live-menu-chat`). */
async function openChat(page: Page): Promise<void> {
  const toggle = page.getByTestId('live-chat-toggle');
  if ((await toggle.getAttribute('aria-pressed')) === 'true') return;
  if (await toggle.isVisible().catch(() => false)) await toggle.click();
  else {
    await openHeaderMenu(page);
    await page.getByTestId('live-menu-chat').click({ timeout: 10_000 });
  }
  await sleep(700);
}

async function closeChat(page: Page): Promise<void> {
  const toggle = page.getByTestId('live-chat-toggle');
  if ((await toggle.getAttribute('aria-pressed')) !== 'true') return;
  // On a phone the open drawer covers the header's toggle: close it the way a person does there,
  // with the drawer's own X.
  const close = page.getByTestId('live-chat-close');
  if (await close.isVisible().catch(() => false)) await close.click();
  else if (await toggle.isVisible().catch(() => false)) await toggle.click();
  else {
    await openHeaderMenu(page);
    await page.getByTestId('live-menu-chat').click({ timeout: 10_000 });
  }
  await sleep(700);
}

/** V3.1: a module's share controls sit in its "…" menu; opens the first frame's that has them. */
async function openModuleMenu(page: Page) {
  const frame = page
    .locator('[data-testid="live-module"]:has([data-testid="live-module-menu"])')
    .first();
  await frame.scrollIntoViewIfNeeded({ timeout: 10_000 });
  await frame.hover();
  await frame.getByTestId('live-module-menu').click({ timeout: 10_000 });
  const content = page.getByTestId('live-module-menu-content');
  await content.waitFor({ state: 'visible', timeout: 10_000 });
  return { frame, content };
}

/** Waits until every module the Backend holds is drawn and none is still `pending`. */
async function settle(page: Page, expected: number): Promise<ModuleReading[]> {
  const deadline = Date.now() + 150_000;
  let modules = await readModules(page);
  while (Date.now() < deadline) {
    modules = await readModules(page);
    if (modules.length >= expected && modules.every((m) => m.envelope !== 'pending')) break;
    await sleep(1_000);
  }
  return modules;
}

async function shoot(
  page: Page,
  file: string,
  full: boolean,
  viewport: { width: number; height: number },
) {
  if (!full) {
    await page.screenshot({ path: path.join(OUT_DIR, file) });
    return;
  }
  // The Live frame owns its scroll inside a fixed-height shell, so a full-page capture would show
  // one screen. Growing the viewport to the frame's content shows the whole canvas, as laid out.
  // The canvas grid scrolls inside its stage too: grow by what it hides below the fold.
  const contentHeight = await page.evaluate(() => {
    const frame = document.querySelector('[data-testid="live-page"]') as HTMLElement | null;
    const grid = document.querySelector('[data-testid="live-grid"]') as HTMLElement | null;
    const hidden = grid ? Math.max(0, grid.scrollHeight - grid.clientHeight) : 0;
    if (!frame) return document.documentElement.scrollHeight + hidden;
    return frame.scrollHeight + frame.getBoundingClientRect().top + 24 + hidden;
  });
  await page.setViewportSize({
    width: viewport.width,
    height: Math.min(Math.ceil(contentHeight), 9_000),
  });
  await sleep(600);
  await page.screenshot({ path: path.join(OUT_DIR, file) });
  await page.setViewportSize(viewport);
  await sleep(300);
}

async function newContext(
  browser: Browser,
  state: PlaywrightStorageState,
  variant: Variant,
): Promise<BrowserContext> {
  const context = await browser.newContext({
    storageState: state,
    viewport: { width: variant.width, height: variant.height },
    deviceScaleFactor: variant.mobile ? 2 : 1,
    isMobile: variant.mobile,
    hasTouch: variant.mobile,
    colorScheme: variant.scheme,
    // Settled frames: the grid's layout springs and popover fades run at zero duration.
    reducedMotion: 'reduce',
    locale: 'es-MX',
    timezoneId: 'America/Mexico_City',
  });
  // The app keeps the theme as JSON under `theme` (src/lib/storage-keys.ts).
  await context.addInitScript((scheme) => {
    window.localStorage.setItem('theme', JSON.stringify(scheme));
  }, variant.scheme);
  // This is a dev server: Next's dev overlay (<nextjs-portal>) opens on any console error and sits
  // over the page, taking every click (each later step timed out on it). It is not the product:
  // it is hidden, and the errors that open it are still graded ("no console error from the app").
  await context.addInitScript(() => {
    const hide = () => {
      const style = document.createElement('style');
      style.textContent =
        'nextjs-portal { display: none !important; pointer-events: none !important; }';
      document.documentElement.appendChild(style);
    };
    if (document.documentElement) hide();
    else document.addEventListener('DOMContentLoaded', hide, { once: true });
  });
  return context;
}

type Expected = {
  moduleIds: Set<string>;
  modules: Map<string, LiveModule>;
  pending: number;
  score: number | null;
  /** The Backend's Now as it stands now: module id → envelope status. */
  reread: () => Promise<Map<string, string>>;
  /** The canvas order's head among the drawn modules: the headline the page must put first. */
  head: string | null;
};

async function benchVariant(
  browser: Browser,
  state: PlaywrightStorageState,
  base: string,
  variant: Variant,
  expected: Expected,
  writes: string[],
  interact: boolean,
): Promise<void> {
  const tag = variant.name;
  const context = await newContext(browser, state, variant);
  const page = await context.newPage();
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 240));
  });
  page.on('pageerror', (error) => pageErrors.push(error.message.split('\n')[0] ?? ''));
  await context.route('**/*', (route) => {
    const request = route.request();
    if (
      request.method() !== 'GET' &&
      request.method() !== 'HEAD' &&
      request.method() !== 'OPTIONS'
    ) {
      const url = new URL(request.url());
      // A Next server action is a write the page can make on its own (onboarding persists its
      // state when a failed brand read lands the session there): never let one through.
      if (request.headers()['next-action']) {
        writes.push(`ABORTED server action ${url.pathname}`);
        return route.abort();
      }
      if (GUARDED_WRITES.some((pattern) => pattern.test(url.pathname))) {
        writes.push(`ABORTED ${request.method()} ${url.pathname}`);
        return route.abort();
      }
      writes.push(`${request.method()} ${url.host}${url.pathname}`);
    }
    return route.continue();
  });

  try {
    const open = async () => {
      await page.goto(`${base}/es/dashboard`, { waitUntil: 'domcontentloaded', timeout: 240_000 });
      return page
        .getByTestId('live-page')
        .waitFor({ state: 'visible', timeout: 120_000 })
        .then(() => true)
        .catch(() => false);
    };
    let live = await open();
    if (!live) {
      // The hosted project answers 522 in bursts; a brand read that fails sends the session to
      // onboarding. One more open, named, before the pass counts as not Live.
      notes.push(`${tag}: first open landed on ${new URL(page.url()).pathname}; opened again`);
      await page.screenshot({ path: path.join(OUT_DIR, `${tag}-first-open.png`) });
      await sleep(5_000);
      live = await open();
    }
    check(
      `${tag}: /es/dashboard renders Live, not the classic Home`,
      live,
      live ? undefined : page.url(),
    );
    if (!live) {
      await page.screenshot({ path: path.join(OUT_DIR, `${tag}-not-live.png`) });
      return;
    }

    // The server's markup already holds Now (initialNow), so the frames settle before the page
    // hydrates; a new cell enters with a short rise (LiveGrid's motion): let it land before boxes
    // are read.
    await settle(page, expected.moduleIds.size);
    await sleep(500);
    const modules = await settle(page, expected.moduleIds.size);
    // Other benches write the bench brand's Now too: a module is owed to the page only while the
    // Backend still holds it after the page settled.
    const held = await expected.reread();
    const drawn = new Set(modules.map((m) => m.id));
    const missingOnPage = [...expected.moduleIds].filter((id) => held.has(id) && !drawn.has(id));
    check(
      `${tag}: every module on the Backend's Now is drawn`,
      missingOnPage.length === 0,
      missingOnPage.length
        ? `not drawn: ${missingOnPage.map((id) => expected.modules.get(id)?.type ?? id).join(', ')}`
        : `${modules.length} frames`,
    );
    // A frame still pending on the page while the Backend holds its answer is the page's fault;
    // one the Backend itself still holds as pending is a read that never landed.
    const lagging = modules.filter((m) => m.envelope === 'pending' && held.get(m.id) !== 'pending');
    check(
      `${tag}: no frame left pending that the Backend has answered`,
      lagging.length === 0,
      lagging.map((m) => m.type).join(', ') || undefined,
    );
    const neverLanded = modules.filter(
      (m) => m.envelope === 'pending' && held.get(m.id) === 'pending',
    );
    if (neverLanded.length > 0)
      rec.record(
        `${tag}: frames the Backend still holds as pending`,
        'WARN',
        neverLanded.map((m) => m.type).join(', '),
      );
    // Nothing sits on a shelf any more: every frame draws its body, read while on screen.
    const bodies = await readModulesRevealed(page);

    const bad = modules
      .filter((m) => BAD_TEXT.test(m.text))
      .map((m) => `${m.type}: ${m.text.match(BAD_TEXT)?.[0]}`);
    check(
      `${tag}: no NaN / undefined / [object Object] / Infinity in any frame`,
      bad.length === 0,
      bad.join('; ') || undefined,
    );

    const emptyReady = bodies
      .filter((m) => m.envelope === 'ready' && m.text.length === 0 && m.marks === 0)
      .map((m) => m.type);
    check(
      `${tag}: every ready frame draws something`,
      emptyReady.length === 0,
      emptyReady.join(', ') || undefined,
    );

    const silentHonest = bodies
      .filter(
        (m) => (m.envelope === 'missing' || m.envelope === 'unavailable') && m.text.length < 8,
      )
      .map((m) => m.type);
    check(
      `${tag}: every missing / unavailable frame says why`,
      silentHonest.length === 0,
      silentHonest.join(', ') || undefined,
    );

    if (interact) {
      const figureGaps: string[] = [];
      let figuresHeld = 0;
      for (const reading of bodies) {
        const module = expected.modules.get(reading.id);
        if (
          !module ||
          module.envelope.status !== 'ready' ||
          !FIGURE_ARCHETYPES.has(module.archetype)
        )
          continue;
        const data = module.envelope.data as {
          figure?: { label: string; value: number | null };
          figures?: { label: string; value: number | null }[];
        };
        const figures = data.figures ?? (data.figure ? [data.figure] : []);
        for (const figure of figures) {
          figuresHeld += 1;
          if (!reading.text.includes(figure.label))
            figureGaps.push(`${module.type}: "${figure.label}" not on screen`);
        }
        if (figures.some((f) => f.value !== null) && !/\d/.test(reading.text))
          figureGaps.push(`${module.type}: no digit drawn`);
      }
      check(
        `${tag}: every ready kpi_strip / metric_hero figure the Backend read is on screen`,
        figuresHeld > 0 && figureGaps.length === 0,
        figureGaps.join('; ') || `${figuresHeld} figures`,
      );
      const mix = modules.reduce<Record<string, number>>((acc, m) => {
        acc[m.envelope] = (acc[m.envelope] ?? 0) + 1;
        return acc;
      }, {});
      notes.push(
        `${tag}: frames ${JSON.stringify(mix)}; types ${modules.map((m) => `${m.type}(${m.archetype}/${m.envelope})`).join(', ')}`,
      );
    }

    const overlaps = await overlappingCells(page);
    check(
      `${tag}: no two module cells overlap`,
      overlaps.length === 0,
      overlaps.join('; ') || undefined,
    );
    const overflowing = modules
      .filter((m) => m.overflow > 1)
      .map((m) => `${m.type} (${m.section}, +${m.overflow}px)`);
    check(
      `${tag}: no module frame overflows sideways`,
      overflowing.length === 0,
      overflowing.join(', ') || undefined,
    );
    const sideways = await sidewaysScroll(page);
    check(`${tag}: no sideways scroll`, sideways === null, sideways ?? undefined);

    // The canvas stream: the headline first, then the editorial sections, scrolling down only.
    const stream = await canvasStream(page);
    check(
      `${tag}: the headline sits first and the sections run key figures, protagonists, families`,
      stream.headlineFirst &&
        sectionsInEditorialOrder(stream.sections) &&
        (expected.head === null || stream.headlineId === expected.head),
      `headline ${stream.headlineId || 'none'}, sections ${stream.sections.join(' > ') || 'none'}`,
    );
    check(
      `${tag}: the canvas never scrolls sideways`,
      stream.sideways <= 1,
      stream.sideways > 1 ? `grid hides ${stream.sideways}px sideways` : undefined,
    );
    if (!variant.mobile) {
      check(
        `${tag}: the canvas scrolls down inside its stage`,
        stream.scrollsDown,
        stream.scrollsDown ? undefined : 'the grid does not scroll',
      );
    }

    // The recommended actions waiting for a decision: since Ejecutar (2026-12-15) their count is
    // Ejecutar's "N por decidir" (bar 2's "Acciones" chip is gone). Read there when the tab is
    // deployed; before the migration the tab says it is not available and this check says so.
    await page
      .getByTestId('live-tab-execute')
      .click()
      .catch(() => undefined);
    const executeState = await Promise.race([
      page
        .getByTestId('execute-view')
        .waitFor({ timeout: 30_000 })
        .then(() => 'ready' as const),
      page
        .getByTestId('execute-not-deployed')
        .waitFor({ timeout: 30_000 })
        .then(() => 'not_deployed' as const),
    ]).catch(() => 'missing' as const);
    if (executeState === 'ready') {
      const shownPending = await page
        .getByTestId('execute-open-inbox')
        .textContent({ timeout: 10_000 })
        .then((text) => Number(/\d+/.exec(text ?? '')?.[0] ?? '0'))
        .catch(() => 0);
      check(
        `${tag}: Ejecutar shows the Backend's pending count (${expected.pending})`,
        shownPending === expected.pending,
        `page ${shownPending}`,
      );
    } else {
      console.log(
        `[browser.bench] ${tag}: Ejecutar is ${executeState}; the pending count was not read there`,
      );
    }
    await page
      .getByTestId('live-tab-now')
      .click()
      .catch(() => undefined);
    const shownScore = await page
      .waitForFunction(
        () =>
          document
            .querySelector('[data-testid="context-meter-button"]')
            ?.getAttribute('data-score'),
        null,
        { timeout: 30_000 },
      )
      .then((handle) => handle.jsonValue())
      .catch(() => null);
    check(
      `${tag}: the context meter shows the Backend's score (${expected.score ?? 'none'})`,
      shownScore !== null && Number(shownScore) === expected.score,
      `page ${shownScore ?? 'nothing'}`,
    );
    // V3.1: Watchman and the other tools moved into the header's "…" menu.
    await openHeaderMenu(page).catch(() => undefined);
    const watchmanVisible = await page.getByTestId('watchman-button').isVisible();
    check(`${tag}: the Watchman button is in the header menu`, watchmanVisible);
    await sleep(400);
    await page.screenshot({ path: path.join(OUT_DIR, `${tag}-header-menu.png`) });
    await page.keyboard.press('Escape');
    // V3.1: the chat is a drawer the header's "Chat" opens; its empty state holds the brief.
    await openChat(page).catch(() => undefined);
    const chat = page.getByTestId('live-chat-input');
    const chatVisible = await chat.isVisible().catch(() => false);
    check(`${tag}: the chat drawer opens from the header with its box`, chatVisible);

    // The brief above Now (since your last visit, questions to ask) reads on its own; the shots
    // wait for it to settle so they show the page as a person sees it, not its skeletons.
    const briefSettled = await page
      .waitForFunction(
        () =>
          document.querySelectorAll('[data-testid="live-now-brief"] [data-state="loading"]')
            .length === 0,
        null,
        { timeout: 45_000 },
      )
      .then(() => true)
      .catch(() => false);
    if (!briefSettled) notes.push(`${tag}: the brief in the chat drawer was still loading at 45 s`);
    await shoot(page, `${tag}-chat.png`, false, { width: variant.width, height: variant.height });
    await closeChat(page).catch(() => undefined);
    // The Ahora / Lienzos column left the page with the top bars (8594e0dfd, owner-approved
    // mockup 2026-12-14): Ahora and the saved canvases are panel tabs, and the canvas takes the
    // stage's width. Desktop only (the phone's tab row scrolls).
    if (variant.width >= 1024) {
      const canvasWidth =
        (
          await page
            .getByTestId('live-canvas')
            .boundingBox()
            .catch(() => null)
        )?.width ?? 0;
      const tabNow = await page
        .getByTestId('live-tabs')
        .getByTestId('live-tab-now')
        .isVisible()
        .catch(() => false);
      const column = await page.getByTestId('live-sidebar').count();
      check(
        `${tag}: Ahora is a panel tab, no side column, and the canvas takes the stage's width`,
        tabNow && column === 0 && canvasWidth >= variant.width * 0.85,
        `tab Ahora ${tabNow ? 'shown' : 'missing'}; side column ${column}; canvas ${Math.round(canvasWidth)} of ${variant.width} px`,
      );
    }
    await shoot(page, `${tag}.png`, false, { width: variant.width, height: variant.height });
    await shoot(page, `${tag}-full.png`, true, { width: variant.width, height: variant.height });

    if (interact) {
      // Each interaction is its own step: one that cannot finish (a module another writer just
      // replaced under the pointer) is named, and the rest still run.
      const attempt = async (step: string, run: () => Promise<void>) => {
        try {
          await run();
        } catch (error) {
          await page.keyboard.press('Escape').catch(() => undefined);
          // Keep Playwright's call log (what intercepted the click, what never became visible):
          // its first line alone ("Timeout exceeded") says nothing about why.
          check(
            step,
            false,
            error instanceof Error
              ? error.message.split('\n').slice(0, 12).join(' | ')
              : String(error),
          );
        }
      };

      // Recipe: its chips moved out of the module's "…" menu into "Cambiar esto…" on every card
      // that has a Recipe (now/ChangeThis.tsx, f7257bdb2): the pencil opens a popover holding the
      // Recipe bar. Open the first card's popover that has an enabled chip, then press the chip:
      // it opens with at most the cap of alternatives.
      await attempt(`${tag}: a Recipe chip opens`, async () => {
        const hosts = page.locator(
          '[data-testid="live-module"]:has([data-testid="live-module-change"])',
        );
        const menu = page.getByTestId('live-module-change-content');
        const enabledChip = menu.locator('[data-testid="recipe-chip"]:not([disabled])');
        let found = false;
        for (let index = 0; index < Math.min(await hosts.count(), 12) && !found; index += 1) {
          const host = hosts.nth(index);
          await host.scrollIntoViewIfNeeded({ timeout: 10_000 });
          await host.hover();
          await host.getByTestId('live-module-change').first().click({ timeout: 15_000 });
          await menu.waitFor({ state: 'visible', timeout: 10_000 });
          // The Recipe bar loads on reach and reads the module's Recipe: give it a moment.
          found = await enabledChip
            .first()
            .waitFor({ state: 'visible', timeout: 8_000 })
            .then(() => true)
            .catch(() => false);
          if (!found) {
            await page.keyboard.press('Escape');
            await menu.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => undefined);
          }
        }
        if (!found) {
          check(
            `${tag}: a Recipe chip is on a module`,
            false,
            'no "Cambiar esto" popover holds an enabled recipe-chip',
          );
        } else {
          await enabledChip.first().click({ timeout: 15_000 });
          const options = page.getByTestId('recipe-chip-options');
          const opened = await options
            .waitFor({ state: 'visible', timeout: 10_000 })
            .then(() => true)
            .catch(() => false);
          const count = opened ? await page.getByTestId('recipe-chip-option').count() : -1;
          check(
            `${tag}: a Recipe chip opens with 1–${LIVE_RECIPE_MAX_ALTERNATIVES} alternatives`,
            opened && count >= 1 && count <= LIVE_RECIPE_MAX_ALTERNATIVES,
            `${count} alternatives`,
          );
          await sleep(600);
          await page.screenshot({ path: path.join(OUT_DIR, `${tag}-recipe-chip.png`) });
          await page.keyboard.press('Escape');
          await options.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => undefined);
          // The chip's popover closes first; a second Escape closes "Cambiar esto" behind it.
          await page.keyboard.press('Escape').catch(() => undefined);
        }
      });

      // Point and ask: a bar, else any pointable mark.
      const selector = POINTABLE.map(
        (archetype) =>
          `[data-testid="live-module"][data-archetype="${archetype}"] [data-live-select]`,
      ).join(', ');
      const marks = page.locator(selector);
      await attempt(`${tag}: pointing at a mark opens "ask about this"`, async () => {
        if ((await marks.count()) === 0) {
          check(
            `${tag}: a pointable mark (bar / row) is on the page`,
            false,
            'no [data-live-select] mark',
          );
        } else {
          const mark = marks.first();
          await mark.click({ timeout: 15_000 });
          const field = page.getByTestId('live-ask-field');
          const opened = await field
            .waitFor({ state: 'visible', timeout: 10_000 })
            .then(() => true)
            .catch(() => false);
          const named = opened
            ? (await page.getByTestId('live-ask-selected').innerText()).trim()
            : '';
          const kind = await mark.getAttribute('data-live-select');
          check(
            `${tag}: pointing at a ${kind ?? 'mark'} opens "ask about this" naming it`,
            opened && named.length > 0,
            named || 'no popover',
          );
          await sleep(600);
          await page.screenshot({ path: path.join(OUT_DIR, `${tag}-ask-popover.png`) });
          await page.keyboard.press('Escape');
          await field.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => undefined);
        }
      });

      // Watchman overlay and the context drawer open (and close).
      for (const [testId, label] of [
        ['watchman-button', 'Watchman overlay'],
        ['context-meter-button', 'context drawer'],
      ] as const) {
        await attempt(`${tag}: the ${label} opens`, async () => {
          if (testId === 'watchman-button') await openHeaderMenu(page);
          await page.getByTestId(testId).click({ timeout: 15_000 });
          const dialog = page.getByRole('dialog').first();
          const opened = await dialog
            .waitFor({ state: 'visible', timeout: 15_000 })
            .then(() => true)
            .catch(() => false);
          await sleep(1_500);
          await page.screenshot({ path: path.join(OUT_DIR, `${tag}-${testId}.png`) });
          check(`${tag}: the ${label} opens`, opened);
          await page.keyboard.press('Escape');
          await dialog.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => undefined);
        });
      }

      // The chat box takes text; nothing is sent.
      await attempt(`${tag}: the chat box takes text (not sent)`, async () => {
        await openChat(page);
        if (chatVisible) {
          await chat.fill('¿Cuánto gastamos esta semana?');
          const value = await chat.inputValue();
          check(
            `${tag}: the chat box takes text (not sent)`,
            value === '¿Cuánto gastamos esta semana?',
          );
          await chat.fill('');
        }
        await closeChat(page);
      });
    }

    check(
      `${tag}: no uncaught page error`,
      pageErrors.length === 0,
      pageErrors.join(' | ') || undefined,
    );
    const ours = consoleErrors.filter(
      (text) => !/Failed to load resource|ERR_BLOCKED_BY|net::ERR_ABORTED/.test(text),
    );
    check(
      `${tag}: no console error from the app`,
      ours.length === 0,
      ours.slice(0, 4).join(' | ') || undefined,
    );
    if (consoleErrors.length > ours.length)
      notes.push(
        `${tag}: resource-load console errors (${consoleErrors.length - ours.length}): ${consoleErrors
          .filter((t) => !ours.includes(t))
          .slice(0, 3)
          .join(' | ')}`,
      );
  } finally {
    await context.close();
  }
}

// ── V2: the new surfaces, one screenshot each ──────────────────────────────────────────────

/**
 * The V2 module types placed for the V2 pass (real reads, each on its own default params). A type
 * whose read the brand cannot back answers `missing` with its reason, which is drawn as such.
 */
const V2_PLACED_TYPES = [
  'paid-money-flow',
  'paid-scenario',
  'paid-cost-watch',
  'creative-wall',
  'creative-life',
  'competitor-angle-map',
  'competitor-opportunities',
  'organic-week-board',
  'funnel-to-sale',
] as const;
const V2_VARIANTS: Variant[] = [
  { name: 'v2-desktop-1440-light', width: 1440, height: 900, scheme: 'light', mobile: false },
  { name: 'v2-mobile-390-dark', width: 390, height: 844, scheme: 'dark', mobile: true },
];

/**
 * What makes the Live page wider than the viewport: from the page down, the child whose own
 * scrollable extent reaches furthest right, followed until it no longer passes the page's edge.
 * Reads the chain, so a box that is transformed or contained (and so draws inside the page while
 * its overflow still counts) is found as well as one that simply sticks out.
 */
async function widestOffender(page: Page): Promise<string> {
  return page.evaluate(() => {
    const root = document.querySelector('[data-testid="live-page"]') as HTMLElement | null;
    if (!root) return 'no live page';
    const left = root.getBoundingClientRect().left;
    const reach = (node: Element) => node.getBoundingClientRect().left - left + node.scrollWidth;
    const name = (node: Element) => {
      const module = node.closest('[data-testid="live-module"]')?.getAttribute('data-module-type');
      const testId = node.getAttribute('data-testid') ?? '';
      const cls = (node.getAttribute('class') ?? '').slice(0, 70);
      return `${module ?? '-'} <${node.tagName.toLowerCase()}${testId ? ` ${testId}` : ''} class="${cls}"> reach ${Math.round(reach(node))}`;
    };
    const chain: string[] = [];
    let at: Element = root;
    for (let depth = 0; depth < 40; depth += 1) {
      const children = [...at.children];
      if (children.length === 0) break;
      const next = children.reduce((best, child) => (reach(child) > reach(best) ? child : best));
      if (reach(next) <= root.clientWidth + 1) break;
      at = next;
      chain.push(name(next));
    }
    return chain.slice(-4).join(' ⟶ ') || 'none found';
  });
}

async function v2Shot(page: Page, file: string): Promise<void> {
  await page.screenshot({ path: path.join(V2_OUT_DIR, file) });
}

/** A dialog or popover a header tool opens: visible, settled, shot, then closed with Escape. */
async function v2Overlay(
  page: Page,
  tag: string,
  label: string,
  open: () => Promise<void>,
  ready: string,
  file: string,
  settleMs = 1_500,
  readyMs = 20_000,
): Promise<boolean> {
  await open();
  const shown = await page
    .locator(ready)
    .first()
    .waitFor({ state: 'visible', timeout: readyMs })
    .then(() => true)
    .catch(() => false);
  await sleep(settleMs);
  await v2Shot(page, file);
  check(`${tag}: ${label}`, shown);
  await page.keyboard.press('Escape');
  await sleep(400);
  return shown;
}

async function benchV2Surfaces(
  browser: Browser,
  state: PlaywrightStorageState,
  base: string,
  variant: Variant,
  expectedCount: number,
  writes: string[],
): Promise<void> {
  const tag = variant.name;
  const context = await newContext(browser, state, variant);
  const page = await context.newPage();
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message.split('\n')[0] ?? ''));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 240));
  });
  await context.route('**/*', (route) => {
    const request = route.request();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
      const url = new URL(request.url());
      if (
        request.headers()['next-action'] ||
        GUARDED_WRITES.some((pattern) => pattern.test(url.pathname))
      ) {
        writes.push(`ABORTED ${request.method()} ${url.pathname}`);
        return route.abort();
      }
      writes.push(`${request.method()} ${url.host}${url.pathname}`);
    }
    return route.continue();
  });
  const attempt = async (step: string, run: () => Promise<void>) => {
    try {
      await run();
    } catch (error) {
      await page.keyboard.press('Escape').catch(() => undefined);
      check(step, false, error instanceof Error ? error.message.split('\n')[0] : String(error));
    }
  };

  try {
    await page.goto(`${base}/es/dashboard`, { waitUntil: 'domcontentloaded', timeout: 240_000 });
    const live = await page
      .getByTestId('live-page')
      .waitFor({ state: 'visible', timeout: 120_000 })
      .then(() => true)
      .catch(() => false);
    check(`${tag}: Live renders with the V2 modules placed`, live);
    if (!live) return;
    const modules = await settle(page, expectedCount);
    const v2 = modules.filter((m) => (V2_PLACED_TYPES as readonly string[]).includes(m.type));
    check(
      `${tag}: every placed V2 module is drawn and settled`,
      V2_PLACED_TYPES.every((type) => v2.some((m) => m.type === type)) &&
        v2.every((m) => m.envelope !== 'pending'),
      v2.map((m) => `${m.type}=${m.envelope}`).join(', '),
    );
    const bad = v2.filter((m) => BAD_TEXT.test(m.text));
    check(
      `${tag}: no NaN / undefined / [object Object] in a V2 module`,
      bad.length === 0,
      bad.map((m) => `${m.type}: ${BAD_TEXT.exec(m.text)?.[0]}`).join(', ') || undefined,
    );
    const overlaps = await overlappingCells(page);
    check(
      `${tag}: no two cells overlap with V2 modules placed`,
      overlaps.length === 0,
      overlaps.join(', ') || undefined,
    );
    const wide = modules.filter((m) => m.overflow > 1);
    check(
      `${tag}: no frame overflows sideways with V2 modules placed`,
      wide.length === 0,
      wide.map((m) => `${m.type} +${m.overflow}px`).join(', ') || undefined,
    );
    const sideways = await sidewaysScroll(page).then(async (found) =>
      found ? `${found}; widest: ${await widestOffender(page)}` : null,
    );
    check(
      `${tag}: no sideways scroll with V2 modules placed`,
      sideways === null,
      sideways ?? undefined,
    );

    // As the V1 pass does: the brief above Now and the header counters read on their own, and the
    // route's loading layer fades out over the page meanwhile. Shoot once they have settled.
    await page
      .waitForFunction(
        () =>
          !document.querySelector('[data-testid="live-now-skeleton"]') &&
          document.querySelectorAll('[data-testid="live-now-brief"] [data-state="loading"]')
            .length === 0,
        null,
        { timeout: 60_000 },
      )
      .catch(() => notes.push(`${tag}: the brief above Now was still loading at 60 s`));
    await sleep(5_000);
    // The page and the one top bar (tabs and the panel's tools).
    await v2Shot(page, `${tag}-page.png`);
    await page
      .getByTestId('app-top-bar')
      .screenshot({ path: path.join(V2_OUT_DIR, `${tag}-header.png`) });

    // Each V2 module body, as drawn.
    for (const type of V2_PLACED_TYPES) {
      await attempt(`${tag}: the ${type} module is shot`, async () => {
        const frame = page
          .locator(`[data-testid="live-module"][data-module-type="${type}"]`)
          .first();
        await frame.scrollIntoViewIfNeeded({ timeout: 10_000 });
        // A body that reads on its own (the creative wall's pages, the Recipe) shows skeletons
        // first, and its content fades in row by row once they leave: shoot after both.
        await frame
          .locator('[data-slot="skeleton"]')
          .first()
          .waitFor({ state: 'detached', timeout: 30_000 })
          .catch(() => undefined);
        await sleep(1_500);
        await frame.screenshot({ path: path.join(V2_OUT_DIR, `${tag}-module-${type}.png`) });
      });
    }

    // S — the canvas toolbar (V3.1: in the header's "…" menu), a module's share controls (V3.1:
    // in its own "…" menu) and compare.
    await attempt(`${tag}: the canvas share menu holds link, PDF`, async () => {
      await openShareMenu(page);
      const link = page.getByTestId('live-share');
      const pdf = page.getByTestId('live-download-pdf');
      await v2Shot(page, `${tag}-share-menu.png`);
      check(
        `${tag}: the canvas share menu holds link, PDF`,
        (await link.isVisible()) && (await pdf.isVisible()),
      );
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape').catch(() => undefined);
      await sleep(300);
    });
    await attempt(`${tag}: a module's compare menu opens`, async () => {
      const { content } = await openModuleMenu(page);
      await content
        .getByTestId('live-module-share-controls')
        .screenshot({ path: path.join(V2_OUT_DIR, `${tag}-module-controls.png`) });
      await content.getByTestId('live-compare-trigger').click({ timeout: 10_000 });
      const menu = await page
        .getByTestId('live-compare-menu')
        .waitFor({ state: 'visible', timeout: 10_000 })
        .then(() => true)
        .catch(() => false);
      await sleep(400);
      await v2Shot(page, `${tag}-compare-menu.png`);
      check(`${tag}: a module's compare menu opens`, menu);
      await page.keyboard.press('Escape');
    });
    await attempt(`${tag}: presentation mode opens`, async () => {
      await v2Overlay(
        page,
        tag,
        'presentation mode opens',
        async () => {
          await openHeaderMenu(page);
          await page.getByTestId('live-present').click({ timeout: 10_000 });
        },
        '[data-testid="live-presentation"]',
        `${tag}-present.png`,
      );
    });
    await attempt(`${tag}: the share dialog opens (no link is created)`, async () => {
      await v2Overlay(
        page,
        tag,
        'the share dialog opens (no link is created)',
        async () => {
          await openShareMenu(page);
          await page.getByTestId('live-share').click({ timeout: 10_000 });
        },
        '[data-testid="live-share-dialog"]',
        `${tag}-share-dialog.png`,
      );
    });

    // E — a mark on a chart opens its detail; the brand's dates from the header.
    await attempt(`${tag}: an event mark opens its detail`, async () => {
      const mark = page.getByTestId('event-mark').first();
      const any = (await mark.count()) > 0;
      if (!any) {
        rec.record(
          `${tag}: an event mark opens its detail`,
          'WARN',
          'no module on Now carries a mark',
        );
        return;
      }
      await mark.scrollIntoViewIfNeeded({ timeout: 10_000 });
      await v2Overlay(
        page,
        tag,
        'an event mark opens its detail',
        () => mark.click({ timeout: 10_000 }),
        '[data-testid="event-detail"]',
        `${tag}-event-detail.png`,
        3_000,
      );
    });
    await attempt(`${tag}: the brand dates open from the header`, async () => {
      await page.getByTestId('app-top-bar').scrollIntoViewIfNeeded();
      await v2Overlay(
        page,
        tag,
        'the brand dates open from the header',
        async () => {
          await openHeaderMenu(page);
          await page.getByTestId('brand-dates-button').click({ timeout: 10_000 });
        },
        '[data-slot="popover-content"]:visible, [role="dialog"]:visible',
        `${tag}-brand-dates.png`,
        4_000,
      );
    });

    // K — the competition wall (its launch record is aborted by the guard).
    await attempt(`${tag}: the competition wall opens`, async () => {
      await v2Overlay(
        page,
        tag,
        'the competition wall opens',
        async () => {
          await openHeaderMenu(page);
          await page.getByTestId('competition-button').click({ timeout: 10_000 });
        },
        '[data-testid="competition-wall"], [data-testid="competition-empty"], [data-testid="competition-error"]',
        `${tag}-competition.png`,
        3_000,
        60_000,
      );
    });

    // A — the agency sheet: brands, handoff, a spoken rule, a call.
    // The agency tools moved from the header to the profile menu's "Agencia" (ProfileMenu.tsx).
    await attempt(`${tag}: the agency tools open`, async () => {
      await openProfileMenu(page);
      await page.getByTestId('profile-agency').click({ timeout: 10_000 });
      // On a phone the sidebar is itself a dialog (its drawer): name the agency sheet.
      const sheet = page.getByRole('dialog', { name: /^(Agencia|Agency)$/ });
      await sheet.waitFor({ state: 'visible', timeout: 15_000 });
      const cards = await page
        .getByTestId('portfolio-card')
        .first()
        .waitFor({ state: 'visible', timeout: 45_000 })
        .then(() => true)
        .catch(() => false);
      await sleep(1_000);
      await v2Shot(page, `${tag}-agency-portfolio.png`);
      check(`${tag}: the agency portfolio lists the member's brands`, cards);
      for (const [index, name] of (['handoff', 'rule', 'call'] as const).entries()) {
        await sheet
          .getByRole('tab')
          .nth(index + 1)
          .click({ timeout: 10_000 });
        await sleep(1_200);
        await v2Shot(page, `${tag}-agency-${name}.png`);
      }
      await page.keyboard.press('Escape');
      await sleep(400);
      // The agency sheet opened from the phone's sidebar drawer: close the drawer too.
      const drawer = page.locator('[data-sidebar="sidebar"][data-mobile="true"]');
      if (await drawer.isVisible().catch(() => false)) {
        await page.keyboard.press('Escape');
        await drawer.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => undefined);
      }
    });

    // X — the knowledge map in the Context drawer.
    await attempt(`${tag}: the knowledge map opens in the Context drawer`, async () => {
      await page.getByTestId('context-meter-button').click({ timeout: 10_000 });
      await page.getByTestId('context-tab-knowledge').click({ timeout: 15_000 });
      const shown = await page
        .locator('[data-testid="knowledge-map"], [data-testid="knowledge-error"]')
        .first()
        .waitFor({ state: 'visible', timeout: 150_000 })
        .then(() => true)
        .catch(() => false);
      const map = await page.getByTestId('knowledge-map').isVisible();
      await sleep(1_000);
      await v2Shot(page, `${tag}-knowledge-map.png`);
      // The map's cold read (warehouse + two Instagram reads) can outlast the page's 60 s budget
      // under prod load; the drawer then says it could not read it. Named, not passed.
      if (shown && !map)
        rec.record(
          `${tag}: the knowledge map opens in the Context drawer`,
          'WARN',
          'the drawer opened and said the map could not be read (read outlasted the page budget)',
        );
      else check(`${tag}: the knowledge map opens in the Context drawer`, map);
      await page.keyboard.press('Escape');
      await sleep(400);
    });

    // E — a session's replay in Conversaciones (since the top bars, an entry of the panel tabs'
    // "+" menu: LiveTabs.tsx `live-tab-new` → `live-menu-sessions`).
    await attempt(`${tag}: a session opens with its replay`, async () => {
      await page.getByTestId('live-tab-new').click({ timeout: 10_000 });
      await page.getByTestId('live-menu-sessions').click({ timeout: 10_000 });
      await page
        .getByTestId('live-session-row')
        .first()
        .waitFor({ state: 'visible', timeout: 30_000 })
        .catch(() => undefined);
      // The first session that placed modules (its count chip starts with a digit other than 0).
      const sessionId = await page.$$eval('[data-testid="live-session-row"]', (rows) => {
        for (const row of rows) {
          const count = row.querySelector('[data-testid="live-session-module-count"]');
          if (/^[1-9]/.test(count?.textContent?.trim() ?? ''))
            return row.getAttribute('data-session-id');
        }
        return null;
      });
      const row = page.locator(`[data-testid="live-session-row"][data-session-id="${sessionId}"]`);
      if (!sessionId) {
        rec.record(
          `${tag}: a session opens with its replay`,
          'WARN',
          'no session listed for the brand',
        );
        return;
      }
      await row.click();
      const replay = await page
        .locator('[data-testid="session-replay"], [data-testid="replay-empty"]')
        .first()
        .waitFor({ state: 'visible', timeout: 30_000 })
        .then(() => true)
        .catch(() => false);
      await sleep(1_500);
      await v2Shot(page, `${tag}-session-replay.png`);
      check(`${tag}: a session opens with its replay`, replay);
      await page.getByTestId('live-sessions-back').click();
    });

    check(
      `${tag}: no uncaught page error`,
      pageErrors.length === 0,
      pageErrors.join(' | ') || undefined,
    );
    const ours = consoleErrors.filter(
      (text) => !/Failed to load resource|ERR_BLOCKED_BY|net::ERR_ABORTED|ERR_FAILED/.test(text),
    );
    check(
      `${tag}: no console error from the app`,
      ours.length === 0,
      ours.slice(0, 4).join(' | ') || undefined,
    );
  } finally {
    await context.close();
  }
}

// ── main ────────────────────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  notes.push(`screenshots and server logs: ${OUT_DIR}`);
  const envOk =
    SUPABASE_URL.replace(/\/$/, '') === PROD_SUPABASE_URL &&
    ANON_KEY.length > 0 &&
    SERVICE_KEY.length > 0;
  check('env: production Supabase URL, anon and service keys from Continuum-Backend/.env', envOk);
  if (!envOk) return;
  // The auth helpers read these at call time; the cookie domain follows PLAYWRIGHT_BASE_URL.
  process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_URL;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY = ANON_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_KEY;
  process.env.PLAYWRIGHT_BASE_URL = `http://localhost:${FE_PORT}`;

  BRAND_ID = await resolveBenchBrand(CONFIGURED_BRAND_ID);
  if (BRAND_ID !== CONFIGURED_BRAND_ID)
    notes.push(
      `LIVE_BENCH_BRAND_ID ${CONFIGURED_BRAND_ID.slice(0, 8)}… was merged into ${BRAND_ID.slice(0, 8)}…: the run uses the survivor (update Continuum-Backend/.env)`,
    );

  // Identity and the rows to put back first: nothing is running yet if GoTrue is slow to answer.
  const runStartedAt = new Date().toISOString();
  const session = await mintSessionBundleForEmail(OWNER_EMAIL);
  const before = await snapshotLive();
  const visitBefore = await readVisit(session.userId);
  const preferenceBefore = await readPreference(session.userId);
  const writes: string[] = [];
  const mine: LiveMine = { canvases: new Set(), modules: new Set() };
  let placeSent = false;
  let placeAnswered = false;
  let backend: Booted | null = null;
  let frontend: Booted | null = null;
  let browser: Browser | null = null;
  try {
    backend = await bootBackend(`http://localhost:${FE_PORT}`);
    if (!backend) return;
    await pinSessionBrand(session.accessToken, BRAND_ID);
    const token = session.accessToken;
    const brandQuery = `?brandId=${BRAND_ID}`;

    // Now on the booted Backend (seeds the Home defaults on an empty Now), plus the placed reads.
    const seededAt = Date.now();
    await api<LiveNowResponse>(backend.base, token, `${LIVE_HTTP_PATHS.now}${brandQuery}`);
    notes.push(`Now read on the booted Backend in ${Date.now() - seededAt} ms`);
    placeSent = true;
    const placed = await api<{ modules: LiveModule[] }>(backend.base, token, LIVE_HTTP_PATHS.ops, {
      method: 'POST',
      body: JSON.stringify({
        version: '1',
        brandId: BRAND_ID,
        origin: 'user',
        ops: PLACED_TYPES.map((type) => ({ op: 'place', module: { type, params: {} } })),
      }),
    });
    placeAnswered = true;
    check(
      `backend: placed ${PLACED_TYPES.join(', ')} through POST /api/live/ops`,
      PLACED_TYPES.every((type) => placed.modules.some((m) => m.type === type)),
      placed.modules.map((m) => `${m.type}=${m.envelope.status}`).join(', '),
    );
    // What this run created, for the cleanup: the canvas when there was none, the Home defaults
    // that Now read seeds on an empty Now, and the placed reads. A row of another type that appeared
    // in the same window is another writer's (MCP benches write this Now too) and stays.
    const afterSetup = await snapshotLive();
    mine.canvases = new Set(
      [...afterSetup.live_canvases].filter((id) => !before.live_canvases.has(id)),
    );
    const seeded = await newModulesOfTypes(before, [...LIVE_DEFAULT_NOW_TYPES]);
    mine.modules = new Set([
      ...seeded,
      ...placed.modules.map((m) => m.id).filter((id) => !before.live_modules.has(id)),
    ]);
    const base = backend.base;
    const ledger = () =>
      writeCleanupLedger({
        runStartedAt,
        brandId: BRAND_ID,
        userId: session.userId,
        sessionId: sessionClaimsOf(session.accessToken).sessionId,
        visitBefore,
        preferenceBefore,
        modules: [...mine.modules],
        canvases: [...mine.canvases],
      });
    ledger();

    // The Backend's own answer, read again before each viewport: other benches write the bench
    // brand's Now too, so the page is held to what the Backend holds at that moment.
    const readNow = () => api<LiveNowResponse>(base, token, `${LIVE_HTTP_PATHS.now}${brandQuery}`);
    const reread = async () =>
      new Map(
        (await readNow()).modules
          .filter((m) => m.state !== 'removed')
          .map((m) => [m.id, m.envelope.status] as const),
      );
    const readExpected = async (): Promise<Expected> => {
      // Another bench's cleanup can take the placed modules away; put back the ones gone.
      const present = new Set(
        (await readNow()).modules.filter((m) => m.state !== 'removed').map((m) => m.type),
      );
      const gone = PLACED_TYPES.filter((type) => !present.has(type));
      if (gone.length > 0) {
        notes.push(`placed again (another writer removed them): ${gone.join(', ')}`);
        const again = await api<{ modules: LiveModule[] }>(base, token, LIVE_HTTP_PATHS.ops, {
          method: 'POST',
          body: JSON.stringify({
            version: '1',
            brandId: BRAND_ID,
            origin: 'user',
            ops: gone.map((type) => ({ op: 'place', module: { type, params: {} } })),
          }),
        });
        for (const module of again.modules)
          if (!before.live_modules.has(module.id)) mine.modules.add(module.id);
        ledger();
      }
      // Let any two-part place land before the page reads.
      let now = await readNow();
      for (
        let i = 0;
        i < 60 && now.modules.some((m) => m.state !== 'removed' && m.envelope.status === 'pending');
        i += 1
      ) {
        await sleep(1_000);
        now = await readNow();
      }
      const visible = now.modules.filter((m) => m.state !== 'removed');
      const count = await api<{ pending: number }>(
        base,
        token,
        `${LIVE_ACTIONS_HTTP_PATHS.count}${brandQuery}`,
      );
      // Bounded: a meter read that never answers (seen 2026-12-07 on the booted Backend) stalled
      // the whole run before any page opened. It is named instead, and the meter check fails.
      const meter = await api<{ meter: { score: number } }>(
        base,
        token,
        `${LIVE_HTTP_PATHS.contextMeter}${brandQuery}&locale=es`,
        { signal: AbortSignal.timeout(45_000) },
      ).catch((error: Error) => {
        notes.push(`the Backend's context meter read failed: ${error.message.slice(0, 120)}`);
        return null;
      });
      return {
        moduleIds: new Set(visible.map((m) => m.id)),
        modules: new Map(visible.map((m) => [m.id, m])),
        pending: count.pending,
        score: meter?.meter.score ?? null,
        reread,
        head: now.canvas.moduleIds.find((id) => visible.some((m) => m.id === id)) ?? null,
      };
    };
    const first = await readExpected();
    notes.push(
      `Backend Now: ${first.modules.size} modules (${[...first.modules.values()].map((m) => `${m.type}=${m.envelope.status}`).join(', ')}); inbox pending ${first.pending}; context score ${first.score}`,
    );

    frontend = await bootFrontend(backend.base);
    if (!frontend) return;
    browser = await chromium.launch({ headless: true, ...benchBrowserChannel() });
    notes.push(`browser: ${browser.version()}`);
    if (V2_ONLY) notes.push('--v2-only: the four V1 viewports were skipped');
    for (const variant of V2_ONLY ? [] : VARIANTS) {
      // The Backend fails closed (403) while the hosted project answers 522: retried, then named.
      const expected = await bounded(`${variant.name}: the Backend's Now`, readExpected).catch(
        (error: Error) => {
          check(`${variant.name}: the Backend's Now read`, false, error.message);
          return null;
        },
      );
      if (!expected) continue;
      await benchVariant(
        browser,
        session.state,
        frontend.base,
        variant,
        expected,
        writes,
        true,
      ).catch((error: Error) =>
        check(`${variant.name}: pass finished`, false, error.message.split('\n')[0]),
      );
    }

    // V2: the new modules placed on Now (real reads), then every V2 surface opened and shot.
    mkdirSync(V2_OUT_DIR, { recursive: true });
    notes.push(`V2 screenshots: ${V2_OUT_DIR}`);
    const isV2 = (m: LiveModule) => (V2_PLACED_TYPES as readonly string[]).includes(m.type);
    /**
     * Places the V2 types Now does not hold and waits (bounded) for their two-part reads to land.
     * Other benches clean the bench brand's Now by snapshot diff while this one runs, so it is asked again
     * before each V2 pass rather than trusted from the first place. Returns Now's visible count.
     */
    const placeV2 = async (label: string): Promise<number | null> => {
      let now = await readNow();
      const held = new Set(now.modules.filter((m) => m.state !== 'removed').map((m) => m.type));
      const missing = V2_PLACED_TYPES.filter((type) => !held.has(type));
      if (missing.length > 0) {
        if (missing.length < V2_PLACED_TYPES.length)
          notes.push(`${label}: placed again (another writer removed them): ${missing.join(', ')}`);
        const placedV2 = await api<{ modules: LiveModule[] }>(base, token, LIVE_HTTP_PATHS.ops, {
          method: 'POST',
          body: JSON.stringify({
            version: '1',
            brandId: BRAND_ID,
            origin: 'user',
            ops: missing.map((type) => ({ op: 'place', module: { type, params: {} } })),
          }),
        }).catch((error: Error) => {
          check(
            `${label}: the V2 modules are placed through POST /api/live/ops`,
            false,
            error.message,
          );
          return null;
        });
        if (!placedV2) return null;
        for (const module of placedV2.modules)
          if (!before.live_modules.has(module.id)) mine.modules.add(module.id);
        ledger();
      }
      const v2Pending = () =>
        now.modules.filter(
          (m) => isV2(m) && m.state !== 'removed' && m.envelope.status === 'pending',
        );
      now = await readNow();
      for (let i = 0; i < 180 && v2Pending().length > 0; i += 1) {
        await sleep(1_000);
        now = await readNow();
      }
      const v2Now = now.modules.filter((m) => isV2(m) && m.state !== 'removed');
      check(
        `${label}: the V2 modules are on Now (placed through POST /api/live/ops)`,
        V2_PLACED_TYPES.every((type) => v2Now.some((m) => m.type === type)),
        v2Now.map((m) => `${m.type}=${m.envelope.status}`).join(', ') || 'none on Now',
      );
      if (v2Pending().length > 0)
        rec.record(
          `${label}: V2 reads still pending after 180 s`,
          'WARN',
          v2Pending()
            .map((m) => m.type)
            .join(', '),
        );
      return now.modules.filter((m) => m.state !== 'removed').length;
    };
    for (const variant of V2_VARIANTS) {
      const count = await placeV2(variant.name);
      if (count === null) continue;
      await benchV2Surfaces(browser, session.state, frontend.base, variant, count, writes).catch(
        (error: Error) =>
          check(`${variant.name}: pass finished`, false, error.message.split('\n')[0]),
      );
    }
  } finally {
    await browser?.close().catch(() => undefined);
    frontend?.stop();
    backend?.stop();
    // Only when the place never answered: then its rows may have landed after the client gave up.
    if (placeSent && !placeAnswered)
      for (const id of await bounded('placed rows', () => placedSince(runStartedAt, before)).catch(
        () => [],
      ))
        mine.modules.add(id);
    const restored = await bounded('Live rows', () => restoreLive(mine)).catch((error: Error) => ({
      modules: -1,
      canvases: -1,
      kept: [error.message],
      pruned: 0,
    }));
    check(
      "cleanup: the Live rows this run created are deleted, nobody else's touched",
      restored.modules === mine.modules.size &&
        !restored.kept.some((line) => !line.startsWith('canvas')),
      JSON.stringify(restored),
    );
    const visitAfter = await bounded('visit', () =>
      restoreVisit(session.userId, visitBefore),
    ).catch((error: Error) => `error: ${error.message}`);
    check(
      "cleanup: the owner's visit row is put back as found",
      JSON.stringify(visitAfter) === JSON.stringify(visitBefore),
      `before ${JSON.stringify(visitBefore)}, after ${JSON.stringify(visitAfter)}`,
    );
    const preferenceAfter = await bounded('brand preference', () =>
      restoreBrandPreference(session.userId, preferenceBefore),
    ).catch((error: Error) => `error: ${error.message}`);
    check(
      "cleanup: the owner's brand preference is put back",
      preferenceAfter === preferenceBefore,
      `${preferenceAfter}`,
    );
    const proof = await bounded('sign-out', () =>
      revokeBenchSession(session.state, session.accessToken),
    ).catch(async (error: Error) => {
      // GoTrue did not answer: the session's brand pin still goes, through PostgREST.
      const { userId, sessionId } = sessionClaimsOf(session.accessToken);
      await service()
        .schema('brand_profiles')
        .from('user_session_brands')
        .delete()
        .eq('user_id', userId)
        .eq('session_id', sessionId);
      return {
        revoked: false,
        pinsLeft: 0,
        detail: `${error.message}; brand pin deleted directly`,
      };
    });
    check(
      'cleanup: the bench session is signed out and its brand pin gone',
      proof.revoked && proof.pinsLeft === 0,
      proof.detail,
    );
    const unique = [...new Set(writes)];
    notes.push(`non-GET requests the page made (${unique.length}): ${unique.join(', ') || 'none'}`);
    rmSync(path.join(FRONTEND_DIR, DIST_DIR), { recursive: true, force: true });
  }
}

/**
 * `--cleanup-ledger <file>`: finishes a run whose own cleanup the hosted project stalled through,
 * from the ledger that run wrote. Deletes only the rows it names and puts back what it recorded.
 */
async function cleanupFromLedger(file: string): Promise<void> {
  process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_URL;
  process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_KEY;
  const ledger = JSON.parse(readFileSync(file, 'utf8')) as {
    userId: string;
    sessionId: string;
    visitBefore: VisitRow;
    preferenceBefore: string | null;
    modules: string[];
    canvases: string[];
  };
  notes.push(
    `cleanup from ${file}: ${ledger.modules.length} modules, ${ledger.canvases.length} canvases`,
  );
  const restored = await bounded('Live rows', () =>
    restoreLive({ modules: new Set(ledger.modules), canvases: new Set(ledger.canvases) }),
  );
  check(
    'ledger cleanup: the Live rows the run created are deleted',
    restored.kept.every((line) => line.startsWith('canvas')),
    JSON.stringify(restored),
  );
  const visit = await bounded('visit', () => restoreVisit(ledger.userId, ledger.visitBefore));
  check(
    "ledger cleanup: the owner's visit row is put back",
    JSON.stringify(visit) === JSON.stringify(ledger.visitBefore),
    JSON.stringify(visit),
  );
  const preference = await bounded('brand preference', () =>
    restoreBrandPreference(ledger.userId, ledger.preferenceBefore),
  );
  check(
    "ledger cleanup: the owner's brand preference is put back",
    preference === ledger.preferenceBefore,
  );
  const { error } = await service()
    .schema('brand_profiles')
    .from('user_session_brands')
    .delete()
    .eq('user_id', ledger.userId)
    .eq('session_id', ledger.sessionId);
  check("ledger cleanup: the run's session brand pin is gone", !error, error?.message);
}

const CLEANUP_LEDGER = argValue('--cleanup-ledger');
(CLEANUP_LEDGER ? cleanupFromLedger(path.resolve(CLEANUP_LEDGER)) : main())
  .catch((error: unknown) => {
    rec.record(
      'run',
      'FAIL',
      error instanceof Error ? error.message.split('\n')[0] : String(error),
    );
  })
  .finally(() => {
    rec.print();
    process.exit(rec.failed() ? 1 : 0);
  });
