import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { NextRequest } from 'next/server';

const CUSTOMER = '22222222-2222-4222-8222-222222222222';

type VerifyArgs = { token_hash: string; type: string };
let verifyCalls: VerifyArgs[];
let verifyError: { message: string } | null;
let cookiesSet: Map<string, { value: string; options: unknown }>;

mock.module('server-only', () => ({}));
mock.module('next/headers', () => ({
  cookies: async () => ({
    set: (name: string, value: string, options: unknown) =>
      cookiesSet.set(name, { value, options }),
  }),
}));
mock.module('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      verifyOtp: async (args: VerifyArgs) => {
        verifyCalls.push(args);
        return verifyError
          ? { data: { user: null }, error: verifyError }
          : { data: { user: { id: CUSTOMER } }, error: null };
      },
    },
  }),
}));

const { GET } = await import('./route');
const { IMPERSONATION_COOKIE_OPTIONS } = await import('@/lib/auth/impersonation');
const open = (search: string) =>
  GET(new NextRequest(`https://app.example.test/auth/impersonate${search}`));

beforeEach(() => {
  verifyCalls = [];
  verifyError = null;
  cookiesSet = new Map();
});

describe('GET /auth/impersonate', () => {
  it('redeems the token once, marks the session with the customer and opens the dashboard', async () => {
    const response = await open('?token_hash=abc');

    expect(verifyCalls).toEqual([{ token_hash: 'abc', type: 'email' }]);
    expect(cookiesSet.get('is_impersonating')).toEqual({
      value: CUSTOMER,
      options: IMPERSONATION_COOKIE_OPTIONS,
    });
    expect(response.headers.get('location')).toBe('https://app.example.test/dashboard');
  });

  it('sends a spent link to sign-in and marks nothing', async () => {
    verifyError = { message: 'Email link is invalid or has expired' };

    const response = await open('?token_hash=abc');

    expect(cookiesSet.size).toBe(0);
    expect(response.headers.get('location')).toBe(
      'https://app.example.test/login?error=link_used',
    );
  });

  it('does not ask Supabase about a link without a token', async () => {
    const response = await open('');

    expect(verifyCalls).toEqual([]);
    expect(response.headers.get('location')).toContain('/login?error=');
  });
});
