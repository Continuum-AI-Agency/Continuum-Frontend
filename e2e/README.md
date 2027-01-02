# Continuum Frontend — Playwright E2E

End-to-end tests for the Next.js app, driven by Playwright against a real browser
(Chromium). Auth is exercised through real Supabase GoTrue sessions minted with
the service-role admin API.

## Bundle first-load benchmark

With local Supabase running, hydrated, and `.env.local` configured, run from the Frontend:

```bash
NEXT_DIST_DIR=.next/bundle-optimized bun run build
NEXT_DIST_DIR=.next/bundle-optimized bun run bundle:e2e:bench
NEXT_DIST_DIR=.next/bundle-optimized bun run bundle:check --json
```

The bench starts a production Next server on `3125` and its own real local Backend on
`4425`, signs in as the local fixture owner, and cold-loads Login, Organic, Settings,
Library, Scale, and AI Studio. Local API requests are forwarded to the owned Backend;
responses are not mocked. The fixture owner's render queue must have no ready jobs.
Do not run concurrently with another bench that enqueues work for that owner.
The local snapshot must include the tracked `client_render_jobs_target_client` and
`library_template_sources` migrations. This run applied those existing migrations
locally; it did not reset fixtures or change the hosted database.

Each test attaches `cold-load.json` with actual JavaScript transfer sizes and separately
identified navigation-prefetch requests. Organic also asserts that all six executor
exports are absent from downloaded chunks before a job starts, and the palette is
absent before Cmd+K. It exercises focus, abbreviated search, Escape, reopening, and
navigation to Library. The export lookup fails if an expected export disappears, so
a bundler-format change cannot silently turn the absence checks into false positives.
As a negative control, the unchanged baseline fails because it downloads the palette
before opening it; the optimized build passes all seven checks.

The build budget measures the initial route chunk graph; browser measurements can also
include components loaded after hydration, such as Canvas, and navigation prefetches.
Gzip figures from `bundle:check` use Node's compressor consistently in local and CI runs.
For module attribution, add `--experimental-analyze` to `next build`; analyzer chunk
names in Next 16.3 precede final hashing and are not browser request URLs.

The render execution check is separate and uses real local Library media, claim/lease,
worker encoding, upload, and a pinned completion receipt through the lazy registry:

```bash
# Monorepo root; owns and cleans its fixtures and provider-free Edge runtime.
bun run studio:video-editor-v2:render:e2e:bench
```

The bundle bench also runs that render through the actual dashboard provider: it holds
the fixture's signed-media request, navigates from Organic to Settings while the lease
is active, releases the request, and verifies completion and stored output bytes.
Paid Gemini analysis is disabled; the fixture has no Meta token and lacks poster-rendition
support. These limitations are reported explicitly, not counted as provider coverage.

Measured on identical local production builds, 2026-09-04 (uncompressed initial JS):

| Route | Before (KiB) | After (KiB) |
|---|---:|---:|
| Login | 1235.8 | 1235.8 |
| Organic | 4174.7 | 3779.4 |
| Settings | 5559.7 | 5249.9 |
| Library | 4119.0 | 3786.3 |
| Scale | 3576.4 | 3344.1 |
| AI Studio | 3679.4 | 3284.6 |

## Layout

```
e2e/
├── README.md            ← you are here
├── smoke.spec.ts        ← unauthenticated shell check (needs only a dev server)
├── chat-shell.spec.ts   ← chat shell bench (`bun run chat:e2e:bench`) — see below
└── support/
    ├── auth.ts          ← Supabase auth-mint → Playwright storageState helpers
    └── localBackend.ts  ← spawn a Fastify Backend on the LOCAL stack (see below)
```

- `playwright.config.ts` (project root) — `testDir: ./e2e`, single `chromium`
  project, `baseURL = PLAYWRIGHT_BASE_URL || http://localhost:3000`, and a
  `webServer` that runs `bun run dev` with `reuseExistingServer: true`.

## Run

```bash
cd Continuum-Frontend
bun run test:e2e                    # all specs
bun run test:e2e e2e/smoke.spec.ts  # one spec
```

`test:e2e` maps to `playwright test`. Playwright auto-starts the dev server via
`bun run dev` (reusing one already on :3000). To target a running deployment
instead, set `PLAYWRIGHT_BASE_URL` (the local dev server is then skipped if it is
already reachable).

## PREREQUISITES

1. **Chromium browser** — one-time download:
   ```bash
   cd Continuum-Frontend
   bunx playwright install chromium
   ```
   If your environment blocks the download, install it on a machine with network
   access; the binary is cached under `~/Library/Caches/ms-playwright` (macOS).

2. **A dev server** — auto-started by the config (`bun run dev`), or already
   running on :3000, or a remote target via `PLAYWRIGHT_BASE_URL`. The dev server
   loads `Continuum-Frontend/.env`, which must contain `NEXT_PUBLIC_SUPABASE_URL`
   and a publishable/anon key or Next boot fails.

3. **Supabase auth-mint env — required ONLY for specs that authenticate**
   (`support/auth.ts`; `smoke.spec.ts` does NOT need these):
   - `SUPABASE_SERVICE_ROLE_KEY` — service-role key (server-only secret; never
     commit). Used to create ephemeral users and mint sessions.
   - `NEXT_PUBLIC_SUPABASE_URL` — the project URL.
   - A publishable/anon key: `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY` or
     `NEXT_PUBLIC_SUPABASE_ANON_KEY` (used by the anon `verifyOtp` call).

   Provide these in the shell that runs `bun run test:e2e`, or in
   `Continuum-Frontend/.env` (the dev server reads it; export them for the
   Playwright process too if you run specs against a remote target).

4. **Live-account env — required ONLY for benches that sign in as a real member
   and open real brands.** This repo is public, so the account and brands are
   configuration, never source. Without these the benches fall back to neutral
   placeholders (`owner@example.test`, `00000000-0000-4000-8000-0000000c1eNN`)
   that match nothing:
   - `E2E_LIVE_OWNER_EMAIL` — the bench member who signs in.
   - `E2E_LIVE_BRAND_A`, `E2E_LIVE_BRAND_A_AGENCY` — the paid brand with the
     sign-ups dashboard, and the agency brand that reads the same dataset.
   - `E2E_LIVE_BRAND_B`, `E2E_LIVE_BRAND_B_ALT`, `E2E_LIVE_BRAND_B_CENTER` — the
     agency's own brands (Meta and Google).
   - `E2E_LIVE_BRAND_C`, `E2E_LIVE_BRAND_D`, `E2E_LIVE_BRAND_E` — the
     recommend-mode client, the Google-only client and the Forge sheet client.
   - `E2E_LIVE_BRAND_F` — the live organic brand (posts, drafts, library);
     `E2E_LIVE_BRAND_G` — the brand whose only assignment is a Google Ads manager.
   - `E2E_LIVE_BRAND_A_MEMBER_EMAIL` — the second member of brand A that
     `beta-review-fixes.bench.spec.ts` reads (never moves).
   - `E2E_LIVE_SCAFFOLD_LABEL`, `E2E_LIVE_SCAFFOLD_SEARCH` — the text the canvas
     scaffold picker shows for brand A's scaffold, and what the canvas bench types
     to find it.
   - `E2E_LIVE_META_ACCOUNT_A`, `E2E_LIVE_META_ACCOUNT_A_ALT`, `E2E_LIVE_META_ACCOUNT_CBO`
     — Meta ad account ids, digits only (the specs add `act_` where they need it).
   - `E2E_LIVE_GOOGLE_ACCOUNT_A` … `E2E_LIVE_GOOGLE_ACCOUNT_D` — Google Ads customer
     ids, digits only, in the order `optimizer-reading.bench.ts` reads them.
   - `FORGE_EDITOR_ASSET_TITLE` — the `ilike` pattern `forge-template-editor.bench.ts`
     uses to find its source asset when `FORGE_EDITOR_ASSET_ID` is not set.
   - The Forge odds-sheet benches read `FORGE_ODDS_SHEET_*` (including
     `FORGE_ODDS_SHEET_CARD_B_TEMPLATE`, the Card B template title) and
     `ODDS_SHEET_TEXT_LIMIT_*` (formerly named after the client).
   - The client-module benches read `CLIENT_CRM_BENCH_HOST` / `CLIENT_CRM_BENCH_BRANDS`, and
     the brand variable they share with the Backend's `optimizer:e2e:bench`, whose name is
     `CLIENT_CRM_LEDGER_BRAND_ENV` in `src/lib/api/clientCrm.contracts.ts` until the module is
     renamed with the Backend. Their defaults come from `@continuum/contracts`.

   The values live with the team's bench secrets, not here. Specs that assert copy
   or campaign names from a specific client were neutralized too; point them at
   an approved test brand before trusting a live run.

## The local-stack lane (`support/localBackend.ts`)

A spec that renders brand data drives **three** processes: the browser, the Next app,
and the Fastify Backend. All three must agree on ONE Supabase project or the bench
proves nothing — and three separate things used to stop that happening. Every one of
them failed silently, which is why the lane read as "the app is broken" rather than
"the harness is misconfigured":

1. **`bun run dev:be` resolves to PRODUCTION Supabase.** Point the app at the local
   stack and the Backend at prod and the fixture brand exists on only one side: every
   read comes back empty and the planner renders an empty grid with no error anywhere.
   `--supabase=local` is the only correct target, so a local-stack bench spawns its
   own Backend with `startLocalBackend()` and never reuses :4000.
2. **CORS.** `Continuum-Backend/App/cors.ts` allowlists `localhost:3000/3001/3002/3110/5173/8080`
   and **no `127.0.0.1` origin at all**. A bench serving the app on its own port has
   every browser-side Backend call blocked, and a blocked preflight looks exactly like
   "no data". `startLocalBackend` passes the bench's own origin as `ALLOWED_ORIGINS`.
3. **A foreign dev server on the bench's port.** `playwright.config.ts` sets
   `reuseExistingServer: true`, so if anything already listens on `PORT` Playwright
   adopts it — including a dev server pointed at PRODUCTION Supabase, which rejects the
   locally-minted session and bounces every spec to `/login?redirectTo=…`. Give each
   bench a port nobody else uses (3109, 3111, …), and check `lsof -nP -iTCP:<port>`
   before believing an auth failure.
4. **Ad-hoc `NEXT_DIST_DIR`s that git does not ignore.** Tailwind v4 auto source
   detection scans anything not gitignored, and a Turbopack `.sst` cache is binary — it
   yields garbage class candidates (`var(--app-$\x00-h)`) that fail CSS parsing and
   **500 every route in the app**. `.gitignore` covers `/.next-*/`; keep any new dist
   dir under that prefix.

So a local-stack bench script sets its own ports and dist dir, and the spec owns the
Backend:

```jsonc
"planner:status:e2e:bench": "set -a; . ./.env.local; set +a; \
  PLANNER_STATUS_BENCH_BACKEND_PORT=4409 NEXT_PUBLIC_API_URL=http://127.0.0.1:4409 \
  API_URL=http://127.0.0.1:4409 PORT=3109 PLAYWRIGHT_BASE_URL=http://127.0.0.1:3109 \
  NEXT_DIST_DIR=.next/planner-status-e2e NEXT_TSCONFIG_PATH=tsconfig.e2e.json \
  playwright test e2e/organic-planner-status.spec.ts --workers=1"
```

```ts
let backend: LocalBackend | null = null;
test.beforeAll(async () => {
  backend = await startLocalBackend({ port: 4409, browserOrigin: 'http://127.0.0.1:3109' });
});
test.afterAll(async () => { await backend?.stop(); });
```

Set **both** `API_URL` and `NEXT_PUBLIC_API_URL`: `API_URL` wins server-side.

Prerequisites are then just the stack:

```bash
bun run supabase:start && bun run supabase:hydrate && bun run supabase:env:local
```

`supabase:hydrate` seeds `supabase/baseline/fixtures.sql`, which carries everything
`/organic` needs to MOUNT — including a completed `brand_trends.generations` row.
Without it the trends read returns `generation_id: null`, the insights mapper throws,
and the planner shows its error boundary instead of the workspace tabs, so every
organic spec times out waiting for a tab that never appears.

**Day-of-week fragility.** Anchor seeded rows to the week the planner will OPEN on
(`startOfWeek(new Date())` from `primitives/calendar-utils`), never to `today + N`.
`today + N` spans two weeks late in the week and the grid legitimately shows fewer
cards than the spec expects.

**Machine load.** The local GoTrue shares a machine with Turbopack; a cold compile can
starve its dial to Postgres, and the SDK surfaces that as a 5xx with an EMPTY message.
`support/auth.ts` retries those transient classes; a 4xx still fails on the first try.

## Auth helpers (`support/auth.ts`)

The app stores its Supabase session in **cookies** (not localStorage) via
`@supabase/ssr`, under the cookie name `sb-auth` (chunked as `sb-auth`,
`sb-auth.0`, … when large). The helpers mint a real GoTrue session and return a
Playwright `storageState` whose cookies are encoded by `@supabase/ssr` itself, so
the running app — browser client, middleware, and RSC server client — all
recognize the session.

- `mintSession({ isAdmin })` — creates an **ephemeral** confirmed user on the
  `@continuum-e2e.test` domain, stamps `app_metadata.is_admin = isAdmin`, and
  returns its `storageState`. Use for admin-gate specs (admin vs non-admin) and
  no-brand onboarding-redirect specs. (Ephemeral users persist in the target
  project's auth table; clean them up out-of-band if needed.)
- `ownerSessionForPizzaTest()` — mints a session for the seeded Pizza Test brand
  owner (`duanecscott@gmail.com`) for brand-scoped flows. **That user must
  already exist** in the target Supabase project; it is not auto-created.
- `mintSessionForEmail(email)` — lower-level helper behind both of the above.

Usage in a spec:

```ts
import { test } from "@playwright/test";
import { mintSession } from "./support/auth";

test("admin sees the admin console", async ({ browser }) => {
  const storageState = await mintSession({ isAdmin: true });
  const context = await browser.newContext({ storageState });
  const page = await context.newPage();
  await page.goto("/admin");
  // ...assertions
  await context.close();
});
```

Or hoist it for a whole file / project via a fixture or `test.use({ storageState })`.

## Notes

- `smoke.spec.ts` is the baseline; later lanes add `admin-gate.spec.ts` and
  `onboarding.spec.ts` on this same harness and helpers.
- Never print raw tokens or the service-role key in test output.

## Admin search bench

`bun run admin:search:e2e:bench` drives the real `/admin` RSC search path while
delaying one real response to reproduce the stale-snapshot race. Set
`E2E_ADMIN_STORAGE_STATE_PATH` to a pre-approved, short-lived admin Playwright
storage-state file for the local Frontend origin. The bench intentionally does
not create users or mint sessions with service-role credentials.

## Chat shell bench (`chat:e2e:bench`)

End-to-end bench for the Organic agent chat shell: history paging, the checkpoint minimap, Marker
milestones, and composer attachments. It seeds real rows into the local Postgres, reads them back
through the real Backend, renders them in the real Frontend, and uploads a real image to real
Supabase Storage — nothing is mocked. It purges its own rows before and after each run.

```bash
bun run supabase:start && bun run supabase:hydrate && bun run supabase:env:local
bun run dev:be                       # Backend on :4000 — the panel reads history from it

# Run against a PRODUCTION build, not `next dev`: the agent panel is a next/dynamic chunk and
# dev-mode on-demand compilation leaves it unmounted for the life of the test.
cd Continuum-Frontend
set -a; . ./.env.local; set +a          # so the bundle points at LOCAL Supabase, not prod
bun run build && bun run start          # serves :3000, which Playwright reuses
bun run chat:e2e:bench
```

**Un-exercised hop:** the bench does not run a live agent turn. It asserts the composer sends a
populated `images` array carrying a signed URL that actually resolves (200 + image bytes) — the link
that was broken. The model-side consumption of that image is covered by the Backend unit test
`App/organic/agent/__tests__/composerImages.spec.ts`.

## Library uploads

Three checks, for a change to how files reach Storage (`src/lib/library/*Upload*`, `useMediaUpload`,
`UploadStrip`) or a new storage-api version on the hosted project:

```bash
# Before: the upload unit tests are a step of `bun run build`, so Vercel refuses a build that breaks them.
# At: the real queue and strip in Chrome, a real storage server and Postgres, on Cloud Build (about 6 minutes).
bash e2e/library-upload/run.sh [commit] [part of a test's name]
# After: reads the live site and storage's answers; signs in as nobody and uploads nothing.
bun e2e/library-upload/live.ts [url]
```

The run compares the stored bytes with the chosen file every time, through pauses, reloads, a lost
connection, dropped pieces, a refused or unreachable parallel endpoint, an expired upload, someone
outside the brand, and a 5 GB file. The app falls back to one piece at a time without saying so, so the
run also counts pieces: an upload that merely arrives is not enough.

Stood in for, and so not covered: sign-in, the `library-upload` edge function, the hosted gateway (its
CORS answers are what `live.ts` reads), previews, and the rest of the Library page.
