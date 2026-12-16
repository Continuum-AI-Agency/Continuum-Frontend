// Which language a Live page reads in (owner decision 2026-12-11): English, unless the reader chose
// Spanish — with the toggle in the Live header (it sets LIVE_LOCALE_COOKIE and the account's own
// language, so the whole page follows), or earlier as their account language. Portuguese and
// anything else read in English: Live writes English and Spanish only.

import type { LiveLocale } from '@continuum/contracts';

export const LIVE_LOCALE_COOKIE = 'LIVE_LOCALE';

const isLiveLocale = (value: unknown): value is LiveLocale => value === 'es' || value === 'en';

export function liveLocaleOfChoice(choice: { cookie?: unknown; account?: unknown }): LiveLocale {
  if (isLiveLocale(choice.cookie)) return choice.cookie;
  return choice.account === 'es' ? 'es' : 'en';
}
