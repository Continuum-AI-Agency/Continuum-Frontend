// VENDORED from the monorepo root `test/setup-bun-test.ts`. Do not edit here.
//
// Why a copy and not `../test/setup-bun-test.ts`: Vercel clones Continuum-Frontend
// STANDALONE, so there is no monorepo root above it and that path does not resolve.
// Bun treats a missing preload as a hard error, so the whole suite died before a
// single test ran — `error: preload not found "../test/setup-bun-test.ts"`. Two
// separate cloud sessions independently hit this and had to stub the file by hand
// to get any test to run at all.
//
// Keep in sync with root `test/setup-bun-test.ts`; the root file is the source.

// Preloaded by every bunfig.toml in the monorepo. Bun 1.5 implements the Vitest surface
// natively (vi.hoisted, importOriginal, the async fake timers, stubEnv/stubGlobal), so this
// file no longer patches `vi`: it only keeps unit tests away from shared infrastructure.

// ---------------------------------------------------------------------------
// Hermetic unit tests
// ---------------------------------------------------------------------------
//
// A unit test that can reach shared infrastructure is not a unit test. These
// caches are read-through: with credentials present the code answers from Redis
// and never reaches the spec's mocked Supabase, so specs pass or fail depending
// on what some other process left in a production cache. It cuts both ways —
// tests that assert an error path go red because a cached value short-circuits
// it, and tests with incomplete Supabase fakes go GREEN because the cache hides
// the query they never stubbed.
//
// Benches and smoke scripts run outside this preload and are unaffected. A spec
// that genuinely needs a live cache opts in with ALLOW_TEST_NETWORK_CACHE=1.
const SHARED_INFRA_ENV = [
  'APP_CACHE_REDIS_URL',
  'APP_CACHE_REDIS_TOKEN',
  'APP_CACHE_REDIS_TCP_URL',
  'CHAT_CACHE_REDIS_URL',
  // Jaina's cross-run tool cache (core/upstashRedis.ts). A spec that drove the real
  // get_key_metrics body from Continuum-Backend/ (where bun auto-loads .env) wrote its
  // stub row into the shared cache on its first run and read it back on every later one,
  // so the mocked SDK client was never called again — green from the root, red from
  // the Backend directory, for a product that had not changed.
  'JAINA_REDIS_REST_URL',
  'JAINA_REDIS_REST_TOKEN',
  'MCP_REDIS_URL',
  'MCP_REDIS_TOKEN',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'REDIS_URL',
];

if (process.env.ALLOW_TEST_NETWORK_CACHE !== '1') {
  for (const key of SHARED_INFRA_ENV) delete process.env[key];
}

// ---------------------------------------------------------------------------
// Why there is no in-process fake-timer watchdog here
// ---------------------------------------------------------------------------
//
// vi.useFakeTimers() freezes EVERY in-process clock: the global setTimeout, the
// one re-exported by node:timers, Bun.sleep — and the one bun's own per-test
// `--timeout` watchdog runs on. All were measured; none survive. So a test that
// wedges while the clock is frozen cannot be preempted from inside the process,
// and `--timeout` is powerless against it.
//
// (Known wedge: `expect(promise).rejects.*` armed while fake timers are active.
// bun settles that matcher on a real timer, so it never resolves. Capture the
// rejection before advancing instead:
//     const settled = promise.catch((e) => e);
//     vi.advanceTimersByTime(ms);
//     expect(await settled).toBeInstanceOf(TimeoutError);
// A meta-spec guards against reintroducing the pattern.)
//
// The watchdog therefore lives OUTSIDE the process: scripts/test-isolated.mjs
// (`bun run test:mcp`) runs one bun process per spec file and SIGKILLs a hung one,
// reporting it as TIMEOUT. That is the only layer whose clock a spec cannot freeze.
