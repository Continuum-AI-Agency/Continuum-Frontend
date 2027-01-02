import { combineChunks, createChunks, stringFromBase64URL, stringToBase64URL } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { managementSql } from './prodEnv';
import { leaseSession } from './sessionCache';

// Supabase auth-mint helper for Playwright E2E.
//
// The Continuum app persists its Supabase session in COOKIES (not localStorage)
// via @supabase/ssr. `createBrowserClient` is configured with
// `cookieOptions.name = "sb-auth"` (see src/lib/supabase/{client,cookies}.ts),
// so the session is written under the cookie `sb-auth` as
// `base64-<base64url(JSON.stringify(session))>`, chunked at 3180 chars into
// `sb-auth`, `sb-auth.0`, `sb-auth.1`, ... when large.
//
// To produce a storageState the running app actually recognizes we let the two
// libraries that own the format do the work: @supabase/auth-js serializes the
// real GoTrue session, and @supabase/ssr encodes + chunks it exactly as the
// browser client would. We never hand-roll the JWT, the session shape, or the
// base64 chunking.
//
// Mint recipe (per repo memory "local-e2e-auth-token-minting"): service-role
// admin API -> generateLink({ type: "magiclink" }) -> anon verifyOtp({
// token_hash }). The issued JWT carries the user's `app_metadata`, so
// `mintSession({ isAdmin: true })` yields a session whose claims include
// `app_metadata.is_admin`, which is what the /admin route gate reads.

const SUPABASE_AUTH_COOKIE_NAME = 'sb-auth';
const COOKIE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60; // matches @supabase/ssr DEFAULT_COOKIE_OPTIONS
const PIZZA_TEST_OWNER_EMAIL = 'duanecscott@gmail.com';

type SameSite = 'Strict' | 'Lax' | 'None';

interface StorageStateCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: SameSite;
}

export interface PlaywrightStorageState {
  cookies: StorageStateCookie[];
  origins: { origin: string; localStorage: { name: string; value: string }[] }[];
}

export interface MintSessionOptions {
  isAdmin: boolean;
}

class MemorySessionStorage {
  private readonly store = new Map<string, string>();

  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  read(key: string): string | null {
    return this.store.get(key) ?? null;
  }
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `[e2e/auth] Missing required env var ${name}. See Continuum-Frontend/e2e/README.md PREREQUISITES.`,
    );
  }
  return value;
}

function resolveAnonKey(): string {
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_OR_ANON_KEY;
  if (!key) {
    throw new Error(
      '[e2e/auth] Missing a Supabase publishable/anon key. Set NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY. See e2e/README.md.',
    );
  }
  return key;
}

function resolveCookieDomain(): string {
  const baseUrl = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000';
  return new URL(baseUrl).hostname;
}

function createAdminClient(): SupabaseClient {
  const url = requireEnv('NEXT_PUBLIC_SUPABASE_URL');
  const serviceRoleKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

// Reuses @supabase/ssr's own encoder + chunker so the emitted cookies are
// byte-identical to what the app's createBrowserClient writes at runtime.
function buildStorageState(rawSessionJson: string): PlaywrightStorageState {
  const encoded = `base64-${stringToBase64URL(rawSessionJson)}`;
  const chunks = createChunks(SUPABASE_AUTH_COOKIE_NAME, encoded);
  const domain = resolveCookieDomain();
  const expires = Math.floor(Date.now() / 1000) + COOKIE_MAX_AGE_SECONDS;

  const cookies: StorageStateCookie[] = chunks.map((chunk) => ({
    name: chunk.name,
    value: chunk.value,
    domain,
    path: '/',
    expires,
    httpOnly: false,
    secure: false,
    sameSite: 'Lax',
  }));

  return { cookies, origins: [] };
}

/**
 * A minted session plus the two facts a bench needs that cookies alone do not carry: who
 * it belongs to, and the bearer the Backend expects. A bench that drives BOTH the browser
 * and a Backend route needs the same identity on both, and re-minting for the second one
 * is how they end up being different sessions.
 */
export interface MintedSession {
  state: PlaywrightStorageState;
  accessToken: string;
  userId: string;
}

// Drives a real GoTrue session for `email` and captures the exact serialized
// session string the browser client would persist, then encodes it as cookies.
export async function mintSessionForEmail(email: string): Promise<PlaywrightStorageState> {
  return (await mintSessionBundleForEmail(email)).state;
}

/**
 * The session is recycled from an earlier run when it still works (./sessionCache) and is
 * never shared with another live caller, so each call still gets a session of its own.
 */
export async function mintSessionBundleForEmail(email: string): Promise<MintedSession> {
  const { raw, reused } = await leaseSession(
    requireEnv('NEXT_PUBLIC_SUPABASE_URL'),
    email,
    gotrueSessionSource(email),
  );
  const accessToken = (JSON.parse(raw) as { access_token?: string }).access_token;
  if (!accessToken) {
    throw new Error(`[e2e/auth] verifyOtp returned no access token or user for ${email}.`);
  }
  const { userId, sessionId } = sessionClaimsOf(accessToken);
  if (reused) {
    // A fresh session has no brand pin; one an earlier run left behind would open ITS brand.
    const { error } = await createAdminClient()
      .schema('brand_profiles')
      .from('user_session_brands')
      .delete()
      .eq('user_id', userId)
      .eq('session_id', sessionId);
    if (error) throw new Error(`[e2e/auth] reused session pin clear failed: ${error.message}`);
  }
  return { state: buildStorageState(raw), accessToken, userId };
}

function persistingAnonClient(): { client: SupabaseClient; storage: MemorySessionStorage } {
  const storage = new MemorySessionStorage();
  const client = createClient(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), resolveAnonKey(), {
    auth: {
      storageKey: SUPABASE_AUTH_COOKIE_NAME,
      storage,
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  return { client, storage };
}

function gotrueSessionSource(email: string) {
  return {
    async alive(accessToken: string) {
      const { data, error } = await persistingAnonClient().client.auth.getUser(accessToken);
      return !error && Boolean(data.user);
    },
    async refresh(refreshToken: string) {
      const { client, storage } = persistingAnonClient();
      const { data, error } = await client.auth.refreshSession({ refresh_token: refreshToken });
      if (error || !data.session) return null;
      return storage.read(SUPABASE_AUTH_COOKIE_NAME) ?? JSON.stringify(data.session);
    },
    mint: () => mintRawSession(email),
  };
}

// The exact serialized session string the browser client would persist for `email`.
async function mintRawSession(email: string): Promise<string> {
  const admin = createAdminClient();

  const { data: linkData, error: linkError } = await retryTransient(
    () => admin.auth.admin.generateLink({ type: 'magiclink', email }),
    `generateLink(${email})`,
  );
  if (linkError) {
    throw new Error(`[e2e/auth] generateLink failed for ${email}: ${linkError.message}`);
  }
  const hashedToken = linkData.properties?.hashed_token;
  if (!hashedToken) {
    throw new Error(`[e2e/auth] generateLink returned no hashed_token for ${email}.`);
  }

  const { client: anon, storage } = persistingAnonClient();
  const { data: verifyData, error: verifyError } = await retryTransient(
    () => anon.auth.verifyOtp({ token_hash: hashedToken, type: 'magiclink' }),
    `verifyOtp for ${email}`,
  );
  if (verifyError) {
    throw new Error(`[e2e/auth] verifyOtp failed for ${email}: ${verifyError.message}`);
  }
  if (!verifyData.session?.access_token || !verifyData.session.user?.id) {
    throw new Error(`[e2e/auth] verifyOtp returned no access token or user for ${email}.`);
  }

  return storage.read(SUPABASE_AUTH_COOKIE_NAME) ?? JSON.stringify(verifyData.session);
}

/** A GoTrue access token's `sub` and `session_id` claims (required on every Supabase token). */
export function sessionClaimsOf(accessToken: string): {
  userId: string;
  sessionId: string;
  expiresAtMs: number;
} {
  const payload = accessToken.split('.')[1] ?? '';
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
    sub?: string;
    session_id?: string;
    exp?: number;
  };
  if (!claims.sub || !claims.session_id) {
    throw new Error('[e2e/auth] access token carries no sub or session_id claim');
  }
  return {
    userId: claims.sub,
    sessionId: claims.session_id,
    expiresAtMs: (claims.exp ?? 0) * 1000,
  };
}

/**
 * The account's own interface language in a GoTrue access token (user_metadata.ui_locale), or null.
 * It wins over a NEXT_LOCALE cookie (src/i18n/routing.ts resolveUiLocale), so a bench that forces
 * a language with the cookie only gets it on an account without one.
 */
export function accountUiLocaleOf(accessToken: string): string | null {
  const payload = accessToken.split('.')[1] ?? '';
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
    user_metadata?: { ui_locale?: unknown };
  };
  const locale = claims.user_metadata?.ui_locale;
  return typeof locale === 'string' ? locale : null;
}

/** Fails a bench whose forced language the account's own language would override. */
export function assertBenchLocale(accessToken: string, wanted: string, who: string): void {
  const own = accountUiLocaleOf(accessToken);
  if (own && own !== wanted) {
    throw new Error(
      `[e2e/auth] ${who} reads in its own language (${own}), which wins over NEXT_LOCALE=${wanted}: use an account without a language, or give this one ${wanted}`,
    );
  }
}

/**
 * Pins the brand ONE session renders (brand_profiles.user_session_brands, tier 1 of
 * resolve_active_brand_for_session), the row the app itself writes on a session's first render.
 * Written with the service role so it works for the whole run: the bench's own access token
 * expires after an hour while the browser keeps refreshing its copy of the same session.
 */
export async function pinSessionBrand(accessToken: string, brandId: string): Promise<void> {
  const { userId, sessionId } = sessionClaimsOf(accessToken);
  const admin = createAdminClient();
  const { error } = await admin.schema('brand_profiles').from('user_session_brands').upsert(
    {
      user_id: userId,
      session_id: sessionId,
      active_brand_id: brandId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,session_id' },
  );
  if (error) throw new Error(`[e2e/auth] session brand pin failed: ${error.message}`);
  const { data } = await admin
    .schema('brand_profiles')
    .from('user_session_brands')
    .select('active_brand_id')
    .eq('user_id', userId)
    .eq('session_id', sessionId)
    .maybeSingle();
  const pinned = (data as { active_brand_id?: string } | null)?.active_brand_id;
  if (pinned !== brandId) {
    throw new Error(
      `[e2e/auth] session ${sessionId} renders ${pinned ?? 'nothing'}, not ${brandId}`,
    );
  }
}

/**
 * Ends a bench's GoTrue session from the browser's LATEST cookies and proves it is gone.
 *
 * The browser refreshes the session as it goes (JWT lifetime 1h), so the token minted at the
 * start may be dead by the end; the cookie carries the current pair, and an expired access
 * token is traded for a fresh one first. `signOut(…, 'local')` deletes the auth.sessions row,
 * which takes every user_session_brands pin of that session with it (FK cascade); the pins
 * are deleted explicitly as well, then counted — the count is the proof.
 *
 * A removed session refuses its own refresh token, and that refusal is the proof it is gone.
 * A session that still trades the token is live — the signOut failed or did not take — so the
 * fresh pair signs it out again. GoTrue's admin API removes a session only through a token
 * of that session, so one that survives both tries is reported with its id, never assumed gone.
 */
export async function revokeBenchSession(
  state: PlaywrightStorageState,
  fallbackAccessToken: string,
): Promise<{ sessionId: string; revoked: boolean; pinsLeft: number; detail: string }> {
  const admin = createAdminClient();
  const cookie = await combineChunks(
    SUPABASE_AUTH_COOKIE_NAME,
    (name) => state.cookies.find((c) => c.name === name)?.value,
  );
  let session: { access_token?: string; refresh_token?: string } = {};
  if (cookie) {
    const raw = cookie.startsWith('base64-') ? stringFromBase64URL(cookie.slice(7)) : cookie;
    session = JSON.parse(raw) as typeof session;
  }
  let accessToken = session.access_token ?? fallbackAccessToken;
  let refreshToken = session.refresh_token;
  const { userId, sessionId, expiresAtMs } = sessionClaimsOf(accessToken);
  const anon = createClient(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), resolveAnonKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const steps: string[] = [];
  if (expiresAtMs < Date.now() + 30_000 && refreshToken) {
    const { data, error } = await anon.auth.refreshSession({ refresh_token: refreshToken });
    if (data.session) {
      accessToken = data.session.access_token;
      refreshToken = data.session.refresh_token;
    } else steps.push(`refresh failed: ${error?.message ?? 'no session'}`);
  }
  let revoked = false;
  for (let attempt = 1; attempt <= 2 && !revoked; attempt += 1) {
    const { error } = await admin.auth.admin.signOut(accessToken, 'local');
    steps.push(error ? `signOut: ${error.message}` : 'signOut(local) ok');
    if (!refreshToken) {
      revoked = !error;
      break;
    }
    const probe = await anon.auth.refreshSession({ refresh_token: refreshToken });
    if (!probe.data.session) {
      revoked = !isTransientAuthError(probe.error);
      steps.push(
        revoked
          ? 'refresh refused (session gone)'
          : `refresh probe failed: ${probe.error?.message ?? 'no session'}`,
      );
      break;
    }
    accessToken = probe.data.session.access_token;
    refreshToken = probe.data.session.refresh_token;
    steps.push('session still live');
  }
  if (!revoked) {
    // GoTrue removes a session only through a token of it; with none left, the row goes
    // directly — this one session, of this user, on the project the bench ran against.
    try {
      const left = await managementSql<{ n: number }>(
        `delete from auth.sessions where id = '${sessionId}' and user_id = '${userId}';
         select count(*)::int as n from auth.sessions where id = '${sessionId}';`,
        requireEnv('NEXT_PUBLIC_SUPABASE_URL'),
      );
      revoked = left[0]?.n === 0;
      steps.push(revoked ? 'session row deleted' : 'session row still present');
    } catch (error) {
      steps.push(`session ${sessionId} may still be live: ${(error as Error).message}`);
    }
  }
  await admin
    .schema('brand_profiles')
    .from('user_session_brands')
    .delete()
    .eq('user_id', userId)
    .eq('session_id', sessionId);
  const { count } = await admin
    .schema('brand_profiles')
    .from('user_session_brands')
    .select('session_id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('session_id', sessionId);
  return { sessionId, revoked, pinsLeft: count ?? -1, detail: steps.join('; ') };
}

/**
 * Puts a bench user's account brand preference back as the run found it: the original brand,
 * or NO row when there was none, because an upserted preference the user never chose outlives
 * the run and picks the brand their next sign-in opens. Returns the preference read back, which
 * the cleanup records as its proof.
 */
export async function restoreBrandPreference(
  userId: string,
  original: string | null,
): Promise<string | null> {
  const preferences = () =>
    createAdminClient().schema('brand_profiles').from('user_brand_preferences');
  const { error } = original
    ? await preferences().upsert(
        { user_id: userId, active_brand_id: original, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' },
      )
    : await preferences().delete().eq('user_id', userId);
  if (error) throw new Error(`[e2e/auth] brand preference restore failed: ${error.message}`);
  const { data } = await preferences()
    .select('active_brand_id')
    .eq('user_id', userId)
    .maybeSingle();
  return (data as { active_brand_id?: string } | null)?.active_brand_id ?? null;
}

// The local GoTrue container shares a machine with Turbopack. A cold Next compile pegs the
// CPU hard enough that GoTrue's own dial to Postgres times out, and the SDK surfaces that as a
// 5xx with an EMPTY message ("password sign-in failed: {}") — which reads as a broken fixture
// rather than as machine load, and kills a whole 4-test bench in beforeAll. Retry the transient
// classes only: a real credential/permission error (4xx) still fails on the first try.
const TRANSIENT_RETRIES = 4;
const TRANSIENT_BACKOFF_MS = 1_500;

function isTransientAuthError(error: { status?: number; message?: string } | null): boolean {
  if (!error) return false;
  if (typeof error.status === 'number') return error.status >= 500 || error.status === 0;
  // A GoTrue timeout arrives with no status and no message at all.
  return !error.message || /fetch failed|timeout|network/i.test(error.message);
}

async function retryTransient<T extends { error: { status?: number; message?: string } | null }>(
  attempt: () => Promise<T>,
  label: string,
): Promise<T> {
  let last: T | null = null;
  for (let tryIndex = 0; tryIndex < TRANSIENT_RETRIES; tryIndex += 1) {
    last = await attempt();
    if (!last.error || !isTransientAuthError(last.error)) return last;
    console.warn(
      `[e2e/auth] ${label} hit a transient error (attempt ${tryIndex + 1}/${TRANSIENT_RETRIES}) — retrying.`,
    );
    await new Promise((resolve) => setTimeout(resolve, TRANSIENT_BACKOFF_MS * (tryIndex + 1)));
  }
  return last as T;
}

/**
 * Signs in a deterministic local fixture through GoTrue's real password flow.
 * Prefer this for local-stack benches: it avoids one-time magic-link state while
 * producing the same @supabase/ssr cookie payload the application consumes.
 */
export async function mintSessionWithPassword(
  email: string,
  password: string,
): Promise<PlaywrightStorageState> {
  const url = requireEnv('NEXT_PUBLIC_SUPABASE_URL');
  const anonKey = resolveAnonKey();
  const sessionStorage = new MemorySessionStorage();
  const anon = createClient(url, anonKey, {
    auth: {
      storageKey: SUPABASE_AUTH_COOKIE_NAME,
      storage: sessionStorage,
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const { data, error } = await retryTransient(
    () => anon.auth.signInWithPassword({ email, password }),
    `password sign-in for ${email}`,
  );
  if (error) {
    throw new Error(
      `[e2e/auth] password sign-in failed for ${email}: ${error.message || error.status || error}`,
    );
  }

  const persisted = sessionStorage.read(SUPABASE_AUTH_COOKIE_NAME);
  const rawSessionJson = persisted ?? (data.session ? JSON.stringify(data.session) : null);
  if (!rawSessionJson) {
    throw new Error(`[e2e/auth] No session was persisted after password sign-in for ${email}.`);
  }

  return buildStorageState(rawSessionJson);
}

/**
 * The same real GoTrue flow, but returning the raw access token instead of browser cookies —
 * for benches that call the Backend over HTTP directly rather than driving a page.
 */
export async function mintAccessTokenForEmail(email: string): Promise<string> {
  return (await mintSessionBundleForEmail(email)).accessToken;
}

// Creates an ephemeral confirmed user (test-only domain) with the requested
// admin flag stamped into app_metadata, then mints its session. Use for
// admin-gate specs (admin vs non-admin) and no-brand onboarding-redirect specs.
export async function mintSession({
  isAdmin,
}: MintSessionOptions): Promise<PlaywrightStorageState> {
  const admin = createAdminClient();
  const email = `e2e-${isAdmin ? 'admin' : 'user'}-${crypto.randomUUID()}@continuum-e2e.test`;

  // Same transient class retryTransient was written for: under machine load the local
  // GoTrue's dial to Postgres times out and the SDK surfaces a 5xx with an EMPTY message,
  // which reads as a broken fixture rather than as load.
  const { error: createError } = await retryTransient(
    () =>
      admin.auth.admin.createUser({
        email,
        email_confirm: true,
        app_metadata: { is_admin: isAdmin },
      }),
    `createUser(${email})`,
  );
  if (createError) {
    throw new Error(`[e2e/auth] createUser failed for ${email}: ${createError.message}`);
  }

  // A one-off user: nothing to recycle, so no cache slot.
  return buildStorageState(await mintRawSession(email));
}

// Authenticates as the seeded Pizza Test brand owner (duanecscott@gmail.com) for
// brand-scoped flows. Requires that user to exist in the target Supabase project;
// it is NOT auto-created here.
export async function ownerSessionForPizzaTest(): Promise<PlaywrightStorageState> {
  return mintSessionForEmail(PIZZA_TEST_OWNER_EMAIL);
}
