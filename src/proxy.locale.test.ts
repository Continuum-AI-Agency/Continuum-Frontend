import { beforeAll, describe, expect, it, mock } from 'bun:test';

// One language for the app and Live (owner, 2027-01-01). The proxy settles it on every page
// request: the account's choice first, and the browser cookie is rewritten to match, so a cookie
// pinned on an old visit can no longer keep the app in one language while Live reads another.
// mock.module is process-wide, so this lives apart from proxy.auth.test.ts.

let claims: { sub?: string; user_metadata?: Record<string, unknown> } | null = null;

mock.module('@supabase/ssr', () => ({
  createServerClient: () => ({
    auth: {
      getClaims: async () => ({ data: claims ? { claims } : null, error: null }),
    },
  }),
}));

const { proxy } = await import('./proxy');
const { NextRequest } = await import('next/server');

const SIGNED_IN = '00000000-0000-0000-0000-000000000001';

function request(pathname: string, cookies: Record<string, string>, acceptLanguage = 'en-US') {
  const headers = new Headers({ 'accept-language': acceptLanguage });
  const cookie = Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
  if (cookie) headers.set('cookie', cookie);
  return new NextRequest(new URL(pathname, 'https://app.trycontinuum.ai'), { headers });
}

function setCookie(response: Response, name: string) {
  const line = response.headers.getSetCookie().find((entry) => entry.startsWith(`${name}=`));
  if (!line) return null;
  const value = line.slice(name.length + 1).split(';')[0] ?? '';
  const maxAge = /max-age=(\d+)/i.exec(line)?.[1];
  return { value, maxAge: maxAge === undefined ? null : Number(maxAge) };
}

beforeAll(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY = 'sb_publishable_test';
});

describe('proxy: one language source', () => {
  it('follows the account over a stale browser cookie and rewrites the cookie to match', async () => {
    claims = { sub: SIGNED_IN, user_metadata: { ui_locale: 'es' } };
    const response = await proxy(request('/organic', { NEXT_LOCALE: 'en' }));
    expect(setCookie(response, 'NEXT_LOCALE')?.value).toBe('es');
  });

  it('keeps the browser cookie when the account holds no choice', async () => {
    claims = { sub: SIGNED_IN, user_metadata: {} };
    const response = await proxy(request('/organic', { NEXT_LOCALE: 'pt-BR' }, 'es-MX'));
    expect(setCookie(response, 'NEXT_LOCALE')?.value).toBe('pt-BR');
  });

  it('folds the old Live cookie into the one cookie, then clears it', async () => {
    claims = { sub: SIGNED_IN, user_metadata: {} };
    const response = await proxy(request('/dashboard', { NEXT_LOCALE: 'en', LIVE_LOCALE: 'es' }));
    expect(setCookie(response, 'NEXT_LOCALE')?.value).toBe('es');
    const live = setCookie(response, 'LIVE_LOCALE');
    expect(live?.value).toBe('');
    expect(live?.maxAge).toBe(0);
  });

  it('clears the old Live cookie when the account already decides', async () => {
    claims = { sub: SIGNED_IN, user_metadata: { ui_locale: 'en' } };
    const response = await proxy(request('/dashboard', { NEXT_LOCALE: 'en', LIVE_LOCALE: 'es' }));
    expect(setCookie(response, 'NEXT_LOCALE')?.value).toBe('en');
    expect(setCookie(response, 'LIVE_LOCALE')?.maxAge).toBe(0);
  });

  it('clears the old Live cookie with a past expiry date too, so a re-sent header still clears it', async () => {
    // The dev server sends a proxy's cookies a second time, without Max-Age. With only Max-Age=0
    // that second header put an empty LIVE_LOCALE back for the browser session, and every later
    // page cleared it again.
    claims = { sub: SIGNED_IN, user_metadata: {} };
    const response = await proxy(request('/dashboard', { NEXT_LOCALE: 'en', LIVE_LOCALE: 'es' }));
    const line = response.headers.getSetCookie().find((entry) => entry.startsWith('LIVE_LOCALE='));
    expect(line).toMatch(/expires=Thu, 01 Jan 1970 00:00:00 GMT/i);
  });

  it('does not touch the old Live cookie when there is none', async () => {
    claims = { sub: SIGNED_IN, user_metadata: { ui_locale: 'es' } };
    const response = await proxy(request('/dashboard', { NEXT_LOCALE: 'es' }));
    expect(setCookie(response, 'LIVE_LOCALE')).toBeNull();
  });

  it('keeps the admin’s own language while they impersonate a customer', async () => {
    claims = { sub: SIGNED_IN, user_metadata: { ui_locale: 'pt-BR' } };
    const response = await proxy(
      request('/organic', { NEXT_LOCALE: 'es', is_impersonating: SIGNED_IN }),
    );
    expect(setCookie(response, 'NEXT_LOCALE')?.value).toBe('es');
  });
});
