// The language every Live request names: the reader's Live language (lib/live/liveLocale.ts), for
// what a route answers itself (the chat, an error). The Backend never writes or serves a module in
// it: every board is in the brand's language (owner, 2026-12-16). Left alone, a browser sends its
// own Accept-Language, which may not be the language the page is in.
//
// One Live page is on screen at a time, for one brand, so the language is held here while it is
// mounted (LiveLocaleProvider registers it) and the HTTP client adds it to every /api/live call —
// including the calls each Live feature builds on its own. A call that names `?locale` itself
// keeps it: the Backend reads the explicit one first.

import type { LiveLocale } from '@continuum/contracts';

const LIVE_PATH = /^\/?api\/live(?:\/|\?|$)/;

let current: LiveLocale | null = null;

export function setLiveRequestLocale(locale: LiveLocale | null): void {
  current = locale;
}

export function liveRequestLocale(): LiveLocale | null {
  return current;
}

/** The header a request to `path` carries: Live's language on a Live route, nothing elsewhere. */
export function liveLocaleHeaders(path: string): Record<string, string> {
  return current && LIVE_PATH.test(path) ? { 'Accept-Language': current } : {};
}
