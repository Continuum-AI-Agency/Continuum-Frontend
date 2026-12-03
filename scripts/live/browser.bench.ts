/**
 * live:browser:bench — the Live page in a real browser, against real Easy Fit data.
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
 *   3. A real member session for the Easy Fit owner (magic link → verifyOtp → the @supabase/ssr
 *      cookie the app writes), pinned to Easy Fit 148583e0.
 *   4. Installed Chrome opens /es/dashboard at 1440 and 390 px, light and dark.
 *
 * What it asserts on the RENDERED page:
 *   - Live renders (not the classic Home) and draws every module the Backend's Now holds, each
 *     settled (no `pending` frame left), with no NaN / undefined / [object Object] / Infinity in
 *     any frame, a ready frame never empty, every ready figure label of a kpi_strip / metric_hero
 *     on screen with a digit, and a missing / unavailable frame that says why.
 *   - The layout: no two module cells overlap, no frame overflows sideways, no sideways scroll.
 *   - The header: the inbox counter shows the Backend's own pending count, the context meter its
 *     own score, the Watchman button opens its overlay, the context meter opens its drawer.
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
 * pin and brand preference. Only rows this run created are deleted: other benches write Easy Fit's
 * Now too, so a canvas this run created stays when another writer's modules sit on it. A request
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

const here = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(here, '../..');
const BACKEND_DIR = path.resolve(FRONTEND_DIR, '../Continuum-Backend');

const BRAND_ID = '148583e0-5538-462b-8d3a-acd25b80344e';
/** The Easy Fit owner (Vivo47 agency), the member every Easy Fit bench signs in as. */
const OWNER_EMAIL = 'mercadotecniavivo@gmail.com';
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

/** The Live rows this run created: the Now canvas when there was none, the seeded and placed modules. */
type LiveMine = { canvases: Set<string>; modules: Set<string> };

/**
 * Deletes only what this run created. Other benches write Easy Fit's Now too, so a row that appeared
 * during the run is not assumed to be ours; a canvas this run created is deleted only once it holds
 * no module from another writer (deleting it would take theirs with it).
 */
async function restoreLive(
  mine: LiveMine,
): Promise<{ modules: number; canvases: number; kept: string[] }> {
  if (mine.modules.size === 0 && mine.canvases.size === 0)
    return { modules: 0, canvases: 0, kept: [] };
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
  return { modules: modules.length - leftover.length, canvases, kept };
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
  /** Shelf cards draw the header only: their body checks do not apply. */
  zone: string;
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
        zone: element.closest('[data-testid="live-cell"]')?.getAttribute('data-zone') ?? '',
        overflow: Math.max(0, element.scrollWidth - element.clientWidth),
      };
    }),
  );
}

/** Pairs of module cells whose boxes overlap by more than a pixel. */
async function overlappingCells(page: Page): Promise<string[]> {
  return page.$$eval('[data-testid="live-cell"]', (nodes) => {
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
  const contentHeight = await page.evaluate(() => {
    const frame = document.querySelector('[data-testid="live-page"]') as HTMLElement | null;
    if (!frame) return document.documentElement.scrollHeight;
    return frame.scrollHeight + frame.getBoundingClientRect().top + 24;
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
  return context;
}

type Expected = {
  moduleIds: Set<string>;
  modules: Map<string, LiveModule>;
  pending: number;
  score: number | null;
  /** The Backend's Now as it stands now: module id → envelope status. */
  reread: () => Promise<Map<string, string>>;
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

    const modules = await settle(page, expected.moduleIds.size);
    // Other benches write Easy Fit's Now too: a module is owed to the page only while the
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
    const bodies = modules.filter((m) => m.zone !== 'shelf');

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
      .map((m) => `${m.type} (${m.zone}, +${m.overflow}px)`);
    check(
      `${tag}: no module frame overflows sideways`,
      overflowing.length === 0,
      overflowing.join(', ') || undefined,
    );
    const sideways = await sidewaysScroll(page);
    check(`${tag}: no sideways scroll`, sideways === null, sideways ?? undefined);

    // Header tools.
    const inbox = page.getByTestId('inbox-counter');
    await inbox.waitFor({ state: 'visible', timeout: 30_000 }).catch(() => undefined);
    const shownPending = await page
      .waitForFunction(
        () => document.querySelector('[data-testid="inbox-counter"]')?.getAttribute('data-pending'),
        null,
        { timeout: 30_000 },
      )
      .then((handle) => handle.jsonValue())
      .catch(() => null);
    check(
      `${tag}: the inbox counter shows the Backend's pending count (${expected.pending})`,
      shownPending !== null && Number(shownPending) === expected.pending,
      `page ${shownPending ?? 'nothing'}`,
    );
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
    const watchmanVisible = await page.getByTestId('watchman-button').isVisible();
    check(`${tag}: the Watchman button is on the header`, watchmanVisible);
    const chat = page.getByTestId('live-chat-input');
    const chatVisible = await chat.isVisible().catch(() => false);
    check(`${tag}: the chat box is on the page`, chatVisible);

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
    if (!briefSettled) notes.push(`${tag}: the brief above Now was still loading at 45 s`);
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
          check(step, false, error instanceof Error ? error.message.split('\n')[0] : String(error));
        }
      };

      // Recipe: the first chip a person can press opens with at most the cap of alternatives.
      const chips = page.locator('[data-testid="recipe-chip"]:not([disabled])');
      await attempt(`${tag}: a Recipe chip opens`, async () => {
        if ((await chips.count()) === 0) {
          check(
            `${tag}: a Recipe chip is on a module`,
            false,
            'no enabled recipe-chip on the page',
          );
        } else {
          await chips.first().click({ timeout: 15_000 });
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
        if (chatVisible) {
          await chat.fill('¿Cuánto gastamos esta semana?');
          const value = await chat.inputValue();
          check(
            `${tag}: the chat box takes text (not sent)`,
            value === '¿Cuánto gastamos esta semana?',
          );
          await chat.fill('');
        }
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
    // What this run created, for the cleanup: anything new since the snapshot, as of now.
    const afterSetup = await snapshotLive();
    mine.canvases = new Set(
      [...afterSetup.live_canvases].filter((id) => !before.live_canvases.has(id)),
    );
    mine.modules = new Set([
      ...[...afterSetup.live_modules].filter((id) => !before.live_modules.has(id)),
      ...placed.modules.map((m) => m.id),
    ]);
    const base = backend.base;

    // The Backend's own answer, read again before each viewport: other benches write Easy Fit's
    // Now too, so the page is held to what the Backend holds at that moment.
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
        for (const module of again.modules) mine.modules.add(module.id);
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
      const meter = await api<{ meter: { score: number } }>(
        base,
        token,
        `${LIVE_HTTP_PATHS.contextMeter}${brandQuery}&locale=es`,
      ).catch(() => null);
      return {
        moduleIds: new Set(visible.map((m) => m.id)),
        modules: new Map(visible.map((m) => [m.id, m])),
        pending: count.pending,
        score: meter?.meter.score ?? null,
        reread,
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
    for (const variant of VARIANTS) {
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

main()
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
