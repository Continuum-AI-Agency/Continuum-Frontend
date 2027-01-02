// Which language a Live page's chrome reads in — the header, menus, the chat: the reader's one
// language, the same the rest of the app reads (routing.ts resolveUiLocale; owner, 2027-01-01):
// the account's choice, saved by every Language control, then this browser's. Portuguese and
// anything else read in English: Live writes English and Spanish only. The canvas never follows
// it: every board reads in the brand account's language (readerLocale.server.ts
// readLiveCanvasLocale).

import type { LiveLocale } from '@continuum/contracts';
import type { UiLocale } from '@/i18n/config';

/** Live's cookie from before one source; only the proxy reads it now, to fold it in and clear it. */
export { liveLocaleCookieName as LIVE_LOCALE_COOKIE } from '@/i18n/config';

export function liveLocaleOfUiLocale(locale: UiLocale): LiveLocale {
  return locale === 'es' ? 'es' : 'en';
}
