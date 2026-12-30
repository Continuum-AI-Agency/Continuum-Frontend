// Point a Playwright run at PRODUCTION Supabase, deliberately and verifiably.
//
// The trap this module exists for: `Continuum-Frontend/.env.local` sets
// NEXT_PUBLIC_SUPABASE_URL to the LOCAL stack (127.0.0.1:54321). Next.js loads
// `.env.local` at the HIGHEST file priority, and the local stack has no optimizer
// data and (by design) no edge functions — a live bench run against it would
// exercise an empty room and report a false green.
//
// Real process environment variables beat every .env file in Next (@next/env never
// overwrites an existing process.env entry), so exporting the prod values into the
// runner's own environment before the dev server starts is the fix. Playwright's
// webServer inherits process.env, so mutating it here — at config load, before the
// server spawns — reaches the Next process too.
//
// Shell `set -a; . ./.env` is NOT used: Continuum-Backend/.env contains at least one
// unquoted multi-word value that a POSIX shell tries to execute. This parser reads
// `KEY=VALUE` literally and never evaluates anything.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { QUIET_CHROME_ARGS } from './installedChrome';

// Playwright transpiles specs and configs to CJS, so `__dirname` is the portable
// anchor here — `import.meta` is a syntax error in that pipeline.
const FRONTEND_ENV = resolve(__dirname, '../../.env');
const BACKEND_ENV = resolve(__dirname, '../../../Continuum-Backend/.env');

/** The one Supabase project these live benches are allowed to read. */
export const PROD_SUPABASE_URL = 'https://nkejqgyushulohxwtytl.supabase.co';

/** The Supabase CLI's token: SUPABASE_ACCESS_TOKEN, else the file the CLI writes on Linux
 *  (the other Management API helpers read the macOS keychain, which this machine lacks). */
function managementToken(): string | null {
  if (process.env.SUPABASE_ACCESS_TOKEN) return process.env.SUPABASE_ACCESS_TOKEN.trim();
  try {
    return readFileSync(resolve(homedir(), '.supabase/access-token'), 'utf8').trim() || null;
  } catch {
    return null;
  }
}

/** SQL on a hosted project through the Management API — for what PostgREST cannot reach
 *  (the optimizer schema, auth.sessions). `projectUrl` names the project; a bench's cleanup
 *  passes the URL it ran against, so it can never touch another project. */
export async function managementSql<T>(
  query: string,
  projectUrl: string = PROD_SUPABASE_URL,
): Promise<T[]> {
  const token = managementToken();
  if (!token) throw new Error('no Management API token (SUPABASE_ACCESS_TOKEN or ~/.supabase)');
  const host = new URL(projectUrl).hostname;
  if (!host.endsWith('.supabase.co')) throw new Error(`not a hosted project: ${host}`);
  const ref = host.split('.')[0];
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`management sql ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return (await res.json()) as T[];
}

const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

function parseEnvFile(path: string): Record<string, string> {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return {};
  }
  const parsed: Record<string, string> = {};
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    if (!KEY_PATTERN.test(key)) continue;
    parsed[key] = line
      .slice(separator + 1)
      .trim()
      .replace(/^['"]|['"]$/g, '');
  }
  return parsed;
}

/**
 * One value out of `Continuum-Backend/.env`, without evaluating the file.
 *
 * Bench IDENTITY (`CONTINUUM_BENCH_OWNER_EMAIL` and friends) lives there and nowhere
 * else — not in `.env.local`, not in the Frontend `.env`. A real process env var still
 * wins, so a CI run can override without touching the file. Exported rather than
 * re-parsed per bench for the reason stated at the top of this module: `set -a; . .env`
 * on this particular file tries to EXECUTE an unquoted multi-word value.
 */
export function readBackendEnv(key: string): string | undefined {
  return process.env[key] ?? parseEnvFile(BACKEND_ENV)[key];
}

/**
 * Overwrites the Supabase-facing environment with the PRODUCTION values and returns
 * the service-role credentials the bench needs for its own out-of-band reads.
 *
 * Throws when a required value is missing or when the resolved URL is not the prod
 * project — a live bench that silently fell back to the local stack is the exact
 * failure mode this whole module is here to make impossible.
 */
export function loadProdSupabaseEnv(paths: { frontend?: string; backend?: string } = {}): {
  url: string;
  publishableKey: string;
  serviceRoleKey: string;
} {
  const frontend = parseEnvFile(paths.frontend ?? FRONTEND_ENV);
  const backend = parseEnvFile(paths.backend ?? BACKEND_ENV);

  // The runner's own environment outranks both files, as it does for Next itself: a
  // checkout whose .env is the placeholder the build gate needs (or that has no Backend
  // .env at all) can still run the bench by exporting the prod values. The prod-URL check
  // below still applies to whatever wins, so nothing here loosens the one guarantee.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? frontend.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_OR_ANON_KEY ??
    frontend.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY ??
    frontend.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_OR_ANON_KEY ??
    '';
  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? backend.SUPABASE_SERVICE_ROLE_KEY ?? '';

  if (!url || !publishableKey) {
    throw new Error(
      `[e2e/prodEnv] ${FRONTEND_ENV} is missing NEXT_PUBLIC_SUPABASE_URL or a publishable key. ` +
        'This bench reads production and cannot run without them.',
    );
  }
  if (!serviceRoleKey) {
    throw new Error(
      `[e2e/prodEnv] ${BACKEND_ENV} is missing SUPABASE_SERVICE_ROLE_KEY. ` +
        'It is required to mint a real member session and to count money events.',
    );
  }
  if (url.replace(/\/$/, '') !== PROD_SUPABASE_URL) {
    throw new Error(
      `[e2e/prodEnv] Refusing to run: resolved Supabase URL is "${url}", expected ` +
        `"${PROD_SUPABASE_URL}". A run against any other stack proves nothing.`,
    );
  }

  // Highest-priority overrides for both this process and the inherited dev server.
  // NEXT_PUBLIC_SUPABASE_ANON_KEY is overwritten too: `.env.local` sets it to the
  // LOCAL key, and a prod URL paired with a local key is a 401 machine.
  process.env.NEXT_PUBLIC_SUPABASE_URL = url;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY = publishableKey;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_OR_ANON_KEY = publishableKey;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = publishableKey;
  process.env.SUPABASE_SERVICE_ROLE_KEY = serviceRoleKey;

  for (const passthrough of [
    'NEXT_PUBLIC_SITE_URL',
    'NEXT_PUBLIC_API_URL',
    'API_URL',
    'NEXT_PUBLIC_PYTHON_API_URL',
    'BRAND_INSIGHTS_API_URL',
  ]) {
    if (frontend[passthrough]) process.env[passthrough] = frontend[passthrough];
  }

  return { url, publishableKey, serviceRoleKey };
}

/**
 * Which Chromium the live benches drive. The default is the installed Google Chrome
 * (`channel: 'chrome'`), the browser the product's users actually run. Set
 * OPTIMIZER_E2E_BROWSER_CHANNEL=bundled to use Playwright's own Chromium instead — the
 * case when the machine's Chrome has moved ahead of the installed Playwright's protocol and
 * `browserType.launch` aborts before the first page (Chrome 153 against Playwright 1.61.1
 * on 2026-09-28). Per-environment configuration, never a code-path switch.
 * Both shapes carry QUIET_CHROME_ARGS (./installedChrome explains why): benchBrowserChannel()
 * for a config's `use` or test.use(), benchBrowserLaunch() for chromium.launch().
 */
export function benchBrowserChannel(): { channel?: string; launchOptions: { args: string[] } } {
  const { args, ...channel } = benchBrowserLaunch();
  return { ...channel, launchOptions: { args } };
}

export function benchBrowserLaunch(): { channel?: string; args: string[] } {
  const channel = process.env.OPTIMIZER_E2E_BROWSER_CHANNEL;
  const args = [...QUIET_CHROME_ARGS];
  if (channel === 'bundled') return { args };
  return { channel: channel && channel.length > 0 ? channel : 'chrome', args };
}

/** Existing loopback stack only; never starts, resets or hydrates shared data. */
export function loadLocalSupabaseEnv(): { url: string; serviceRoleKey: string; dbUrl: string } {
  const status = execFileSync('supabase', ['status', '-o', 'env'], {
    cwd: resolve(__dirname, '../../..'),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const env = Object.fromEntries(
    status.split('\n').flatMap((line) => {
      const match = /^([A-Z_]+)="(.*)"$/.exec(line);
      return match ? [[match[1], match[2]]] : [];
    }),
  );
  const url = env.API_URL;
  const dbUrl = env.DB_URL;
  if (
    !url ||
    !['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname) ||
    !env.SERVICE_ROLE_KEY ||
    !env.ANON_KEY ||
    !dbUrl ||
    !['postgres:', 'postgresql:'].includes(new URL(dbUrl).protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(new URL(dbUrl).hostname)
  )
    throw new Error(
      'Local editor journey requires the running loopback Supabase stack; no reset/hydration is performed.',
    );
  process.env.SUPABASE_ANON_KEY = env.ANON_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = env.SERVICE_ROLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = url;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = env.ANON_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY = env.ANON_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_OR_ANON_KEY = env.ANON_KEY;
  return { url, serviceRoleKey: env.SERVICE_ROLE_KEY, dbUrl };
}
