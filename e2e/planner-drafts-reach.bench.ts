#!/usr/bin/env bun
// planner:drafts-reach:e2e:bench
//
// WHAT IT PROVES, in a real Chromium against the real Planner, a real local Next app and the
// real Fastify Backend over LOCAL Supabase, with bench-brand drafts:
//   1. The drafts list loads through the app's own origin (GET /api/organic/calendar/drafts),
//      and the browser never calls the API host for it.
//   2. A draft whose stored signed URL has expired, on an object that exists, shows its image
//      once the re-sign answers (no media-missing); a draft whose image object is gone shows a
//      media-missing state with Reattach, and the week card carries the marker.
//   3. A burst of 10 realtime row changes costs at most 2 full-list GETs.
//   4. With the Backend stopped, a reload attempt raises the role="alert" banner with Retry and
//      keeps the drafts already on screen; a fresh page load shows the banner instead of a
//      silently empty calendar; the failure log line has a status and no token.
//   5. With the Backend back, Retry loads the drafts and the banner goes.
//
// BRANDLEGACY, 2026-12-14: a customer's browser stopped reaching the API host (an edge block),
// the drafts request failed inside an empty catch, and the Planner drew an empty calendar while
// published posts (already same-origin) kept rendering. Separately, realtime-triggered full
// refetches pulled a 1.4 MB list ~50x an hour.
//
// Local only: it refuses any Supabase that is not 127.0.0.1/localhost, writes only rows it
// creates on the synthetic bench brand (plus one 1x1 PNG it uploads under that brand's prefix),
// and deletes them by id and path when it ends.

import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { type Browser, chromium, type Locator, type Page } from 'playwright';
import { mintSessionWithPassword } from './support/auth';
import { createBenchRecorder } from './support/benchRecorder';
import { type LocalBackend, startLocalBackend } from './support/localBackend';

const BENCH = 'planner:drafts-reach:e2e:bench';
const APP_PORT = 3121;
const BACKEND_PORT = 4411;
const APP = `http://127.0.0.1:${APP_PORT}`;
const BACKEND = `http://127.0.0.1:${BACKEND_PORT}`;
const FRONTEND_DIR = process.cwd();
const DIST_DIR = '.next/planner-drafts-reach';
const MIN_FREE_GIB = 20;
const PAGE_TIMEOUT_MS = 600_000;
// The planner route's first dev compile; on a loaded shared machine it has run past 10 min.
const FIRST_COMPILE_TIMEOUT_MS = 1_500_000;

// The local fixture owner and the synthetic bench brand (e2e/support/plannerBench.ts).
const OWNER_EMAIL = 'local@continuum.test';
const OWNER_PASSWORD = 'localdev123';
const OWNER_ID = '00000000-0000-0000-0000-0000000000a1';
const BRAND_ID = '00000000-0000-4000-8000-0000000000b2';
const MEDIA_BUCKET = 'brand-profile-assets';

const RUN = crypto.randomUUID().slice(0, 8);
const TITLE_TEXT = `Reach bench text ${RUN}`;
const TITLE_IMAGE = `Reach bench image ${RUN}`;
const TITLE_RECOVER = `Reach bench stored image ${RUN}`;
const MISSING_PATH = `${BRAND_ID}/planner-drafts-reach/${RUN}/missing.png`;
const PRESENT_PATH = `${BRAND_ID}/planner-drafts-reach/${RUN}/present.png`;
// A real 1x1 PNG: the object the "stored URL expired" draft points at does exist.
const ONE_PIXEL_PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ),
  (char) => char.charCodeAt(0),
);
const BURST = 10;
const MAX_BURST_GETS = 2;

const notes: string[] = [];
const rec = createBenchRecorder(BENCH, notes);

function fail(message: string): never {
  throw new Error(`[${BENCH}] ${message}`);
}

// ---- environment: the FRONTEND's local overrides, never the Backend .env the script loads ----

function readEnvFile(file: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!match?.[1]) continue;
    out[match[1]] = (match[2] ?? '').replace(/^["']|["']$/g, '');
  }
  return out;
}

const localEnv = readEnvFile(path.join(FRONTEND_DIR, '.env.local'));
const SUPABASE_URL = (localEnv.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(SUPABASE_URL)) {
  fail(
    `refusing to run: Continuum-Frontend/.env.local must point at the local stack (got "${SUPABASE_URL || 'nothing'}"). Run bun run supabase:env:local.`,
  );
}
const SERVICE_KEY = localEnv.SUPABASE_SERVICE_ROLE_KEY ?? fail('no local service key');
// The session helpers read process.env; point them at the same local stack.
for (const key of [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
]) {
  if (localEnv[key]) process.env[key] = localEnv[key];
}
// The minted session cookies are scoped to this host (e2e/support/auth.ts resolveCookieDomain).
process.env.PLAYWRIGHT_BASE_URL = APP;

function freeGiB(): number {
  const out = execFileSync('df', ['-BG', '--output=avail', '/'], { encoding: 'utf8' });
  return Number(out.split('\n')[1]?.replace(/[^0-9]/g, '') ?? 0);
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const drafts = () => admin.schema('organic').from('organic_calendar_drafts');

// ---- fixtures ----

const createdDraftIds: string[] = [];
const uploadedPaths: string[] = [];
let previousActiveBrand: string | null = null;

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

async function seedDrafts(): Promise<{ textId: string; imageId: string }> {
  const dayId = todayUtc();
  const base = {
    brand_id: BRAND_ID,
    user_id: OWNER_ID,
    platform: 'instagram',
    platform_account_id: 'unassigned',
    status: 'draft',
    scheduled_date: `${dayId}T23:00:00.000Z`,
  };
  const textId = crypto.randomUUID();
  const imageId = crypto.randomUUID();
  const recoverId = crypto.randomUUID();
  const upload = await admin.storage
    .from(MEDIA_BUCKET)
    .upload(PRESENT_PATH, ONE_PIXEL_PNG, { contentType: 'image/png', upsert: false });
  if (upload.error) fail(`could not upload the bench image: ${upload.error.message}`);
  uploadedPaths.push(PRESENT_PATH);
  const storedImage = (storagePath: string) => ({
    role: 'primary',
    kind: 'image',
    slideIndex: 0,
    bucket: MEDIA_BUCKET,
    storagePath,
    // What every persisted draft carries an hour after upload: a signature that no longer works.
    storageUrl: `${SUPABASE_URL}/storage/v1/object/sign/${MEDIA_BUCKET}/${storagePath}?token=expired`,
    mimeType: 'image/png',
  });
  const { error } = await drafts().insert([
    {
      ...base,
      id: textId,
      client_key: `drafts-reach-${RUN}-text`,
      media_stage: 'text_only',
      slot_data: { dayId, platform: 'instagram', title: TITLE_TEXT, timeOfDay: '23:00' },
      content_json: { copy: { caption: 'Same-origin drafts list bench.' } },
    },
    {
      ...base,
      id: imageId,
      client_key: `drafts-reach-${RUN}-image`,
      media_stage: 'realized',
      slot_data: { dayId, platform: 'instagram', title: TITLE_IMAGE, timeOfDay: '23:00' },
      content_json: {
        copy: { caption: 'A draft whose image object is gone.' },
        // The incident shape: the row names a storage object that does not exist.
        publishingAssets: [storedImage(MISSING_PATH)],
      },
    },
    {
      ...base,
      id: recoverId,
      client_key: `drafts-reach-${RUN}-stored`,
      media_stage: 'realized',
      scheduled_date: `${dayId}T22:00:00.000Z`,
      slot_data: { dayId, platform: 'instagram', title: TITLE_RECOVER, timeOfDay: '22:00' },
      content_json: {
        copy: { caption: 'A draft whose stored image URL has expired; the object is there.' },
        publishingAssets: [storedImage(PRESENT_PATH)],
      },
    },
  ]);
  if (error) fail(`could not seed bench drafts: ${error.message}`);
  createdDraftIds.push(textId, imageId, recoverId);
  return { textId, imageId };
}

async function pointOwnerAtBenchBrand(): Promise<void> {
  const prefs = admin.schema('brand_profiles').from('user_brand_preferences');
  const { data } = await prefs.select('active_brand_id').eq('user_id', OWNER_ID).maybeSingle();
  previousActiveBrand = (data?.active_brand_id as string | undefined) ?? null;
  const { error } = await prefs.upsert(
    { user_id: OWNER_ID, active_brand_id: BRAND_ID },
    { onConflict: 'user_id' },
  );
  if (error) fail(`could not select the bench brand: ${error.message}`);
}

// The Planner is an Organic surface: without the product the page redirects to billing. The
// grant is what the admin Contract override writes (e2e/support/billingBench.ts grantContract),
// made only when the bench brand has no subscription, and removed again by the run.
let grantedContract = false;

async function grantOrganicIfMissing(): Promise<void> {
  const billing = admin.schema('billing');
  const { count, error } = await billing
    .from('brand_subscriptions')
    .select('brand_id', { count: 'exact', head: true })
    .eq('brand_id', BRAND_ID);
  if (error) fail(`could not read the bench brand's subscription: ${error.message}`);
  if ((count ?? 0) > 0) {
    notes.push('bench brand already had a subscription; no grant made');
    return;
  }
  const subscription = await billing.from('brand_subscriptions').insert({
    brand_id: BRAND_ID,
    plan_code: 'contract',
    status: 'active',
    billing_model: 'contract',
  });
  if (subscription.error) fail(`contract subscription: ${subscription.error.message}`);
  grantedContract = true;
  const product = await billing
    .from('brand_products')
    .insert({ brand_id: BRAND_ID, product: 'organic_agent', source: 'contract', active: true });
  if (product.error) fail(`organic_agent grant: ${product.error.message}`);
  notes.push('granted the bench brand a local Contract organic_agent product for the run');
}

async function cleanup(): Promise<void> {
  if (grantedContract) {
    const billing = admin.schema('billing');
    await billing
      .from('brand_products')
      .delete()
      .eq('brand_id', BRAND_ID)
      .eq('product', 'organic_agent')
      .eq('source', 'contract');
    await billing
      .from('brand_subscriptions')
      .delete()
      .eq('brand_id', BRAND_ID)
      .eq('plan_code', 'contract');
  }
  if (createdDraftIds.length > 0) {
    const { error } = await drafts().delete().in('id', createdDraftIds);
    if (error) notes.push(`cleanup: bench drafts not deleted (${error.message})`);
  }
  if (uploadedPaths.length > 0) {
    const { error } = await admin.storage.from(MEDIA_BUCKET).remove(uploadedPaths);
    if (error) notes.push(`cleanup: bench image not removed (${error.message})`);
  }
  if (previousActiveBrand && previousActiveBrand !== BRAND_ID) {
    await admin
      .schema('brand_profiles')
      .from('user_brand_preferences')
      .update({ active_brand_id: previousActiveBrand })
      .eq('user_id', OWNER_ID);
  }
}

// ---- the app ----

async function answers(url: string, timeoutMs = 5_000): Promise<boolean> {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'manual',
    });
    return response.status > 0;
  } catch {
    return false;
  }
}

function killGroup(child: ChildProcess): void {
  try {
    if (child.pid) process.kill(-child.pid, 'SIGTERM');
  } catch {
    // Already gone.
  }
}

async function startApp(): Promise<() => void> {
  if (await answers(APP)) fail(`${APP} already answers; something else holds port ${APP_PORT}`);
  // A minimal environment, so Next resolves Supabase from .env.local (the local stack) and not
  // from production values inherited from the Backend .env this script was started with.
  const child = spawn('bun', ['run', 'dev'], {
    cwd: FRONTEND_DIR,
    detached: true,
    env: {
      PATH: process.env.PATH ?? '',
      HOME: process.env.HOME ?? '',
      TMPDIR: process.env.TMPDIR ?? '/tmp',
      NODE_ENV: 'development',
      NEXT_TELEMETRY_DISABLED: '1',
      PORT: String(APP_PORT),
      NEXT_DIST_DIR: DIST_DIR,
      API_URL: BACKEND,
      NEXT_PUBLIC_API_URL: BACKEND,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  // The whole dev output goes to a file: a failed start is diagnosed from it, not from a tail.
  const logFile = path.join(tmpdir(), `planner-drafts-reach-dev-${RUN}.log`);
  notes.push(`dev server log: ${logFile}`);
  const capture = (chunk: Buffer) => appendFileSync(logFile, chunk);
  child.stdout?.on('data', capture);
  child.stderr?.on('data', capture);
  // The first request compiles the route, which takes minutes on a loaded machine. A short
  // probe aborts it and the next probe starts over, so wait on one long request instead.
  for (const deadline = Date.now() + PAGE_TIMEOUT_MS; Date.now() < deadline; ) {
    if (await answers(`${APP}/login`, 300_000)) return () => killGroup(child);
    if (child.exitCode !== null) break;
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  killGroup(child);
  fail(`the Next app never came up on ${APP}; see ${logFile}`);
}

function startBackend(): Promise<LocalBackend> {
  // Nothing here needs the queue workers (realtime comes from the database trigger), and on a
  // shared machine they are most of a cold boot.
  process.env.BACKGROUND_WORKERS_ENABLED = 'false';
  process.env.LOCAL_BACKEND_LOG ??= path.join(tmpdir(), `planner-drafts-reach-backend-${RUN}.log`);
  return startLocalBackend({
    port: BACKEND_PORT,
    browserOrigin: APP,
    label: BENCH,
    supabase: 'local',
    readyTimeoutMs: 600_000,
  });
}

// The draft's card (week) or chip (month) on the calendar grid. The needs-attention rail lists the same titles, so a
// bare text match can land on the rail: it has no hover preview and survives a calendar wipe.
function draftCard(page: Page, title: string) {
  return page.locator('[data-draft-card]').filter({ hasText: title }).first();
}

// The empty middle of the top bar: the collapsed sidebar at the left edge expands on hover and
// swallows the pointer, and a parked pointer there closes any open hover card.
async function parkPointer(page: Page): Promise<void> {
  await page.mouse.move((page.viewportSize()?.width ?? 1440) / 2, 12);
}

async function showView(page: Page, view: 'Week' | 'Month'): Promise<void> {
  const toggle = page.getByRole('button', { name: view, exact: true }).first();
  let lastError = '';
  for (const deadline = Date.now() + 60_000; Date.now() < deadline; ) {
    if ((await toggle.getAttribute('aria-pressed')) === 'true') return;
    // The pointer starts at (0,0), over the sidebar, which expands across the toolbar on hover.
    await parkPointer(page);
    await toggle.click({ timeout: 5_000 }).catch((error: unknown) => {
      lastError = String(error);
    });
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  // Playwright's call log names what took the click (e.g. "<div …> intercepts pointer events").
  const blocker = lastError
    .split('\n')
    .filter((line) => /intercepts|not visible|not stable|disabled/.test(line))
    .slice(-2)
    .join(' / ');
  await saveScreenshot(page, `no-${view.toLowerCase()}-view`);
  fail(`the planner never switched to ${view} view: ${blocker || lastError.slice(0, 400)}`);
}

async function openHoverPreview(page: Page, title: string): Promise<Locator> {
  await parkPointer(page);
  await draftCard(page, title).hover();
  const preview = page.getByTestId('planner-draft-hover-preview').filter({ hasText: title });
  try {
    await preview.waitFor({ state: 'visible', timeout: 30_000 });
  } catch (error) {
    await saveScreenshot(page, 'no-hover-preview');
    fail(`the hover preview never opened over "${title}": ${String(error)}`);
  }
  return preview;
}

async function closeHoverPreview(page: Page): Promise<void> {
  await parkPointer(page);
  await page
    .getByTestId('planner-draft-hover-preview')
    .first()
    .waitFor({ state: 'detached', timeout: 20_000 })
    .catch((error: unknown) => {
      notes.push(
        `hover preview still open after parking the pointer: ${String(error).slice(0, 120)}`,
      );
    });
}

async function waitForPreviewImage(
  preview: Locator,
  objectName: string,
  timeoutMs: number,
): Promise<boolean> {
  for (const deadline = Date.now() + timeoutMs; Date.now() < deadline; ) {
    const loaded = await preview
      .locator('img')
      .evaluateAll(
        (images, name) =>
          images.some((image) => {
            const element = image as HTMLImageElement;
            return element.src.includes(name) && element.complete && element.naturalWidth > 0;
          }),
        objectName,
      )
      .catch(() => false);
    if (loaded) return true;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

async function previewImages(preview: Locator): Promise<string> {
  const sources = await preview
    .locator('img')
    .evaluateAll((images) =>
      images.map((image) => {
        const element = image as HTMLImageElement;
        return `${element.src.split('?')[0]} complete=${element.complete} w=${element.naturalWidth}`;
      }),
    )
    .catch((error: unknown) => [`unreadable: ${String(error).slice(0, 80)}`]);
  return `imgs: ${sources.join(' | ') || 'none'}`;
}

async function saveScreenshot(page: Page, name: string): Promise<void> {
  const file = path.join(tmpdir(), `planner-drafts-reach-${name}-${RUN}.png`);
  try {
    await page.screenshot({ path: file });
    notes.push(`screenshot: ${file}`);
  } catch (error) {
    notes.push(`screenshot ${name} failed: ${String(error)}`);
  }
}

// ---- what the page did ----

type ListRequest = { origin: string; at: number };
const listRequests: ListRequest[] = [];
const listResponses: Array<{ status: number; body: string }> = [];
const failureLogs: unknown[][] = [];

function watchPage(page: Page): void {
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname === '/api/organic/calendar/drafts' && request.method() === 'GET') {
      listRequests.push({ origin: url.origin, at: Date.now() });
    }
  });
  page.on('response', async (response) => {
    const url = new URL(response.url());
    if (url.pathname !== '/api/organic/calendar/drafts' || url.origin !== APP) return;
    if (response.ok()) return;
    listResponses.push({ status: response.status(), body: await response.text().catch(() => '') });
  });
  page.on('console', async (message) => {
    if (!message.text().includes('[planner] drafts load failed')) return;
    failureLogs.push(await Promise.all(message.args().map((arg) => arg.jsonValue())));
  });
}

const banner = (page: Page) => page.getByTestId('planner-drafts-load-error');

async function waitForQuiet(sinceCount: () => number, quietMs: number, maxMs: number) {
  const started = Date.now();
  let last = sinceCount();
  let lastChange = Date.now();
  while (Date.now() - started < maxMs) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const now = sinceCount();
    if (now !== last) {
      last = now;
      lastChange = Date.now();
    } else if (Date.now() - lastChange >= quietMs) {
      return;
    }
  }
}

async function main(): Promise<void> {
  const free = freeGiB();
  if (free < MIN_FREE_GIB) fail(`only ${free} GiB free; the floor is ${MIN_FREE_GIB} GiB`);
  notes.push(`disk: ${free} GiB free at start`);

  let backend: LocalBackend | null = null;
  let stopApp: (() => void) | null = null;
  let browser: Browser | null = null;
  try {
    const { imageId } = await rec.step(
      'seeds two bench-brand drafts (and the Organic grant) on local Supabase',
      async () => {
        await pointOwnerAtBenchBrand();
        await grantOrganicIfMissing();
        return seedDrafts();
      },
    );

    backend = await rec.step('starts the real Backend on local Supabase', startBackend);
    stopApp = await rec.step('starts the local Next app', startApp);

    browser = await chromium.launch({ headless: !process.argv.includes('--headed') });
    const context = await browser.newContext({ viewport: { width: 1920, height: 1000 } });
    const session = await mintSessionWithPassword(OWNER_EMAIL, OWNER_PASSWORD);
    await context.addCookies(session.cookies);
    const page = await context.newPage();
    page.setDefaultTimeout(180_000);
    watchPage(page);

    await rec.step('the drafts list loads same-origin and renders the bench drafts', async () => {
      await page.goto(`${APP}/organic?tab=planner&view=week`, {
        waitUntil: 'domcontentloaded',
        timeout: FIRST_COMPILE_TIMEOUT_MS,
      });
      await parkPointer(page);
      await draftCard(page, TITLE_TEXT).waitFor({ state: 'visible', timeout: 300_000 });
      await draftCard(page, TITLE_IMAGE).waitFor({ state: 'visible' });
      if (listRequests.length === 0) fail('no drafts list request was seen');
      const foreign = listRequests.filter((request) => request.origin !== APP);
      if (foreign.length > 0) {
        fail(`${foreign.length} drafts list request(s) went to ${foreign[0]?.origin}, not ${APP}`);
      }
      if (await banner(page).isVisible()) fail('the load-error banner is up on a good load');
      notes.push(`initial load: ${listRequests.length} same-origin list GET(s), 0 to the API host`);
    });

    await rec.step(
      'an expired stored URL on a real object recovers through the re-sign; no media-missing',
      async () => {
        // The hover preview is where draft media renders; existing planner specs open it from a
        // month chip, so this does too.
        await showView(page, 'Month');
        const preview = await openHoverPreview(page, TITLE_RECOVER);
        const loaded = await waitForPreviewImage(preview, 'present.png', 60_000);
        if (!loaded) {
          await saveScreenshot(page, 'stored-image-not-recovered');
          fail(`the stored image never loaded after its re-sign (${await previewImages(preview)})`);
        }
        if ((await preview.getByTestId('draft-media-missing').count()) > 0) {
          fail('an expired stored URL on an object that exists was called media missing');
        }
        await closeHoverPreview(page);
      },
    );

    await rec.step(
      'a draft whose image object is gone shows media missing + Reattach',
      async () => {
        const preview = await openHoverPreview(page, TITLE_IMAGE);
        const tile = preview.getByTestId('draft-media-missing');
        try {
          await tile.waitFor({ state: 'visible', timeout: 60_000 });
        } catch (error) {
          await saveScreenshot(page, 'no-media-missing');
          fail(
            `the preview opened but never showed media missing (${await previewImages(preview)}): ${String(error)}`,
          );
        }
        await tile.getByRole('button', { name: 'Reattach' }).waitFor({ state: 'visible' });
        await closeHoverPreview(page);
        // One failure, every surface: back on the week grid the card carries the marker too,
        // and the draft whose image recovered does not.
        await showView(page, 'Week');
        await draftCard(page, TITLE_IMAGE)
          .getByTestId('draft-card-media-missing')
          .waitFor({ state: 'attached', timeout: 30_000 });
        if (
          (await draftCard(page, TITLE_RECOVER).getByTestId('draft-card-media-missing').count()) > 0
        ) {
          fail('the recovered draft carries the media-missing marker on the week grid');
        }
      },
    );

    await rec.step(
      `a burst of ${BURST} realtime changes costs at most ${MAX_BURST_GETS} list GETs`,
      async () => {
        await waitForQuiet(() => listRequests.length, 3_000, 30_000);
        const before = listRequests.length;
        for (let index = 0; index < BURST; index += 1) {
          const { error } = await drafts()
            .update({
              slot_data: {
                dayId: todayUtc(),
                platform: 'instagram',
                title: TITLE_IMAGE,
                timeOfDay: '23:00',
                benchTick: index,
              },
            })
            .eq('id', imageId);
          if (error) fail(`burst write ${index} failed: ${error.message}`);
          await new Promise((resolve) => setTimeout(resolve, 60));
        }
        await waitForQuiet(() => listRequests.length, 4_000, 60_000);
        const gets = listRequests.length - before;
        notes.push(`burst: ${BURST} row writes -> ${gets} list GET(s) (real local realtime)`);
        if (gets === 0) fail('no list GET followed the burst: realtime did not reach the page');
        if (gets > MAX_BURST_GETS) fail(`${gets} list GETs for ${BURST} realtime changes`);
      },
    );

    await rec.step(
      'Backend down: a reload raises the banner and keeps the drafts on screen',
      async () => {
        await backend?.stop();
        backend = null;
        const { error } = await drafts()
          .update({
            slot_data: {
              dayId: todayUtc(),
              platform: 'instagram',
              title: TITLE_IMAGE,
              timeOfDay: '23:00',
              benchTick: 'down',
            },
          })
          .eq('id', imageId);
        if (error) fail(`could not nudge realtime: ${error.message}`);
        await banner(page).waitFor({ state: 'visible', timeout: 60_000 });
        if ((await banner(page).getAttribute('role')) !== 'alert')
          fail('the banner is not role=alert');
        await banner(page).getByRole('button', { name: 'Retry' }).waitFor({ state: 'visible' });
        await draftCard(page, TITLE_TEXT).waitFor({ state: 'visible', timeout: 5_000 });
        const proxied = listResponses.at(-1);
        if (proxied?.status !== 502 || !proxied.body.includes('upstream-unreachable')) {
          fail(
            `expected the same-origin route to answer 502 upstream-unreachable, got ${proxied?.status} ${proxied?.body.slice(0, 120)}`,
          );
        }
      },
    );

    await rec.step(
      'Backend down: a fresh page load shows the banner, not a silent empty calendar',
      async () => {
        await page.reload({ waitUntil: 'domcontentloaded' });
        await banner(page).waitFor({ state: 'visible', timeout: 180_000 });
        const line = failureLogs.at(-1)?.[1] as Record<string, unknown> | undefined;
        if (!line) fail('no "[planner] drafts load failed" log line was written');
        if (line.status !== 502 || line.networkFailure !== false || !('build' in line)) {
          fail(`log line lacks status/network/build: ${JSON.stringify(line)}`);
        }
        const logged = JSON.stringify(failureLogs);
        if (
          /eyJ[A-Za-z0-9_-]{10,}/.test(logged) ||
          logged.includes(BRAND_ID) ||
          logged.includes(OWNER_EMAIL)
        ) {
          fail('the failure log line carries a token, the brand or the user');
        }
      },
    );

    await rec.step('Backend back: Retry loads the drafts and clears the banner', async () => {
      backend = await startBackend();
      await parkPointer(page);
      await banner(page).getByRole('button', { name: 'Retry' }).click();
      await banner(page).waitFor({ state: 'detached', timeout: 120_000 });
      await draftCard(page, TITLE_TEXT).waitFor({ state: 'visible', timeout: 60_000 });
      await draftCard(page, TITLE_IMAGE).waitFor({ state: 'visible' });
    });

    const foreignTotal = listRequests.filter((request) => request.origin !== APP).length;
    rec.record(
      'every drafts list request in the run was same-origin',
      foreignTotal === 0 ? 'PASS' : 'FAIL',
      `${listRequests.length} total, ${foreignTotal} to another origin`,
    );
  } catch (error) {
    notes.push(
      `stopped at: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`,
    );
  } finally {
    await browser?.close().catch(() => undefined);
    stopApp?.();
    await backend?.stop().catch(() => undefined);
    await cleanup().catch((error: unknown) =>
      notes.push(`cleanup failed: ${error instanceof Error ? error.message : String(error)}`),
    );
    rec.print();
    process.exit(rec.failed() ? 1 : 0);
  }
}

await main();
