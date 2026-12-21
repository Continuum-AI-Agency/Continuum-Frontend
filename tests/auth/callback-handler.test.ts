import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { DEFAULT_COOKIE_OPTIONS } from '@supabase/ssr';
import type { NextRequest } from 'next/server';
import { createTranslator } from 'next-intl';
import authMessages from '../../messages/auth/en.json';

const mockExchangeCodeForSession = mock(() =>
  Promise.resolve({
    error: null,
  }),
);

const mockCreateSupabaseServerClient = mock(() =>
  Promise.resolve({
    auth: {
      exchangeCodeForSession: mockExchangeCodeForSession,
    },
  }),
);

mock.module('@/lib/supabase/server', () => ({
  createSupabaseServerClient: mockCreateSupabaseServerClient,
}));

// The handler resolves its UI language from the request cookies through next/headers,
// which has no request scope here; the locale seams are given English directly.
const intlServer = await import('next-intl/server');
mock.module('next-intl/server', () => ({
  ...intlServer,
  getTranslations: async () =>
    createTranslator({ locale: 'en', messages: { auth: authMessages }, namespace: 'auth' }),
}));
mock.module('@/i18n/server', () => ({
  getCookieLocale: async () => 'en',
  restoreAccountLocale: async () => {},
}));

import { handleAuthCallbackRequest } from '@/lib/auth/callback-handler';

function createRequest(url: string): NextRequest {
  return {
    url,
    headers: new Headers(),
    cookies: {
      get: () => undefined,
    },
  } as unknown as NextRequest;
}

describe('handleAuthCallbackRequest impersonation', () => {
  beforeEach(() => {
    mockCreateSupabaseServerClient.mockClear();
    mockExchangeCodeForSession.mockClear();
    mockExchangeCodeForSession.mockResolvedValue({ error: null });
  });

  it('sets impersonation cookie when impersonate=true is present', async () => {
    const response = await handleAuthCallbackRequest(
      createRequest(
        'https://app.trycontinuum.ai/auth/callback?code=test-code&next=/dashboard&impersonate=true',
      ),
    );

    expect(response.status).toBe(200);
    expect(response.cookies.get('is_impersonating')?.value).toBe('true');

    const html = await response.text();
    expect(html).toContain('https://app.trycontinuum.ai/dashboard');
  });

  // The marker keeps Sign out of all devices from ending the customer's other sessions, so it
  // lasts as long as the session cookie it marks (only a sign-out ends either), not an hour.
  it('keeps the impersonation cookie as long as the session cookie', async () => {
    const response = await handleAuthCallbackRequest(
      createRequest(
        'https://app.trycontinuum.ai/auth/callback?code=test-code&next=/dashboard&impersonate=true',
      ),
    );

    const marker = response.cookies.get('is_impersonating');
    expect(marker?.maxAge).toBe(DEFAULT_COOKIE_OPTIONS.maxAge);
    expect(marker?.path).toBe('/');
  });

  it('expires any earlier impersonation marker on a normal sign-in', async () => {
    const response = await handleAuthCallbackRequest(
      createRequest('https://app.trycontinuum.ai/auth/callback?code=test-code&next=/dashboard'),
    );

    expect(response.status).toBe(200);
    expect(response.cookies.get('is_impersonating')).toMatchObject({
      value: '',
      path: '/',
      expires: new Date(0),
    });
  });

  it('falls back to dashboard when next points outside the app', async () => {
    const response = await handleAuthCallbackRequest(
      createRequest(
        'https://app.trycontinuum.ai/auth/callback?code=test-code&next=https://evil.example.com/phish',
      ),
    );

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('https://app.trycontinuum.ai/dashboard');
    expect(html).not.toContain('evil.example.com');
  });

  it('keeps popup context on the shared /callback route', async () => {
    const response = await handleAuthCallbackRequest(
      createRequest(
        'https://app.beta.trycontinuum.ai/callback?code=test-code&context=login&provider=google&popup=true',
      ),
    );

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('"context":"login"');
    expect(html).toContain('"provider":"google"');
    expect(html).toContain('https://app.beta.trycontinuum.ai/dashboard');
  });
});

describe('handleAuthCallbackRequest PKCE verifier missing', () => {
  const verifierMissing = {
    name: 'AuthPKCECodeVerifierMissingError',
    code: 'pkce_code_verifier_not_found',
    message: 'PKCE code verifier not found in storage.',
  };

  beforeEach(() => {
    mockExchangeCodeForSession.mockClear();
    mockExchangeCodeForSession.mockResolvedValue({ error: verifierMissing } as never);
  });

  // The link was opened in another browser or a mail app's viewer: the verifier cookie is in the
  // browser that asked for it. This browser can only ask for a new link, so it goes to login here.
  it('sends a link opened in another browser to login here, keeping where it was going', async () => {
    const response = await handleAuthCallbackRequest(
      createRequest('https://app.trycontinuum.ai/callback?code=test-code&next=/library'),
    );

    expect(response.status).toBe(400);
    const html = await response.text();
    expect(html).toContain(
      'https://app.trycontinuum.ai/login?error=link_other_browser&redirectTo=%2Flibrary',
    );
    expect(html).not.toContain('auth_callback_failed');
  });

  it('tells a popup opener why, in words the person can act on', async () => {
    const response = await handleAuthCallbackRequest(
      createRequest('https://app.trycontinuum.ai/callback?code=test-code&popup=true'),
    );

    const html = await response.text();
    expect(html).toContain('Your sign-in link opened in a different browser');
  });

  it('keeps the generic failure for any other exchange error', async () => {
    mockExchangeCodeForSession.mockResolvedValue({
      error: { code: 'flow_state_expired', message: 'expired' },
    } as never);

    const response = await handleAuthCallbackRequest(
      createRequest('https://app.trycontinuum.ai/callback?code=test-code'),
    );

    expect(await response.text()).toContain('/login?error=auth_callback_failed');
  });
});
