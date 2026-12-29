import { expect, test } from 'bun:test';

import { buildAuthCallbackUrl, resolveAuthRedirectPath } from '@/lib/auth/redirect';

const SITE_URL = 'https://app.trycontinuum.ai';

test('resolveAuthRedirectPath accepts relative redirects', () => {
  const value = resolveAuthRedirectPath({
    requestedRedirect: '/invite/callback?token=abc&brand=123',
    siteUrl: SITE_URL,
    fallbackPath: '/dashboard',
  });

  expect(value).toBe('/invite/callback?token=abc&brand=123');
});

test('resolveAuthRedirectPath accepts same-origin absolute redirects', () => {
  const value = resolveAuthRedirectPath({
    requestedRedirect: 'https://app.trycontinuum.ai/invite/callback?token=abc&brand=123',
    siteUrl: SITE_URL,
    fallbackPath: '/dashboard',
  });

  expect(value).toBe('/invite/callback?token=abc&brand=123');
});

test('resolveAuthRedirectPath accepts chat-link redirects', () => {
  const value = resolveAuthRedirectPath({
    requestedRedirect: '/link/slack?token=signed',
    siteUrl: SITE_URL,
    fallbackPath: '/dashboard',
  });

  expect(value).toBe('/link/slack?token=signed');
});

test('resolveAuthRedirectPath rejects external redirects', () => {
  const value = resolveAuthRedirectPath({
    requestedRedirect: 'https://malicious.example.com/phish',
    siteUrl: SITE_URL,
    fallbackPath: '/dashboard',
  });

  expect(value).toBe('/dashboard');
});

test('resolveAuthRedirectPath rejects protocol-relative redirects', () => {
  const value = resolveAuthRedirectPath({
    requestedRedirect: '//malicious.example.com/phish',
    siteUrl: SITE_URL,
    fallbackPath: '/dashboard',
  });

  expect(value).toBe('/dashboard');
});

test('resolveAuthRedirectPath rejects unallowlisted internal paths', () => {
  const value = resolveAuthRedirectPath({
    requestedRedirect: '/api/private',
    siteUrl: SITE_URL,
    fallbackPath: '/dashboard',
  });

  expect(value).toBe('/dashboard');
});

test('resolveAuthRedirectPath falls back when redirect is missing', () => {
  const value = resolveAuthRedirectPath({
    requestedRedirect: undefined,
    siteUrl: SITE_URL,
    fallbackPath: '/callback',
  });

  expect(value).toBe('/callback');
});

test('buildAuthCallbackUrl preserves safe next paths', () => {
  const value = buildAuthCallbackUrl({
    siteUrl: SITE_URL,
    next: '/invite/callback?token=abc&brand=123',
    provider: 'google',
    context: 'login',
  });

  expect(value).toBe(
    'https://app.trycontinuum.ai/auth/callback?next=%2Finvite%2Fcallback%3Ftoken%3Dabc%26brand%3D123&context=login&provider=google',
  );
});
