import { createHmac } from 'node:crypto';
import { createChunks, stringToBase64URL } from '@supabase/ssr';

// A signed-in session for the Live flows, with no Supabase behind it. The token is HS256, so the
// app's getClaims (proxy.ts, lib/auth/claims.ts) cannot verify it locally and asks the Auth server
// instead (GET /auth/v1/user), which is the mock (./server.ts): it answers with the user the token
// names. The cookie is the one @supabase/ssr writes (`sb-auth`, `base64-…`, chunked), built with
// its own encoder, so the app reads it as its own. Every id and address here is invented.

/** The mock never checks this; it only has to be a well-formed HS256 signature. */
const SECRET = 'live-flows-e2e-not-a-secret';
const TEN_YEARS_S = 10 * 365 * 24 * 3600;

export type MockUser = {
  id: string;
  email: string;
  uiLocale: 'es' | 'en';
  /** Continuum staff (auth app_metadata.is_admin). */
  staff?: boolean;
};

const appMetadataOf = (user: MockUser) => ({
  provider: 'email',
  providers: ['email'],
  ...(user.staff ? { is_admin: true } : {}),
});

const b64url = (value: string | Buffer) => Buffer.from(value).toString('base64url');

export function accessTokenFor(user: MockUser, nowMs = Date.now()): string {
  const iat = Math.floor(nowMs / 1000);
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(
    JSON.stringify({
      aud: 'authenticated',
      exp: iat + TEN_YEARS_S,
      iat,
      iss: 'http://127.0.0.1/auth/v1',
      sub: user.id,
      email: user.email,
      role: 'authenticated',
      aal: 'aal1',
      session_id: `${user.id.slice(0, 24)}5e55`,
      app_metadata: appMetadataOf(user),
      user_metadata: { ui_locale: user.uiLocale },
    }),
  );
  const signature = createHmac('sha256', SECRET).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${signature}`;
}

/** The user the Auth server answers for a token (GET /auth/v1/user). */
export function authUserOf(user: MockUser) {
  return {
    id: user.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: user.email,
    email_confirmed_at: '2026-01-01T00:00:00.000Z',
    app_metadata: appMetadataOf(user),
    user_metadata: { ui_locale: user.uiLocale },
    identities: [],
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  };
}

/** The user id a request's bearer token names, or null (anon key, no token, not a JWT). */
export function userIdOfBearer(authorization: string | null | undefined): string | null {
  const token = authorization?.replace(/^Bearer\s+/i, '').trim();
  const payload = token?.split('.')[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: unknown;
    };
    return typeof claims.sub === 'string' ? claims.sub : null;
  } catch {
    return null;
  }
}

export type SessionCookie = {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'Lax';
};

/** The `sb-auth` cookies for the user, as @supabase/ssr writes them, plus the reader's language. */
export function sessionCookiesFor(user: MockUser, domain: string): SessionCookie[] {
  const nowMs = Date.now();
  const accessToken = accessTokenFor(user, nowMs);
  const session = {
    access_token: accessToken,
    token_type: 'bearer',
    expires_in: TEN_YEARS_S,
    expires_at: Math.floor(nowMs / 1000) + TEN_YEARS_S,
    refresh_token: 'live-flows-e2e-refresh',
    user: authUserOf(user),
  };
  const encoded = `base64-${stringToBase64URL(JSON.stringify(session))}`;
  const expires = Math.floor(nowMs / 1000) + 3600 * 24;
  const base = {
    domain,
    path: '/',
    expires,
    httpOnly: false,
    secure: false,
    sameSite: 'Lax' as const,
  };
  return [
    ...createChunks('sb-auth', encoded).map((chunk) => ({
      ...base,
      name: chunk.name,
      value: chunk.value,
    })),
    { ...base, name: 'NEXT_LOCALE', value: user.uiLocale },
  ];
}
