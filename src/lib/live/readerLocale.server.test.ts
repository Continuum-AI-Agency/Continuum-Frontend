import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Live's chrome reads the same one language as the rest of the app (owner, 2027-01-01): the
// account's choice first, then this browser's. Before, Live read its own cookie, then the
// account, and never the browser cookie the app follows, so the two could disagree.

const state = {
  cookies: {} as Record<string, string>,
  acceptLanguage: 'en-US' as string | null,
  metadata: null as Record<string, unknown> | null,
  claimsThrow: false,
};

mock.module('server-only', () => ({}));
mock.module('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (name in state.cookies ? { value: state.cookies[name] } : undefined),
  }),
  headers: async () => ({
    get: (name: string) => (name === 'accept-language' ? state.acceptLanguage : null),
  }),
}));
mock.module('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getClaims: async () => {
        if (state.claimsThrow) throw new Error('network');
        return {
          data: state.metadata
            ? { claims: { sub: 'user-1', user_metadata: state.metadata } }
            : null,
          error: null,
        };
      },
    },
  }),
}));
mock.module('@/lib/brands/active-brand-context', () => ({
  getActiveBrandContext: async () => ({ activeBrandId: null }),
}));

const { readReaderLiveLocale } = await import('./readerLocale.server');

beforeEach(() => {
  state.cookies = {};
  state.acceptLanguage = 'en-US';
  state.metadata = null;
  state.claimsThrow = false;
});

describe('Live reader language', () => {
  it('follows the account even when this browser carries an older cookie', async () => {
    state.metadata = { ui_locale: 'es' };
    state.cookies = { NEXT_LOCALE: 'en' };
    expect(await readReaderLiveLocale()).toBe('es');
  });

  it('follows the account over the old Live cookie', async () => {
    state.metadata = { ui_locale: 'en' };
    state.cookies = { LIVE_LOCALE: 'es', NEXT_LOCALE: 'en' };
    expect(await readReaderLiveLocale()).toBe('en');
  });

  it('reads what the app reads when the account holds no choice', async () => {
    state.metadata = {};
    state.cookies = { NEXT_LOCALE: 'es' };
    expect(await readReaderLiveLocale()).toBe('es');
  });

  it('reads English where the app reads Portuguese: Live writes English and Spanish only', async () => {
    state.metadata = { ui_locale: 'pt-BR' };
    state.cookies = { NEXT_LOCALE: 'es' };
    expect(await readReaderLiveLocale()).toBe('en');
  });

  it('keeps the admin’s own language while they impersonate a customer', async () => {
    state.metadata = { ui_locale: 'en' };
    state.cookies = { NEXT_LOCALE: 'es', is_impersonating: 'user-1' };
    expect(await readReaderLiveLocale()).toBe('es');
  });

  it('reads this browser’s language when the session cannot be read', async () => {
    state.claimsThrow = true;
    state.cookies = { NEXT_LOCALE: 'es' };
    expect(await readReaderLiveLocale()).toBe('es');
  });
});
