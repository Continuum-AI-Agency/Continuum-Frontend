import { defineRouting } from 'next-intl/routing';
import { matchBrowserLocale } from './browserLocale';
import { defaultLocale, isUiLocale, type UiLocale, uiLocales } from './config';

export const routing = defineRouting({
  locales: uiLocales,
  defaultLocale,
  localePrefix: 'never',
  localeCookie: { name: 'NEXT_LOCALE', path: '/', sameSite: 'lax', maxAge: 31_536_000 },
});

/**
 * The reader's language: one answer for the app and for Live's chrome (owner, 2027-01-01). Every
 * Language control saves the account's choice, so it is the latest one, on every device; the
 * cookies only stand in where there is no account choice.
 * 1. `account`: user_metadata.ui_locale. An impersonating admin passes none (the customer's
 *    choice is the customer's).
 * 2. `liveCookie`: Live's old cookie (LIVE_LOCALE, Spanish or English), read until the proxy
 *    clears it.
 * 3. `cookie`: this browser's (NEXT_LOCALE), chosen signed out or detected on a first visit.
 * 4. The browser's Accept-Language, then English.
 */
export function resolveUiLocale(input: {
  account?: unknown;
  liveCookie?: unknown;
  cookie?: unknown;
  acceptLanguage?: string | null;
}): UiLocale {
  if (isUiLocale(input.account)) return input.account;
  if (input.liveCookie === 'es' || input.liveCookie === 'en') return input.liveCookie;
  if (isUiLocale(input.cookie)) return input.cookie;
  return matchBrowserLocale(input.acceptLanguage);
}
