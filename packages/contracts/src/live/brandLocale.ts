// The language a brand's Live canvas speaks, chrome and modules alike (owner decision 2026-12-07:
// all of Live follows the brand, not the reader's account). `brand_profiles.content_language` is
// free text ("Spanish", "español", "Spanish (Colombia)", "English", mostly null): English when it
// says so, Spanish otherwise — Spanish is the language most brands write in and what Live wrote
// before this rule existed.

import type { LiveLocale } from './catalog';

const ENGLISH = /^\s*(english|ingl[eé]s|en)\b/i;

export function liveLocaleOfContentLanguage(contentLanguage: string | null | undefined): LiveLocale {
  return contentLanguage && ENGLISH.test(contentLanguage) ? 'en' : 'es';
}
