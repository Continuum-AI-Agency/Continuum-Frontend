// Which language a Live page's chrome reads in — the header, menus, the chat (owner decisions
// 2026-12-11 and 2026-12-16): English, unless the reader chose Spanish — with Language in the
// profile menu (it sets LIVE_LOCALE_COOKIE and the account's own language, so the app around Live
// follows too), or earlier as their account language. Portuguese and anything else read in
// English: Live writes English and Spanish only. The canvas never follows it: every board reads
// in the brand account's language (readerLocale.server.ts readLiveCanvasLocale).

import type { LiveLocale } from '@continuum/contracts';

export const LIVE_LOCALE_COOKIE = 'LIVE_LOCALE';

const isLiveLocale = (value: unknown): value is LiveLocale => value === 'es' || value === 'en';

export function liveLocaleOfChoice(choice: { cookie?: unknown; account?: unknown }): LiveLocale {
  if (isLiveLocale(choice.cookie)) return choice.cookie;
  return choice.account === 'es' ? 'es' : 'en';
}
