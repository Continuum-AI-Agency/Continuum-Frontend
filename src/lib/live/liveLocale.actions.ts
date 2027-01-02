'use server';

// The profile menu's Language, for Spanish or English: the account's language, the one source
// Live's chrome and the rest of the app both read (owner, 2027-01-01). Live's own cookie from
// before goes with it. It changes no canvas: a board reads in the brand's language (owner,
// 2026-12-16).

import type { LiveLocale } from '@continuum/contracts';
import { cookies } from 'next/headers';
import { setUiLocaleAction } from '@/i18n/actions';
import { LIVE_LOCALE_COOKIE } from './liveLocale';

export async function setLiveLocaleAction(
  locale: unknown,
): Promise<{ success: true } | { success: false; error: string }> {
  if (locale !== 'es' && locale !== 'en') return { success: false, error: 'invalid_locale' };
  const result = await setUiLocaleAction(locale satisfies LiveLocale, 'account');
  if (result.success) (await cookies()).delete(LIVE_LOCALE_COOKIE);
  return result;
}
