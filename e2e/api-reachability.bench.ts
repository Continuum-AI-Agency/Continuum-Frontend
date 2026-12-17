/**
 * api-reachability bench: when this browser cannot reach the Backend, the app shell says so,
 * once, and the team hears about it, once; when one endpoint merely fails on its own, it says
 * nothing.
 *
 * The incident: a customer's browser was blocked at the edge in front of api.trycontinuum.ai and
 * saw an empty Planner and a "no accounts" composer with no hint why. This drives the real chain
 * in one process, every hop local:
 *
 *   request() (src/lib/api/http.ts) → reportApiReach → the reachability store → the mounted
 *   ApiReachabilityNotice → the beacon's fetch → the beacon route handler → the server log
 *
 * with only `fetch` standing in for the network: Backend URLs answer what each step needs (an
 * HTML 403 block page, a 500, a business 429, a rejection, a hang past the timeout), and the
 * beacon's same-origin POST is captured and handed to the real route handler as a Request
 * carrying the browser's cookie and token. Timing rules (grace, persistence, relapse, the beacon
 * budget) run on a fake clock so they are exact, not slept.
 *
 * What it proves:
 *   1. WIRING        — the page singleton the shell mounts is fed by request().
 *   2. CLASSIFICATION — edge blocks open at once; a network failure or timeout opens only if no
 *      response at all follows within the grace window (a 404 cancels it); a caller's own abort
 *      is not reported; one endpoint's 500 or business 429 never opens; persistent 5xx across
 *      paths opens as "trouble".
 *   3. REQUEST() UNCHANGED — the same values resolve and the same errors throw.
 *   4. NOTICE — en/es/pt-BR copy per kind (network advice only when the host is out of reach),
 *      clears on success, does not flap while one endpoint keeps failing between successes, and a
 *      dismissal holds through the flaps of its episode.
 *   5. BEACON — one same-origin POST per episode; a relapse is not resent; an episode the
 *      one-a-minute limit held back is sent once the minute passes if still open; body is
 *      {path, status, kind} only.
 *   6. ROUTE — logs path, status, kind, user and brand; refuses the same user inside a minute
 *      without paying the brand read; no token or cookie reaches the log.
 *   7. IMPERSONATION — the notice renders only with the marker cookie the link's landing writes,
 *      and not for a marker naming a different user.
 *
 * NOT exercised, stated rather than implied: the route's identity hops (Supabase getClaims and
 * resolve_active_brand_for_session in route.ts) are fixed stand-ins, because they need a Next.js
 * request scope; PostHog capture is not sent. Rendering is happy-dom, not a browser.
 *
 * Run with: bun run api:reachability:fe:bench
 */
import { Window } from 'happy-dom';

// happy-dom must be the global DOM BEFORE React, testing-library and the reachability store load
// (the store subscribes to request() only in a browser), so every app import below is dynamic.
const win = new Window({ url: 'http://localhost:3000', width: 1024, height: 768 });
const g = globalThis as Record<string, unknown>;
g['window'] = win;
g['document'] = win.document;
g['navigator'] = win.navigator;
for (const key of [
  'Element',
  'HTMLElement',
  'HTMLButtonElement',
  'SVGElement',
  'DocumentFragment',
  'Node',
  'NodeFilter',
  'Event',
  'MouseEvent',
  'getComputedStyle',
] as const) {
  g[key] = (win as unknown as Record<string, unknown>)[key];
}
g['IS_REACT_ACT_ENVIRONMENT'] = true;

const { createBenchRecorder } = await import('./support/benchRecorder');
const { createElement } = await import('react');
const { act, cleanup, fireEvent, render } = await import('@testing-library/react');
const { createTranslator } = await import('next-intl');
const { request } = await import('../src/lib/api/http');
const { ApiError, isFetchFailure } = await import('../src/lib/api/errors');
const { RequestTimeoutError } = await import('../src/lib/api/timeout');
const { onApiReach } = await import('../src/lib/api/reachability');
const {
  apiReachability,
  createApiReachabilityStore,
  NETWORK_FAILURE_GRACE_MS,
  RELAPSE_WINDOW_MS,
  RELAPSED_CLEAR_QUIET_MS,
} = await import('../src/lib/api/reachability/store');
const { createFakeClock } = await import('../src/lib/api/reachability/fakeClock');
const { API_REACH_BEACON_PATH, API_REACH_BEACON_MIN_INTERVAL_MS, createApiReachBeacon } =
  await import('../src/lib/api/reachability/beacon');
const { ApiReachabilityNotice } = await import(
  '../src/components/app-notices/ApiReachabilityNotice'
);
const { ImpersonationNotice } = await import('../src/components/app-notices/ImpersonationNotice');
const { IMPERSONATION_COOKIE, markImpersonatedSession } = await import(
  '../src/lib/auth/impersonation'
);
const { createApiReachabilityBeaconHandler, createFailureRecorder, createPerUserRateLimiter } =
  await import('../src/app/api/telemetry/api-reachability/handler');
const { createLog } = await import('../src/lib/observability/logger');

const recorder = createBenchRecorder('api:reachability:fe:bench', [
  'In-process: happy-dom + the real request(), store, notice, beacon and route handler; fetch is the only network stand-in; timing rules on a fake clock.',
  'Not exercised: the route identity hops (Supabase getClaims + resolve_active_brand_for_session) are fixed stand-ins; PostHog capture is not sent.',
]);

const TOKEN = 'eyJhbGciOiJFUzI1NiJ9.bench-access-token.signature';
const COOKIE = `sb-bench-auth-token=${TOKEN}`;
const LOCALES = ['en', 'es', 'pt-BR'] as const;
const CUSTOMER_ID = '11111111-2222-4333-8444-555555555555';
const ADMIN_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

function check(step: string, ok: boolean, detail?: string): void {
  recorder.record(step, ok ? 'PASS' : 'FAIL', detail);
  console.log(`${ok ? '✓' : '✗'} ${step}${detail ? ` — ${detail}` : ''}`);
}

async function readCommon(locale: string): Promise<Record<string, string>> {
  return (await import(`../messages/common/${locale}.json`)).default as Record<string, string>;
}

// ── The network ─────────────────────────────────────────────────────────────────────────────
type BackendAnswer = (init: RequestInit) => Response | Promise<Response>;
let backend: BackendAnswer = () => Response.json({ ok: true });
const beacons: Array<{ url: string; init: RequestInit }> = [];
const backendHeaders: Array<Record<string, string>> = [];

g['fetch'] = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
  const url = String(input);
  if (url.endsWith(API_REACH_BEACON_PATH)) {
    beacons.push({ url, init });
    return new Response(null, { status: 202 });
  }
  backendHeaders.push({ ...(init.headers as Record<string, string>) });
  return backend(init);
}) as typeof fetch;

const html = (status: number) =>
  new Response('<html><body>Sorry, you have been blocked</body></html>', {
    status,
    headers: { 'content-type': 'text/html; charset=UTF-8' },
  });
const json = (status: number, body: unknown = { error: 'x' }) => Response.json(body, { status });
/** Never answers; rejects only when its signal aborts (the timeout or the caller). */
const hang: BackendAnswer = (init) =>
  new Promise<Response>((_, reject) => {
    const abort = () => reject(init.signal?.reason ?? new DOMException('aborted', 'AbortError'));
    // Like the platform fetch: a signal already aborted rejects at once.
    if (init.signal?.aborted) abort();
    else init.signal?.addEventListener('abort', abort);
  });

const quiet = { log: console.log };
console.log = (...args: unknown[]) => {
  if (typeof args[0] === 'string' && args[0].startsWith('[http]')) return;
  quiet.log(...args);
};

async function call(
  path: string,
  answer: BackendAnswer,
  extra: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<unknown> {
  backend = answer;
  return request({ path, headers: { Authorization: `Bearer ${TOKEN}` }, ...extra }).catch(
    (error: unknown) => error,
  );
}
const ok = () => json(200, { ok: true });
const flush = () => new Promise((resolve) => setTimeout(resolve, 10));

/** A fresh store on a fake clock, fed by every request() exactly as the page singleton is. */
function wiredStore() {
  const clock = createFakeClock(1_000_000);
  const store = createApiReachabilityStore(clock);
  const off = onApiReach((report) => store.report(report));
  return { clock, store, off };
}

// ── 1. The singleton the shell mounts is fed by request() ─────────────────────────────────────
{
  const thrown = await call('/api/organic/calendar/drafts?brandId=bench', () => html(403));
  const opened = apiReachability.current();
  await call('/api/brands', ok);
  check(
    'wiring: request() feeds the page singleton (an edge block opens it, a 200 closes it)',
    opened?.kind === 'edge_block' &&
      opened.path === '/api/organic/calendar/drafts' &&
      apiReachability.current() === null &&
      thrown instanceof ApiError,
    `opened=${opened?.kind ?? 'none'}`,
  );
}

// ── 2 + 3. Classification through the real request(), and request() unchanged ───────────────
{
  const rows: Array<[string, BackendAnswer, string | null, number]> = [
    ['HTML 403 block page → edge_block', () => html(403), 'edge_block', 403],
    ['HTML 503 → edge_block', () => html(503), 'edge_block', 503],
    ['JSON 403 (the Backend refusing) → no episode', () => json(403), null, 403],
    ['401 → no episode', () => json(401), null, 401],
    ['404 → no episode', () => json(404), null, 404],
  ];
  for (const [name, answer, kind, status] of rows) {
    const fresh = wiredStore();
    const thrown = await call('/api/organic/calendar/drafts?brandId=bench', answer);
    const episode = fresh.store.current();
    fresh.off();
    check(
      `classify: ${name}`,
      (episode?.kind ?? null) === kind && thrown instanceof ApiError && thrown.status === status,
      `episode=${episode?.kind ?? 'none'}, threw ApiError ${thrown instanceof ApiError ? thrown.status : '?'}`,
    );
  }
}

{
  const { clock, store, off } = wiredStore();
  for (let i = 0; i < 6; i++) {
    await call('/api/news-renders', () => json(500));
    await call('/api/news-renders', () => json(429, { error: 'busy' }));
    clock.advance(1_000);
  }
  const singleEndpoint = store.current();
  await call('/api/brands', ok);
  for (let i = 0; i < 6; i++) {
    await call('/api/render-jobs', () => json(429, { error: 'at capacity' }));
  }
  const singleBusy = store.current();
  await call('/api/brands', ok);
  for (let i = 0; i < 4; i++) {
    await call('/api/a', () => json(500));
    await call('/api/b', () => json(502));
    await call('/api/brands', ok);
  }
  const interleaved = store.current();
  check(
    'classify: one endpoint’s 500s and business 429s, or failures with successes between, never open',
    singleEndpoint === null && singleBusy === null && interleaved === null,
    `single=${singleEndpoint?.kind ?? 'none'}, busy=${singleBusy?.kind ?? 'none'}, interleaved=${interleaved?.kind ?? 'none'}`,
  );
  await call('/api/a', () => json(500));
  await call('/api/b', () => json(503));
  await call('/api/a', () => json(500));
  check(
    'classify: persistent 5xx across paths with no success → server_error',
    store.current()?.kind === 'server_error',
    `episode=${store.current()?.kind ?? 'none'}`,
  );
  off();
}

{
  const { clock, store, off } = wiredStore();
  const refused = new TypeError('Failed to fetch');
  const networkThrown = await call('/api/organic/calendar/drafts', () => Promise.reject(refused));
  const insideGrace = store.current();
  clock.advance(NETWORK_FAILURE_GRACE_MS);
  check(
    'classify: a fetch rejection → network, only after the grace window',
    insideGrace === null && store.current()?.kind === 'network',
    `inside grace=${insideGrace?.kind ?? 'none'}, after=${store.current()?.kind ?? 'none'}`,
  );
  check(
    'request(): a rejection still throws the same TypeError, marked as a fetch failure',
    networkThrown === refused && isFetchFailure(networkThrown),
  );
  off();
}

{
  const { clock, store, off } = wiredStore();
  await call('/api/organic/calendar/drafts', () =>
    Promise.reject(new TypeError('Failed to fetch')),
  );
  await call('/api/unknown', () => json(404));
  clock.advance(NETWORK_FAILURE_GRACE_MS * 2);
  check(
    'classify: a 404 inside the grace window cancels it (any answer proves the host)',
    store.current() === null,
  );
  off();
}

{
  const { clock, store, off } = wiredStore();
  const timedOut = await call('/api/organic/calendar/drafts', hang, { timeoutMs: 30 });
  clock.advance(NETWORK_FAILURE_GRACE_MS);
  check(
    'classify: a request past its timeout → timeout, after the grace window',
    store.current()?.kind === 'timeout' && timedOut instanceof RequestTimeoutError,
    `episode=${store.current()?.kind ?? 'none'}, threw ${timedOut instanceof Error ? timedOut.name : '?'}`,
  );
  off();
}

{
  const reports: string[] = [];
  const offSpy = onApiReach((report) => reports.push(report.outcome));
  const { clock, store, off } = wiredStore();
  const controller = new AbortController();
  const pending = call('/api/organic/calendar/drafts', hang, { signal: controller.signal });
  controller.abort();
  const aborted = await pending;
  clock.advance(NETWORK_FAILURE_GRACE_MS * 2);
  check(
    'classify: a request its caller aborted is not reported and opens nothing',
    reports.length === 0 && store.current() === null && aborted instanceof Error,
    `reports=${reports.length}`,
  );
  offSpy();
  off();
}

{
  const resolved = await call('/api/brands', () => json(200, { brands: [1, 2] }));
  check(
    'request(): a 200 still resolves its JSON',
    JSON.stringify(resolved) === JSON.stringify({ brands: [1, 2] }),
  );
  check(
    'request(): the Backend call still carries its Authorization header',
    backendHeaders.at(-1)?.Authorization === `Bearer ${TOKEN}`,
  );
}

// ── 4 + 5. The mounted notice and the beacon ─────────────────────────────────────────────────
document.cookie = COOKIE;

for (const locale of LOCALES) {
  const messages = await readCommon(locale);
  const copy = {
    unreachable: {
      title: messages.apiUnreachableTitle ?? '',
      body: messages.apiUnreachableBody ?? '',
    },
    trouble: { title: messages.apiTroubleTitle ?? '', body: messages.apiTroubleBody ?? '' },
    dismiss: messages.apiUnreachableDismiss ?? '',
  };
  const complete = [
    copy.unreachable.title,
    copy.unreachable.body,
    copy.trouble.title,
    copy.trouble.body,
    copy.dismiss,
  ].every(Boolean);
  const { store, off } = wiredStore();
  const beacon = { start: () => () => {} };
  const view = render(createElement(ApiReachabilityNotice, { copy, store, beacon }));
  await act(async () => {
    await call('/api/integrations?brandId=bench', () => html(403));
  });
  const blockedText = view.container.querySelector('[role="alert"]')?.textContent ?? '';
  await act(async () => {
    await call('/api/brands', ok);
  });
  const cleared = view.container.querySelector('[role="alert"]') === null;
  await act(async () => {
    await call('/api/a', () => json(500));
    await call('/api/b', () => json(503));
    await call('/api/a', () => json(500));
  });
  const troubleText = view.container.querySelector('[role="alert"]')?.textContent ?? '';
  check(
    `notice (${locale}): edge block reads as unreachable with network advice, clears on success`,
    complete &&
      blockedText.includes(copy.unreachable.title) &&
      blockedText.includes(copy.unreachable.body) &&
      cleared,
    copy.unreachable.title,
  );
  check(
    `notice (${locale}): persistent 5xx reads as trouble, without network advice`,
    troubleText.includes(copy.trouble.title) && !troubleText.includes(copy.unreachable.body),
    copy.trouble.title,
  );
  view.unmount();
  cleanup();
  off();
}

{
  // One endpoint keeps answering with the edge's block page while the rest succeed.
  const { clock, store, off } = wiredStore();
  const copy = {
    unreachable: { title: 'Unreachable', body: '' },
    trouble: { title: 'Trouble', body: '' },
    dismiss: 'Dismiss',
  };
  const view = render(
    createElement(ApiReachabilityNotice, { copy, store, beacon: { start: () => () => {} } }),
  );
  const visible = () => view.container.querySelector('[role="alert"]') !== null;
  await act(async () => {
    await call('/api/blocked-path', () => html(403));
    await call('/api/brands', ok);
    await call('/api/blocked-path', () => html(403));
  });
  const ids = new Set<number>();
  let hidSince = 0;
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await call('/api/brands', ok);
      clock.advance(RELAPSED_CLEAR_QUIET_MS / 3);
      await call('/api/blocked-path', () => html(403));
    });
    ids.add(store.current()?.id ?? -1);
    if (!visible()) hidSince++;
  }
  check(
    'notice: does not flap while one path keeps failing between successes (one episode, always shown)',
    ids.size === 1 && hidSince === 0,
    `episodes=${[...ids].join(',')}, hidden ${hidSince}/6`,
  );
  const button = view.container.querySelector('button[aria-label="Dismiss"]');
  if (button) fireEvent.click(button);
  let reappeared = 0;
  for (let i = 0; i < 4; i++) {
    await act(async () => {
      await call('/api/brands', ok);
      await call('/api/blocked-path', () => html(403));
    });
    if (visible()) reappeared++;
  }
  check(
    'notice: a dismissal holds through the flaps of its episode',
    Boolean(button) && reappeared === 0,
    `reappeared ${reappeared}/4`,
  );
  await act(async () => {
    await call('/api/brands', ok);
    clock.advance(RELAPSED_CLEAR_QUIET_MS);
  });
  check('notice: the flapping episode clears once successes go quiet', !visible());
  view.unmount();
  cleanup();
  off();
}

{
  // The beacon, through the real default send (global fetch) on the fake clock.
  beacons.length = 0;
  const relapse = wiredStore();
  const stopRelapse = createApiReachBeacon({ store: relapse.store, ...relapse.clock }).start();
  await call('/api/integrations?brandId=bench', () => html(403));
  await call('/api/integrations', () => html(403));
  await flush();
  const afterFirst = beacons.length;
  await call('/api/brands', ok);
  relapse.clock.advance(RELAPSE_WINDOW_MS / 2);
  await call('/api/integrations', () => html(403));
  relapse.clock.advance(API_REACH_BEACON_MIN_INTERVAL_MS * 2);
  await flush();
  const afterRelapse = beacons.length;
  stopRelapse();
  relapse.off();

  const held = wiredStore();
  const stopHeld = createApiReachBeacon({ store: held.store, ...held.clock }).start();
  await call('/api/planner', () => html(503));
  await call('/api/brands', ok);
  held.clock.advance(RELAPSE_WINDOW_MS + 1_000);
  await call('/api/planner', () => html(503));
  await flush();
  const secondEpisode = held.store.current()?.id;
  const whileHeld = beacons.length;
  held.clock.advance(API_REACH_BEACON_MIN_INTERVAL_MS);
  await flush();
  const afterInterval = beacons.length;
  stopHeld();
  held.off();
  check(
    'beacon: one per episode; a relapse of the same episode is not resent',
    afterFirst === 1 && afterRelapse === 1,
    `${afterFirst} then ${afterRelapse}`,
  );
  check(
    'beacon: a second episode inside the minute is held, then sent once the minute passes while still open',
    secondEpisode === 2 && whileHeld === 2 && afterInterval === 3,
    `first episode sent=${whileHeld - 1}, held=${whileHeld}, after interval=${afterInterval}`,
  );
  const [first, , second] = beacons;
  const firstHeaders = JSON.stringify(first?.init.headers ?? {});
  check(
    'beacon: same-origin POST to the telemetry route',
    first?.url === API_REACH_BEACON_PATH &&
      first.init.method === 'POST' &&
      first.init.credentials === 'same-origin',
    first?.url,
  );
  check(
    'beacon: body is exactly {path, status, kind}, query stripped',
    String(first?.init.body) ===
      JSON.stringify({ path: '/api/integrations', status: 403, kind: 'edge_block' }) &&
      String(second?.init.body) ===
        JSON.stringify({ path: '/api/planner', status: 503, kind: 'edge_block' }) &&
      beacons.length === 3,
    String(first?.init.body),
  );
  check(
    'beacon: no token or cookie in the payload or its headers',
    beacons.every(
      ({ init }) =>
        !`${String(init.body)}${JSON.stringify(init.headers)}`.includes(TOKEN) &&
        !/authorization|cookie/i.test(JSON.stringify(init.headers)),
    ),
    firstHeaders,
  );
}

// ── 6. The route handler, fed the beacon the browser actually sent ───────────────────────────
{
  const sentBody = String(beacons[0]?.init.body ?? '');
  const logged: string[] = [];
  const captureLog = createLog({
    sink: {
      debug: () => {},
      info: () => {},
      error: () => {},
      warn: (...args: unknown[]) => logged.push(JSON.stringify(args)),
    },
    scheduleFlush: () => {},
  });
  let clock = 1_000_000;
  let brandReads = 0;
  const POST = createApiReachabilityBeaconHandler({
    authenticate: async () => 'bench-user-id',
    resolveBrand: async () => {
      brandReads++;
      return 'bench-brand-id';
    },
    record: createFailureRecorder({ log: captureLog }),
    limiter: createPerUserRateLimiter({ now: () => clock }),
  });
  const asBrowserSent = () =>
    new Request(`http://localhost:3000${API_REACH_BEACON_PATH}`, {
      method: 'POST',
      // What a real browser adds on a same-origin POST with credentials: the session cookie. The
      // bearer header is added too, to prove the handler would not log it if a client sent one.
      headers: {
        'content-type': 'application/json',
        cookie: COOKIE,
        authorization: `Bearer ${TOKEN}`,
      },
      body: sentBody,
    });

  const first = await POST(asBrowserSent());
  const refusedStatuses: number[] = [];
  for (let i = 0; i < 5; i++) {
    clock += 10_000;
    refusedStatuses.push((await POST(asBrowserSent())).status);
  }
  clock += 10_000;
  const later = await POST(asBrowserSent());
  check(
    'route: accepts the beacon, refuses the same user inside a minute, accepts after it',
    first.status === 202 && refusedStatuses.every((s) => s === 429) && later.status === 202,
    `${first.status}, ${refusedStatuses.join('/')}, ${later.status}`,
  );
  check(
    'route: a refused beacon costs no brand read (limit before the RPC)',
    brandReads === 2,
    `${brandReads} brand reads for 7 posts`,
  );
  const line = logged[0] ?? '';
  check(
    'route: logs path, status, kind, user and brand',
    logged.length === 2 &&
      line.includes('"api_reach.path":"/api/integrations"') &&
      line.includes('"api_reach.status":403') &&
      line.includes('"api_reach.kind":"edge_block"') &&
      line.includes('"enduser.id":"bench-user-id"') &&
      line.includes('"brand.id":"bench-brand-id"'),
    line,
  );
  check(
    'route: no token or cookie reaches the log',
    logged.every((entry) => !entry.includes(TOKEN) && !entry.includes('sb-bench-auth-token')),
  );
  const unauth = await createApiReachabilityBeaconHandler({
    authenticate: async () => null,
    resolveBrand: async () => 'unused',
    record: createFailureRecorder({ log: captureLog }),
    limiter: createPerUserRateLimiter(),
  })(asBrowserSent());
  check('route: 401 without a session', unauth.status === 401 && logged.length === 2);
}

// ── 7. The impersonation notice ──────────────────────────────────────────────────────────────
{
  const landing = { cookie: '' };
  markImpersonatedSession(landing);
  const [markerName, markerValue] = (landing.cookie.split(';')[0] ?? '').split('=');
  const cookieStore = (entries: Record<string, string>) => ({
    get: (name: string) => (name in entries ? { value: entries[name] ?? '' } : undefined),
  });

  for (const locale of LOCALES) {
    const t = createTranslator({
      locale,
      messages: { common: await readCommon(locale) },
      namespace: 'common',
    });
    const copy = {
      withEmail: (email: string) => t('impersonationNotice', { email }),
      withoutEmail: t('impersonationNoticeNoEmail'),
    };
    const marked = render(
      createElement(ImpersonationNotice, {
        cookieStore: cookieStore({ [markerName ?? '']: markerValue ?? '' }),
        userId: CUSTOMER_ID,
        email: 'customer@example.com',
        copy,
      }),
    );
    const status = marked.container.querySelector('[role="status"]');
    check(
      `impersonation (${locale}): the landing's marker cookie shows a persistent notice naming the account`,
      markerName === IMPERSONATION_COOKIE &&
        Boolean(status?.textContent?.includes('customer@example.com')) &&
        marked.container.querySelector('button') === null,
      status?.textContent ?? 'none',
    );
    marked.unmount();
    cleanup();
  }

  const silent = (cookies: Record<string, string>, userId: string) => {
    const view = render(
      createElement(ImpersonationNotice, {
        cookieStore: cookieStore(cookies),
        userId,
        email: 'customer@example.com',
        copy: { withEmail: () => 'x', withoutEmail: 'x' },
      }),
    );
    const empty = view.container.innerHTML === '';
    view.unmount();
    cleanup();
    return empty;
  };
  check(
    'impersonation: no notice without the marker cookie',
    silent({ 'sb-bench-auth-token': TOKEN }, CUSTOMER_ID),
  );
  check(
    'impersonation: no notice when the marker names another user (an admin back on their own account)',
    silent({ [IMPERSONATION_COOKIE]: CUSTOMER_ID }, ADMIN_ID) &&
      !silent({ [IMPERSONATION_COOKIE]: CUSTOMER_ID }, CUSTOMER_ID),
  );
}

console.log = quiet.log;
recorder.print();
process.exit(recorder.failed() ? 1 : 0);
