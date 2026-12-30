/**
 * WI-678: drives one real onboarding in Chromium and prints what it saw, one JSON line at a time.
 *
 * Started by Continuum-Backend/scripts/onboarding-wi678-e2e-bench.ts, which owns the bench user,
 * the database reads and the scoring. The first line on stdin is the job (it carries the session,
 * so it never reaches a file or the process list); each later line answers a "need".
 *
 *   bun e2e/wi678/journey.ts --describe   what this UI supports, without opening a browser
 */
import { createInterface } from 'node:readline';
import { type BrowserContext, chromium, type Page } from '@playwright/test';
import { currentSurface, type Intake, type JourneyControls, type Phase } from './currentSurface';
import { installObserver, type ObserverHost } from './observer';

interface Job {
  appUrl: string;
  apiUrl: string;
  scenario: 'complete' | 'resume';
  storageState: Awaited<ReturnType<BrowserContext['storageState']>>;
  intake: Intake;
  photos: JourneyControls['photos'];
}

const surface = currentSurface;
const print = (entry: Record<string, unknown>) => console.log(JSON.stringify(entry));
const now = () => performance.timeOrigin + performance.now();

if (process.argv.includes('--describe')) {
  print({
    surface: surface.name,
    kinds: surface.kinds,
    posts: surface.observer.posts.map(({ post }) => post),
  });
  process.exit(0);
}

const answers = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
async function nextLine(): Promise<string> {
  const { value, done } = await answers.next();
  if (done) throw new Error('the runner closed the connection');
  return value;
}
async function need(what: string): Promise<void> {
  print({ type: 'need', atMs: now(), what });
  const answer = await nextLine();
  if (answer !== what) throw new Error(`asked the runner for ${what}, got ${answer}`);
}

const job = JSON.parse(await nextLine()) as Job;
const isLocal = (url: URL) => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname);
for (const address of [job.appUrl, job.apiUrl])
  if (!isLocal(new URL(address))) throw new Error(`refusing ${address}: this bench is local only`);
const browser = await chromium.launch();

async function openPage(storageState: Job['storageState']): Promise<Page> {
  const context = await browser.newContext({
    storageState,
    viewport: { width: 1440, height: 900 },
    locale: 'en-US',
    // A service worker's requests would pass the block below unseen.
    serviceWorkers: 'block',
  });
  await context.exposeFunction('__wi678Emit', (line: string) => console.log(line));
  await context.addInitScript(installObserver, surface.observer);
  const page = await context.newPage();
  // Playwright's own default is to wait forever for a control that never comes.
  page.setDefaultTimeout(60_000);
  const report = (source: 'page' | 'http', detail: string) =>
    print({ type: 'error', atMs: now(), source, detail: detail.slice(0, 300) });
  // A Frontend configured for a hosted project must not reach it from here.
  const isHosted = (url: URL) => /^(https?|wss?):$/.test(url.protocol) && !isLocal(url);
  const blocked = new Set<string>();
  const block = (address: string) => {
    const { host } = new URL(address);
    if (!blocked.has(host)) report('http', `blocked ${host}: this bench is local only`);
    blocked.add(host);
  };
  await context.route(isHosted, (route) => {
    block(route.request().url());
    return route.abort();
  });
  await context.routeWebSocket(isHosted, (socket) => {
    block(socket.url());
    return socket.close();
  });
  page.on('pageerror', (error) => report('page', error.message));
  page.on('dialog', (dialog) => void dialog.accept());
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (response.status() >= 500 && [job.appUrl, job.apiUrl].includes(url.origin))
      report('http', `${response.status()} ${response.request().method()} ${url.pathname}`);
  });
  await page.goto(`${job.appUrl}/onboarding`, { waitUntil: 'domcontentloaded' });
  return page;
}

function controlsFor(page: Page): JourneyControls {
  const mark = (phase: Phase) => print({ type: 'phase', atMs: now(), phase });
  return {
    page,
    intake: job.intake,
    photos: job.photos,
    decide: (what, choice, note) =>
      print({ type: 'decision', atMs: now(), what, choice, note: note ?? null }),
    need,
    async waitingOn(phase, work) {
      mark(phase);
      try {
        return await work();
      } finally {
        mark('customer');
      }
    },
  };
}

const flushFrames = (page: Page) =>
  page
    .evaluate(() => (window as unknown as ObserverHost).__wi678FlushFrames?.())
    .catch(() => undefined);

let page = await openPage(job.storageState);
let end: { outcome: 'completed' | 'abandoned'; reason: string | null };
try {
  let controls = controlsFor(page);
  await surface.start(controls);
  await surface.reachInformation(controls);
  // Before the yes, so the correction is in what the posts are made from.
  const correction = await surface.correctInformation(controls);
  await surface.confirmIdentity(controls);
  await surface.choosePhotos(controls);
  if (job.scenario === 'resume') {
    // Leaves with the correction saved and the posts being made: the most there is to lose.
    await need('snapshot_before');
    const session = await page.context().storageState();
    await flushFrames(page);
    await page.context().close();
    // Same person, another device: the session carries over and nothing the page stored does.
    page = await openPage({ cookies: session.cookies, origins: [] });
    controls = controlsFor(page);
    const text = await surface.readInformation(controls);
    // Work done twice only shows once the page has picked everything up again.
    await surface.reachPosts(controls);
    await need('snapshot_after');
    print({ type: 'resumed', atMs: now(), editKept: text.includes(correction) });
  } else {
    await surface.reachPosts(controls);
    await surface.chooseFavorite(controls);
    await surface.review(controls);
    await surface.enterApplication(controls);
    print({ type: 'milestone', name: 'application_entered', atMs: now() });
  }
  end = { outcome: 'completed', reason: null };
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  // Playwright puts what it waited for on its own line, under a generic first one.
  const lines = message.replaceAll(/\u001b\[\d+m/g, '').split('\n');
  const locator = lines.find((line) => /^\s*(Locator:|- waiting for)/.test(line))?.trim();
  end = {
    outcome: 'abandoned',
    reason: [lines[0], locator].filter(Boolean).join(' ').slice(0, 300),
  };
}
await flushFrames(page);
print({ type: 'end', atMs: now(), ...end });
await browser.close();
process.exit(0);
