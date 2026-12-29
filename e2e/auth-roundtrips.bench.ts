/**
 * auth:roundtrips:e2e:bench — what signing in, opening a page, switching brand, impersonating and
 * signing out cost in requests to Supabase, and that each of them lands where it should.
 *
 * LOCAL ONLY: refuses a Supabase that is not the local stack. The real app (next dev) in a real
 * Chrome, with every Supabase request passing through a counting proxy in this process. Counts
 * do not depend on how fast the machine is, so they are the measurement; "hops" is the longest
 * chain of requests that waited for each other, which is what a person waits for. A page's own
 * follow-up reads can land in one step or the next, so totals move by a few between runs: the
 * checks are on the calls that must and must not be there.
 *
 * NOT exercised: Google sign-in, the e-mail itself, the Continuum Backend (a stand-in answers 404).
 *
 * Usage: bun run auth:roundtrips:e2e:bench [-- --app <another checkout of this app>] [--count-only]
 * --count-only prints the counts and skips the limits, to measure a checkout from before them.
 */
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { type Browser, chromium, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { createBenchRecorder } from './support/benchRecorder';
import { installedChromeLaunch } from './support/installedChrome';

const upstream = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '').replace(
  /\/$/,
  '',
);
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY ?? '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(upstream) || !anonKey || !serviceKey) {
  console.error('auth:roundtrips:e2e:bench writes rows: point it at the local Supabase stack');
  process.exit(2);
}
const args = process.argv.slice(2);
const appDir = resolve(args.includes('--app') ? (args[args.indexOf('--app') + 1] ?? '.') : '.');
const countOnly = args.includes('--count-only');

const recorder = createBenchRecorder('auth:roundtrips:e2e:bench', [
  'Requests are counted, not timed: next dev compiles as it goes.',
]);
function check(step: string, ok: boolean, detail: string): void {
  recorder.record(step, ok ? 'PASS' : 'FAIL', detail);
  console.error(`${ok ? '✓' : '✗'} ${step} — ${detail}`);
}

// ── The counting proxy ─────────────────────────────────────────────────────────────────────
type Seen = { call: string; fromServer: boolean; start: number; end: number };
let seen: Seen[] = [];
// Long enough that two requests which overlap did not wait for each other.
const HOP_MS = 25;
const proxy = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  idleTimeout: 120,
  async fetch(request) {
    const url = new URL(request.url);
    const entry: Seen = {
      call: `${request.method} ${url.pathname.replace('/rest/v1/', '')}`,
      fromServer: !/Mozilla/.test(request.headers.get('user-agent') ?? ''),
      start: performance.now(),
      end: Number.POSITIVE_INFINITY,
    };
    if (request.method !== 'OPTIONS') seen.push(entry);
    const headers = new Headers(request.headers);
    headers.delete('host');
    headers.set('accept-encoding', 'identity');
    await Bun.sleep(HOP_MS);
    const answer = await fetch(`${upstream}${url.pathname}${url.search}`, {
      method: request.method,
      headers,
      body: request.body ? await request.arrayBuffer() : undefined,
      redirect: 'manual',
    });
    const body = await answer.arrayBuffer();
    entry.end = performance.now();
    return new Response(answer.status === 204 ? null : body, {
      status: answer.status,
      headers: answer.headers,
    });
  },
});

/** Requests by how many others each had to wait for: the first group waited for none. */
function hopsOf(requests: Seen[]): Seen[][] {
  const groups: Seen[][] = [];
  const depth = new Map<Seen, number>();
  for (const r of [...requests].sort((x, y) => x.start - y.start)) {
    const before = [...depth].filter(([other]) => other.end <= r.start).map(([, d]) => d);
    const own = before.length ? Math.max(...before) + 1 : 0;
    depth.set(r, own);
    (groups[own] ??= []).push(r);
  }
  return groups;
}

type Cost = { requests: Seen[]; hops: number; summary: string };

/** What the server asked Supabase from the start of `act` until the page has settled. */
async function costOf(act: () => Promise<void>): Promise<Cost> {
  await quiet();
  seen = [];
  await act();
  await quiet();
  const requests = seen.filter((r) => r.fromServer);
  const groups = hopsOf(requests);
  const chain = groups.map((group) => group.map((r) => r.call).join(' + ')).join(' → ');
  return {
    requests,
    hops: groups.length,
    summary: `${requests.length} requests in ${groups.length} hops: ${chain || 'none'}`,
  };
}

/** Until the server has asked nothing for a second. A page that polls is let go after ten. */
async function quiet(): Promise<void> {
  const deadline = performance.now() + 10_000;
  while (performance.now() < deadline) {
    const now = performance.now();
    if (!seen.some((r) => r.fromServer && (r.end > now || now - r.end < 1_000))) return;
    await Bun.sleep(100);
  }
}

const calls = (cost: Cost, pattern: RegExp) => cost.requests.filter((r) => pattern.test(r.call));
const SHELL = /rpc\/app_shell$/;
// What only the shell used to read, one after another. resolve_active_brand_for_session is not here:
// the beacon that reports an unreachable Backend asks for it too, and this Backend answers 404.
const SHELL_PARTS = / (permissions|invites|rpc\/get_brand_ent)/;

// ── The people ─────────────────────────────────────────────────────────────────────────────
const service = createClient(upstream, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const RUN = `bench-rt-${Date.now().toString(36)}`;
const password = randomUUID();
const userIds: string[] = [];
const brandIds: string[] = [];

async function person(name: string): Promise<{ id: string; email: string }> {
  const email = `${RUN}-${name}@continuum.test`;
  const { data, error } = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw new Error(`create ${name}: ${error.message}`);
  userIds.push(data.user.id);
  return { id: data.user.id, email };
}

async function brand(name: string, ownerId: string): Promise<{ id: string; name: string }> {
  const row = { id: randomUUID(), brand_name: `${RUN} ${name}`, created_by: ownerId };
  const db = service.schema('brand_profiles');
  const { error } = await db
    .from('brand_profiles')
    .insert({ ...row, completed_at: new Date().toISOString() });
  if (error) throw new Error(`create brand: ${error.message}`);
  brandIds.push(row.id);
  const { error: grantError } = await db
    .from('permissions')
    .upsert(
      { brand_profile_id: row.id, user_id: ownerId, role: 'owner' },
      { onConflict: 'brand_profile_id,user_id' },
    );
  if (grantError) throw new Error(`grant: ${grantError.message}`);
  return { id: row.id, name: row.brand_name };
}

async function oneTimeToken(email: string): Promise<string> {
  const { data, error } = await service.auth.admin.generateLink({ type: 'magiclink', email });
  if (error) throw new Error(`token: ${error.message}`);
  return data.properties.hashed_token;
}

// ── The app ────────────────────────────────────────────────────────────────────────────────
const free = Bun.serve({ port: 0, fetch: () => new Response() });
const port = free.port;
await free.stop(true);
// Not 127.0.0.1: Next rewrites that to localhost in request.nextUrl, and a redirect to the other
// name loses the cookies.
const origin = `http://localhost:${port}`;
const supabaseUrl = `http://127.0.0.1:${proxy.port}`;
// Stands in for the Continuum Backend: it answers at once, and knows nothing.
const backend = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch: () =>
    Response.json(
      { error: 'not in this bench' },
      {
        status: 404,
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      },
    ),
});
const backendUrl = `http://127.0.0.1:${backend.port}`;
const appLog: string[] = [];
const app = spawn('bun', ['run', 'dev'], {
  cwd: appDir,
  detached: true,
  env: {
    PATH: process.env.PATH ?? '',
    HOME: process.env.HOME ?? '',
    PORT: String(port),
    HOSTNAME: '127.0.0.1',
    NEXT_TELEMETRY_DISABLED: '1',
    NEXT_DIST_DIR: '.next/auth-roundtrips-e2e',
    NEXT_TSCONFIG_PATH: 'tsconfig.e2e.json',
    NEXT_PUBLIC_SITE_URL: origin,
    NEXT_PUBLIC_SUPABASE_URL: supabaseUrl,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY: anonKey,
    SUPABASE_SERVICE_ROLE_KEY: serviceKey,
    NEXT_PUBLIC_API_URL: backendUrl,
    API_URL: backendUrl,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
app.stdout.on('data', (chunk) => appLog.push(String(chunk)));
app.stderr.on('data', (chunk) => appLog.push(String(chunk)));

const DESKTOP = { width: 1440, height: 900 };
const PAGE = '/settings/profile';
const switcher = (page: Page) => page.getByTestId('brand-switcher-bar');
/** The brand the page is on, from the switcher's own label ("Switch brand: <name>"). */
const brandOf = async (page: Page) =>
  ((await switcher(page).getAttribute('aria-label')) ?? '').replace(/^Switch brand: /, '');

/** Presses until the menu opens: a press before React has the page does nothing. */
async function openSwitcher(page: Page): Promise<void> {
  const search = page.getByPlaceholder('Search brands...');
  for (let attempt = 0; attempt < 20; attempt++) {
    await switcher(page).focus();
    await page.keyboard.press('Enter');
    if (await search.waitFor({ timeout: 2_000 }).then(() => true, () => false)) return;
  }
  throw new Error('the brand switcher did not open');
}

async function signIn(page: Page, email: string): Promise<void> {
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: /password/i }).first().click().catch(() => {});
  await page.locator('input[type=password]').fill(password);
  await page.keyboard.press('Enter');
  await page.waitForURL((url) => url.pathname === PAGE, { waitUntil: 'commit' });
  await switcher(page).waitFor();
}

async function run(browser: Browser, measured: boolean): Promise<void> {
  const report = (step: string, ok: boolean, detail: string) => {
    if (measured) check(step, ok, detail);
    else console.error(`  warm-up: ${step} — ${detail}`);
  };
  const within = (step: string, cost: Cost, ok: boolean) =>
    report(step, countOnly || ok, cost.summary);

  // The first pass waits for next dev to compile each route, minutes on a busy machine.
  const patience = measured ? 60_000 : 240_000;
  const owner = await person(measured ? 'owner' : 'warm');
  const first = await brand('one', owner.id);
  const second = await brand('two', owner.id);
  const context = await browser.newContext({ baseURL: origin, locale: 'en-US', viewport: DESKTOP });
  const page = await context.newPage();
  page.setDefaultTimeout(patience);

  await page.goto(`/login?redirectTo=${PAGE}`);
  await page.locator('input[type=email]').waitFor();
  const login = await costOf(() => signIn(page, owner.email));
  within('1 password sign-in opens the page asked for', login, calls(login, SHELL).length === 1);

  const load = await costOf(async () => {
    await page.reload();
    await switcher(page).waitFor();
  });
  within(
    '2 a page load reads the whole shell in one request',
    load,
    calls(load, SHELL).length === 1 && calls(load, SHELL_PARTS).length === 0,
  );

  const shown = (await brandOf(page)) === first.name ? first : second;
  const target = shown === first ? second : first;
  const change = await costOf(async () => {
    await openSwitcher(page);
    await page.getByPlaceholder('Search brands...').fill(target.name);
    await page.getByRole('option', { name: target.name }).click();
    await page.getByRole('button', { name: `Switch brand: ${target.name}` }).waitFor();
  });
  within(
    '3 a brand switch is one write and one read',
    change,
    calls(change, /user_brand_preferences$/).length === 1 &&
      calls(change, SHELL).length === 1 &&
      calls(change, /PUT \/auth\/v1\/user$/).length === 0,
  );
  await page.reload();
  await switcher(page).waitFor();
  report(
    '3b the switch survives a reload',
    (await brandOf(page)) === target.name,
    await brandOf(page),
  );

  if (!countOnly) {
    const customer = await person(measured ? 'customer' : 'warm-customer');
    const theirs = await brand('theirs', customer.id);
    const link = `/auth/impersonate?token_hash=${await oneTimeToken(customer.email)}`;
    const staff = await browser.newContext({ baseURL: origin, locale: 'en-US', viewport: DESKTOP });
    const desk = await staff.newPage();
    desk.setDefaultTimeout(patience);
    const open = await costOf(async () => {
      await desk.goto(link);
      await switcher(desk).waitFor();
    });
    const marker = (await staff.cookies()).find((c) => c.name === 'is_impersonating');
    report(
      '4 an impersonation link opens the customer, marked, on the first page',
      new URL(desk.url()).pathname === '/dashboard' &&
        (await brandOf(desk)) === theirs.name &&
        marker?.value === customer.id &&
        marker.httpOnly === true &&
        (await desk.getByText(customer.email).count()) > 0,
      open.summary,
    );
    await staff.close();
    const later = await browser.newContext({ baseURL: origin, locale: 'en-US', viewport: DESKTOP });
    const again = await later.newPage();
    await again.goto(link);
    report(
      '4b the link opens nothing the second time',
      again.url() === `${origin}/login?error=link_used`,
      new URL(again.url()).pathname + new URL(again.url()).search,
    );
    await later.close();

    const invited = await person(measured ? 'invited' : 'warm-invited');
    const { error } = await service
      .schema('brand_profiles')
      .from('invites')
      .insert({
        brand_profile_id: first.id,
        email: invited.email,
        role: 'operator',
        token_hash: randomUUID(),
        created_by: owner.id,
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
      });
    if (error) throw new Error(`invite: ${error.message}`);
    const guest = await browser.newContext({ baseURL: origin, locale: 'en-US', viewport: DESKTOP });
    const door = await guest.newPage();
    door.setDefaultTimeout(patience);
    await door.goto('/login?redirectTo=/onboarding');
    await door.locator('input[type=email]').waitFor();
    await door.getByLabel('Email address').fill(invited.email);
    await door.getByRole('button', { name: /password/i }).first().click().catch(() => {});
    await door.locator('input[type=password]').fill(password);
    await door.keyboard.press('Enter');
    const ask = door.getByRole('heading', { name: /Confirm your email to join/ });
    await ask.waitFor();
    report('5 a password account with a waiting invite is asked for its mailbox', true, await ask.innerText());
    const confirm = `/auth/confirm?token_hash=${await oneTimeToken(invited.email)}&type=email&redirect_to=${encodeURIComponent(`${origin}/auth/callback?next=${PAGE}`)}`;
    await door.goto(confirm);
    await switcher(door).waitFor();
    report(
      '5b the mailed link joins the brand and opens it',
      (await brandOf(door)) === first.name,
      await brandOf(door),
    );
    await guest.close();
  }

  await page.goto(PAGE);
  await switcher(page).waitFor();
  await context.clearCookies({ name: 'is_impersonating' });
  await page.goto('/dashboard');
  await context.clearCookies();
  await page.goto('/library?view=review');
  report(
    '6 a signed-out visitor is sent to sign in and keeps the address',
    page.url().includes('/login') && decodeURIComponent(page.url()).includes('/library?view=review'),
    new URL(page.url()).pathname + decodeURIComponent(new URL(page.url()).search),
  );
  await context.close();
}

async function cleanup(): Promise<void> {
  const db = service.schema('brand_profiles');
  // Members first: a trigger refuses to drop a membership whose brand is already gone.
  const members = await db.from('permissions').delete().in('brand_profile_id', brandIds);
  const brands = await db.from('brand_profiles').delete().in('id', brandIds);
  const errors = [members.error, brands.error];
  for (const id of userIds) errors.push((await service.auth.admin.deleteUser(id)).error);
  const failed = errors.flatMap((error) => (error ? [error.message] : []));
  check(
    'Z the bench removed what it made',
    failed.length === 0,
    failed.join('; ') || `${brandIds.length} brands, ${userIds.length} accounts`,
  );
}

const browser = await chromium.launch(installedChromeLaunch());
try {
  const deadline = Date.now() + 180_000;
  while (!(await fetch(`${origin}/login`).catch(() => null))?.ok) {
    if (Date.now() > deadline) throw new Error('the app did not start');
    await Bun.sleep(1_000);
  }
  // The first pass compiles every route it touches; only the second is counted.
  await run(browser, false);
  await run(browser, true);
} catch (error) {
  check('the bench ran to the end', false, error instanceof Error ? error.message : String(error));
  console.error(appLog.join('').slice(-3000));
} finally {
  await browser.close();
  if (app.pid) process.kill(-app.pid, 'SIGTERM');
  await proxy.stop(true);
  await backend.stop(true);
  await cleanup();
}
recorder.print();
process.exit(recorder.failed() ? 1 : 0);
