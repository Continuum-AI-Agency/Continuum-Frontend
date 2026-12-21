'use server';

// The profile menu's Language, inside Live: Live's own choice (a cookie, so it holds on this
// browser at once) and the account's language, so the chrome — Live's and the app's around it —
// follows. It changes no canvas: a board reads in the brand's language (owner, 2026-12-16).

import type { LiveLocale } from '@continuum/contracts';
import { cookies } from 'next/headers';
import { setUiLocaleAction } from '@/i18n/actions';
import { LIVE_LOCALE_COOKIE } from './liveLocale';

export async function setLiveLocaleAction(
  locale: unknown,
): Promise<{ success: true } | { success: false; error: string }> {
  if (locale !== 'es' && locale !== 'en') return { success: false, error: 'invalid_locale' };
  const cookieStore = await cookies();
  cookieStore.set(LIVE_LOCALE_COOKIE, locale satisfies LiveLocale, {
    path: '/',
    sameSite: 'lax',
    maxAge: 31_536_000,
    secure: process.env.NODE_ENV === 'production',
  });
  return setUiLocaleAction(locale, 'account');
}
