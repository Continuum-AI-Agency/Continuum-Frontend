// The language every Live request asks the Backend to answer in: the BRAND's, not the reader's
// (owner decision 2026-12-07). The Backend reads `?locale` or `Accept-Language` (localeOf in
// Continuum-Backend/App/live/routes.ts) and writes module titles, reasons, seeded canvases and its
// reads in it. Left alone, a browser sends the reader's own Accept-Language, so an English account
// on a Spanish brand got English titles on a Spanish canvas.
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
