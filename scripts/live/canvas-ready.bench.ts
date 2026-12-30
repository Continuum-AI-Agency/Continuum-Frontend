/**
 * Live canvas-ready, first visit and revisit (speed lever 4): the dev-only page /live-ready
 * (src/app/[locale]/(dev)/live-ready, /dashboard's Now path over the invented 50-module canvas) in
 * Chrome, driven by Playwright. The Backend is a stand-in: the page's own server read and every
 * browser request to the API answer after `--backend` ms, so the run never reaches a real
 * Backend or database. Per run, in a fresh browser profile:
 *
 *   first   the first visit: nothing kept in the browser
 *   cached  the same page opened again in the same profile, once the first visit's canvas is kept
 *           (its cookie set; at most 8 s, which is all a build that keeps nothing gets)
 *
 * and for each: ttfbMs (navigation to the first byte of the HTML), firstModuleMs (to the first
 * module frame in the DOM), readyMs (to the `live-canvas-ready` mark: every module on screen has
 * its answer). Reports the median of --runs runs after one untimed warm-up that compiles the route.
 *
 *   bun scripts/live/canvas-ready.bench.ts --url http://localhost:3161 [--runs 5] [--backend 1500]
 *     [--api http://127.0.0.1:54398] [--path /live-ready] [--label after] [--out file.json] [--ahora]
 *
 * --ahora serves the canvas with Ahora's plan (the page and the API stand-in both), so Now draws it
 * in Ahora's order: the same 50 modules, laid out by Ahora instead of the solver.
 *
 * The dev server must run with NEXT_PUBLIC_API_URL pointing at --api (any closed port: the run
 * answers it) and a Supabase URL that is not a real project.
 */
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, type BrowserContext, chromium } from 'playwright';
import { perfNow } from '../../src/app/[locale]/(dev)/live-perf/perfCanvas';

type Options = {
  url: string;
  api: string;
  runs: number;
  backend: number;
  label: string;
  out: string;
  ahora: boolean;
};

function parseOptions(argv: readonly string[]): Options {
  const value = (name: string) => {
    const index = argv.indexOf(`--${name}`);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  const url = value('url');
  if (!url) throw new Error('--url is required (a dev server serving /live-ready)');
  const label = value('label') ?? 'run';
  return {
    url,
    // A production build serves the harness through a temporary non-dev route (live:perf --prod).
    path: value('path') ?? '/live-ready',
    api: value('api') ?? 'http://127.0.0.1:54398',
    runs: Number(value('runs') ?? 5),
    backend: Number(value('backend') ?? 1500),
    label,
    out: value('out') ?? join(tmpdir(), `canvas-ready-${label}.json`),
    ahora: argv.includes('--ahora'),
  };
}

type Visit = { ttfbMs: number; firstModuleMs: number | null; readyMs: number | null };
/** keptAfterMs: when the first visit's canvas was kept, from its ready mark; null when never. */
type Run = { first: Visit; cached: Visit; keptAfterMs: number | null };

const READY_TIMEOUT_MS = 30_000;
const nowBody = (options: Options) => JSON.stringify(perfNow({ ahora: options.ahora }));

/** Notes when the first module frame enters the DOM, from before the HTML is parsed. */
const WATCH_FIRST_MODULE = `
  (() => {
    const seen = () => {
      if (window.__firstModule === undefined && document.querySelector('[data-testid="live-module"]')) {
        window.__firstModule = performance.now();
      }
    };
    new MutationObserver(seen).observe(document, { childList: true, subtree: true });
  })();
`;

async function answerBackend(context: BrowserContext, options: Options): Promise<void> {
  const body = nowBody(options);
  await context.route(`${options.api}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    await new Promise((resolve) => setTimeout(resolve, options.backend));
    if (path === '/api/live/now') {
      await route.fulfill({ status: 200, contentType: 'application/json', body });
      return;
    }
    await route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
  });
}

/** One visit in its own tab; `whileOpen` runs before the tab closes (the page keeps working). */
async function visit(
  context: BrowserContext,
  url: string,
  whileOpen: () => Promise<void> = async () => {},
): Promise<Visit> {
  const page = await context.newPage();
  try {
    await page.goto(url, { waitUntil: 'commit' });
    const readyMs = await page
      .waitForFunction(
        () => performance.getEntriesByName('live-canvas-ready')[0]?.startTime ?? null,
        undefined,
        { timeout: READY_TIMEOUT_MS, polling: 50 },
      )
      .then((handle) => handle.jsonValue() as Promise<number>)
      .catch(() => null);
    const timings = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0] as
        | PerformanceNavigationTiming
        | undefined;
      const first = (window as unknown as { __firstModule?: number }).__firstModule;
      return { ttfbMs: nav?.responseStart ?? 0, firstModuleMs: first ?? null };
    });
    await whileOpen();
    return {
      ttfbMs: Math.round(timings.ttfbMs),
      firstModuleMs: timings.firstModuleMs === null ? null : Math.round(timings.firstModuleMs),
      readyMs: readyMs === null ? null : Math.round(readyMs),
    };
  } finally {
    await page.close();
  }
}

const KEPT_COOKIE = 'continuum-live-canvas';
const KEPT_WAIT_MS = 8_000;

/**
 * The revisit waits until the browser kept the first visit's canvas (the page writes it a second
 * after the read, once idle, and names the brand in a cookie), at most KEPT_WAIT_MS: a build that
 * keeps nothing simply waits the cap.
 */
async function canvasKept(context: BrowserContext): Promise<number | null> {
  const started = Date.now();
  while (Date.now() - started < KEPT_WAIT_MS) {
    const cookies = await context.cookies();
    if (cookies.some((cookie) => cookie.name === KEPT_COOKIE && cookie.value)) {
      return Date.now() - started;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return null;
}

/** One run: a fresh profile (its own context), a first visit, then the revisit. */
async function measureOnce(browser: Browser, options: Options, pageUrl: string): Promise<Run> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    await context.addInitScript(WATCH_FIRST_MODULE);
    await answerBackend(context, options);
    // The first visit's tab stays open until its canvas is kept, as a person's tab would.
    let keptAfterMs: number | null = null;
    const first = await visit(context, pageUrl, async () => {
      keptAfterMs = await canvasKept(context);
    });
    const cached = await visit(context, pageUrl);
    return { first, cached, keptAfterMs };
  } finally {
    await context.close().catch(() => undefined);
  }
}

const RUN_TIMEOUT_MS = 90_000;
const bounded = <T>(work: Promise<T>): Promise<T | null> =>
  Promise.race([
    work,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), RUN_TIMEOUT_MS)),
  ]);

const median = (values: readonly (number | null)[]) => {
  const held = values.filter((value): value is number => value !== null).sort((a, b) => a - b);
  if (held.length === 0) return null;
  const mid = Math.floor(held.length / 2);
  return held.length % 2 ? (held[mid] ?? 0) : ((held[mid - 1] ?? 0) + (held[mid] ?? 0)) / 2;
};

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  // English is the default locale: its pages have no /en prefix (a prefixed URL redirects).
  const pageUrl = `${options.url}${options.path}?backend=${options.backend}${options.ahora ? '&ahora=1' : ''}`;
  const browser = await chromium.launch();
  const runs: Run[] = [];
  try {
    await bounded(measureOnce(browser, options, pageUrl)); // warm-up: compiles the route
    for (let i = 0; i < options.runs; i += 1) {
      const run = await bounded(measureOnce(browser, options, pageUrl));
      if (run) runs.push(run);
      console.info(`run ${i + 1}/${options.runs}`, run ? JSON.stringify(run) : 'timed out');
    }
  } finally {
    await bounded(browser.close());
  }
  const rows: [string, number | null][] = [];
  for (const kind of ['first', 'cached'] as const) {
    for (const metric of ['ttfbMs', 'firstModuleMs', 'readyMs'] as const) {
      rows.push([`${kind}.${metric}`, median(runs.map((run) => run[kind][metric]))]);
    }
  }
  console.info(
    `\n| metric | median of ${runs.length} (backend ${options.backend} ms) |\n|---|---|`,
  );
  for (const [metric, value] of rows) console.info(`| ${metric} | ${value ?? 'never'} |`);
  writeFileSync(
    options.out,
    JSON.stringify({ label: options.label, backendMs: options.backend, runs, rows }, null, 2),
  );
  console.info(`\nwritten ${options.out}`);
}

await main();
// The run bounds leave timers behind: the measurement is done.
process.exit(0);
