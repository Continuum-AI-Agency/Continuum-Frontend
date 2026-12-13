/**
 * Live 1.0 speed budget on a 50-module canvas (stage 2 + stage 4 "Terminada cuando"): the dev-only
 * board /en/live-perf (src/app/[locale]/(dev)/live-perf — the real Now panel over invented data) in
 * Chrome, driven by Playwright, measured the same way every run:
 *
 *   html, first cell   ms from navigation to the page's HTML and to the first module on screen
 *   first full paint   ms from navigation until all 50 modules are drawn with no loading placeholder
 *   entry settled      ms from navigation until the entry stagger and chart draw-ins are over
 *   load long tasks    tasks over 50 ms from navigation until the entry settled (count, longest)
 *   entry drops        frames longer than 1.5 x 16.7 ms from the first module on screen until the
 *                      entry settled (frames before it are the page booting, not the animation)
 *   refresh long tasks tasks over 50 ms in the 2 s after every module is re-read at once
 *   refresh drops      frames longer than 1.5 x 16.7 ms in those 2 s (a refresh snaps, so ~0)
 *   chip INP           the longest event duration of one window-chip click (Event Timing API)
 *   JS heap            used JS heap after a forced GC, the canvas at rest
 *
 * Runs RUNS times (fresh browser context each, after one untimed warm-up that compiles the route)
 * and reports the median. A dev server is started on its own port and dist dir unless --url is
 * given, and stopped on exit. The numbers are a development build: React's dev mode makes render
 * cost roughly 2-3x a production build, so a budget met here is met with room in production.
 *
 *   bun run live:perf -- [--label before] [--out file.json] [--url http://localhost:3158] [--runs 3]
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Page } from 'playwright';

type Options = { label: string; out: string; url: string | null; runs: number };

function parseOptions(argv: readonly string[]): Options {
  const value = (name: string) => {
    const index = argv.indexOf(`--${name}`);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  const label = value('label') ?? 'run';
  return {
    label,
    out: value('out') ?? join(tmpdir(), `live-perf-${label}.json`),
    url: value('url') ?? null,
    runs: Number(value('runs') ?? 3),
  };
}

const FRAME_MS = 1000 / 60;
const DROPPED_FRAME_MS = 1.5 * FRAME_MS;
const LONG_TASK_MS = 50;
const MODULES = 50;
/** After the last module is drawn: the stagger cap (0.54 s), an entry (0.22 s), a chart draw (0.9 s). */
const ENTRY_TAIL_MS = 1700;
const REFRESH_WINDOW_MS = 2000;

const BUDGETS = {
  htmlMs: { max: null, label: 'reported (dev server response)' },
  firstCellMs: { max: null, label: 'reported' },
  firstFullPaintMs: { max: 1000, label: '< 1 s (owner: under 1 s)' },
  entrySettledMs: { max: null, label: 'reported (full paint + the 1.7 s entry window)' },
  loadLongTasks: { max: null, label: 'reported' },
  loadLongestTaskMs: { max: null, label: 'reported' },
  entryDroppedFrames: { max: 0, label: '0 (no dropped frames)' },
  refreshLongTasks: { max: 0, label: '0' },
  refreshLongestTaskMs: { max: 50, label: '< 50 ms' },
  refreshDroppedFrames: { max: 0, label: '0' },
  chipInpMs: { max: 200, label: '< 200 ms (good INP)' },
  jsHeapMb: { max: 100, label: '< 100 MB' },
} as const;
type Metric = keyof typeof BUDGETS;
type RunResult = Record<Metric, number>;

/** Installed before the page's own scripts: frame, long-task and event-timing recorders. */
function instrument(modules: number): void {
  type Perf = {
    frames: number[];
    longTasks: Array<[number, number]>;
    events: Array<{ name: string; start: number; duration: number; id: number }>;
    firstCell: number | null;
    firstFullPaint: number | null;
  };
  const perf: Perf = {
    frames: [],
    longTasks: [],
    events: [],
    firstCell: null,
    firstFullPaint: null,
  };
  (window as unknown as { __perf: Perf }).__perf = perf;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) perf.longTasks.push([entry.startTime, entry.duration]);
  }).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as PerformanceEventTiming[]) {
      if (entry.interactionId) {
        perf.events.push({
          name: entry.name,
          start: entry.startTime,
          duration: entry.duration,
          id: entry.interactionId,
        });
      }
    }
  }).observe({ type: 'event', durationThreshold: 16, buffered: true } as PerformanceObserverInit);
  const tick = (time: number) => {
    perf.frames.push(time);
    if (perf.firstFullPaint === null) {
      const cells = document.querySelectorAll('[data-testid="live-cell"]').length;
      if (cells > 0 && perf.firstCell === null) perf.firstCell = time;
      const loading = document.querySelector(
        '[data-testid="live-archetype-loading"], [data-testid="live-now-skeleton"]',
      );
      // Hydrated too: the board is a painted, interactive canvas, not server HTML waiting for JS.
      const hydrated = '__livePerf' in window;
      if (cells >= modules && !loading && hydrated) perf.firstFullPaint = time;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

type PagePerf = {
  frames: number[];
  longTasks: Array<[number, number]>;
  events: Array<{ name: string; start: number; duration: number; id: number }>;
  firstCell: number | null;
  firstFullPaint: number | null;
};

const readPerf = (page: Page) =>
  page.evaluate(() => (window as unknown as { __perf: PagePerf }).__perf);

function droppedFrames(frames: readonly number[], from: number, to: number): number {
  let dropped = 0;
  for (let i = 1; i < frames.length; i += 1) {
    const at = frames[i] ?? 0;
    const delta = at - (frames[i - 1] ?? 0);
    if (at > from && at <= to && delta > DROPPED_FRAME_MS) dropped += 1;
  }
  return dropped;
}

function tasksIn(tasks: ReadonlyArray<[number, number]>, from: number, to: number) {
  const inside = tasks.filter(
    ([start, duration]) => start >= from && start <= to && duration > LONG_TASK_MS,
  );
  return { count: inside.length, longest: Math.max(0, ...inside.map(([, duration]) => duration)) };
}

async function measureOnce(baseUrl: string): Promise<RunResult> {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      locale: 'en-US',
      timezoneId: 'UTC',
    });
    // The chip's op answers as the Backend would for a window switch whose new read is pending.
    await context.route('**/api/live/ops', (route) =>
      route.fulfill({
        status: route.request().method() === 'OPTIONS' ? 204 : 200,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': 'POST, OPTIONS',
          'content-type': 'application/json',
        },
        body: route.request().method() === 'OPTIONS' ? '' : JSON.stringify({ modules: [] }),
      }),
    );
    await context.addInitScript(instrument, MODULES);
    const page = await context.newPage();
    page.on('pageerror', (error) => console.warn('[page error]', error.message.slice(0, 300)));
    page.on('console', (message) => {
      if (message.type() === 'error') console.warn('[console error]', message.text().slice(0, 300));
    });
    const cdp = await context.newCDPSession(page);
    await page.goto(`${baseUrl}/en/live-perf`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () => (window as unknown as { __perf: PagePerf }).__perf.firstFullPaint !== null,
      undefined,
      { timeout: 60_000 },
    );
    const painted = await readPerf(page);
    const firstFullPaint = painted.firstFullPaint ?? Number.NaN;
    await page.waitForTimeout(ENTRY_TAIL_MS + 300);
    const entry = await readPerf(page);
    const entryEnd = firstFullPaint + ENTRY_TAIL_MS;
    const load = tasksIn(entry.longTasks, 0, entryEnd);
    // The entry starts with the first module on screen; frames before it are the page booting.
    const firstCell = entry.firstCell ?? firstFullPaint;
    const entryDropped = droppedFrames(entry.frames, firstCell, entryEnd);
    const htmlMs = await page.evaluate(
      () =>
        (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).responseEnd,
    );
    const drops = entry.frames
      .map((at, i) => [
        Math.round(at - firstFullPaint),
        Math.round(at - (entry.frames[i - 1] ?? at)),
      ])
      .filter(
        ([at, delta]) =>
          (at ?? 0) > firstCell - firstFullPaint &&
          (at ?? 0) <= ENTRY_TAIL_MS &&
          (delta ?? 0) > DROPPED_FRAME_MS,
      );
    console.info('  entry drops [ms after full paint, frame ms]:', JSON.stringify(drops));
    console.info(
      '  long tasks [start, ms]:',
      JSON.stringify(entry.longTasks.map(([at, d]) => [Math.round(at), Math.round(d)])),
    );

    await cdp.send('HeapProfiler.collectGarbage');
    const heap = await cdp.send('Runtime.getHeapUsage');

    const { refreshAt, folded } = await page.evaluate(() => {
      const at = performance.now();
      const count = (
        window as unknown as { __livePerf: { refreshAll: () => number } }
      ).__livePerf.refreshAll();
      return { refreshAt: at, folded: count };
    });
    if (folded !== MODULES) throw new Error(`the refresh folded ${folded} of ${MODULES} modules`);
    await page.waitForTimeout(REFRESH_WINDOW_MS + 200);
    const refreshed = await readPerf(page);
    const refresh = tasksIn(refreshed.longTasks, refreshAt, refreshAt + REFRESH_WINDOW_MS);
    console.info(
      '  refresh frames over budget [ms after refresh, frame ms]:',
      JSON.stringify(
        refreshed.frames
          .map((at, i) => [
            Math.round(at - refreshAt),
            Math.round(at - (refreshed.frames[i - 1] ?? at)),
          ])
          .filter(
            ([at, d]) =>
              (at ?? 0) > 0 && (at ?? 0) <= REFRESH_WINDOW_MS && (d ?? 0) > DROPPED_FRAME_MS,
          ),
      ),
    );
    const refreshDropped = droppedFrames(
      refreshed.frames,
      refreshAt,
      refreshAt + REFRESH_WINDOW_MS,
    );

    const chip = page
      .locator('[data-testid="live-window-chip"][aria-pressed="false"]:enabled')
      .first();
    await chip.scrollIntoViewIfNeeded();
    // A pointer shows a module's actions on hover, as a person reaches for the chip.
    await chip.locator('xpath=ancestor::article[1]').hover();
    await page.waitForTimeout(400);
    const clickAt = await page.evaluate(() => performance.now());
    await chip.click();
    await page.waitForTimeout(1000);
    const clicked = await readPerf(page);
    const inp = Math.max(
      0,
      ...clicked.events.filter((e) => e.start >= clickAt).map((e) => e.duration),
    );

    return {
      htmlMs: Math.round(htmlMs),
      firstCellMs: Math.round(firstCell),
      firstFullPaintMs: Math.round(firstFullPaint),
      entrySettledMs: Math.round(entryEnd),
      loadLongTasks: load.count,
      loadLongestTaskMs: Math.round(load.longest),
      entryDroppedFrames: entryDropped,
      refreshLongTasks: refresh.count,
      refreshLongestTaskMs: Math.round(refresh.longest),
      refreshDroppedFrames: refreshDropped,
      chipInpMs: Math.round(inp),
      jsHeapMb: Math.round((heap.usedSize / 1024 / 1024) * 10) / 10,
    };
  } finally {
    await browser.close();
  }
}

const median = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};

async function waitForServer(url: string, timeoutMs: number): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((done) => setTimeout(done, 1000));
  }
  throw new Error(`the dev server did not answer ${url} in ${timeoutMs / 1000} s`);
}

function startDevServer(port: number): ChildProcess {
  const root = resolve(import.meta.dir, '..');
  return spawn('bun', ['run', '--bun', 'next', 'dev', '--turbopack', '-p', String(port)], {
    cwd: root,
    env: { ...process.env, NEXT_DIST_DIR: '.next/live-perf', NODE_ENV: 'development' },
    stdio: 'ignore',
    detached: true,
  });
}

function stop(server: ChildProcess | null): void {
  if (!server?.pid) return;
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch {
    // already gone
  }
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  const port = 3158;
  const server = options.url ? null : startDevServer(port);
  const baseUrl = options.url ?? `http://localhost:${port}`;
  const cleanup = () => stop(server);
  process.on('SIGINT', () => {
    cleanup();
    process.exit(130);
  });
  try {
    await waitForServer(`${baseUrl}/en/live-perf`, 300_000);
    await measureOnce(baseUrl); // warm-up: compiles every chunk the board loads
    const runs: RunResult[] = [];
    for (let i = 0; i < options.runs; i += 1) {
      runs.push(await measureOnce(baseUrl));
      console.info(`run ${i + 1}/${options.runs}`, JSON.stringify(runs.at(-1)));
    }
    const metrics = Object.keys(BUDGETS) as Metric[];
    const medians = Object.fromEntries(
      metrics.map((metric) => [metric, median(runs.map((run) => run[metric]))]),
    ) as RunResult;
    const rows = metrics.map((metric) => {
      const { max, label } = BUDGETS[metric];
      const value = medians[metric];
      return { metric, value, budget: label, pass: max === null ? null : value <= max };
    });
    console.info(
      `\n| metric | value (median of ${runs.length}) | budget | pass |\n|---|---|---|---|`,
    );
    for (const row of rows) {
      console.info(
        `| ${row.metric} | ${row.value} | ${row.budget} | ${row.pass === null ? '-' : row.pass ? 'yes' : 'NO'} |`,
      );
    }
    writeFileSync(
      options.out,
      `${JSON.stringify({ label: options.label, at: new Date().toISOString(), modules: MODULES, runs, medians, rows }, null, 2)}\n`,
    );
    console.info(`\nwrote ${options.out}`);
  } finally {
    cleanup();
  }
}

await main();
