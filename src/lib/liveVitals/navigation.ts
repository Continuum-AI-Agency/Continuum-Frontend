// Classifies how a Live visit loaded, and names the page without ids. Pure: the caller passes
// the navigation entry, the resource entries and the path it read from the browser.

import type { LiveNavigationKind, LiveVitalRating } from './types';

export type ResourceSample = {
  name: string;
  transferSize?: number;
  decodedBodySize?: number;
};

/**
 * Were the app's static assets (`/_next/static/`) served from the browser cache? A cache hit has
 * a body but transferred no bytes. Half or more hits reads as `cached`; anything less, or no
 * evidence at all (a browser without transferSize), reads as `first`, the stricter target.
 */
export function assetsCameFromCache(resources: readonly ResourceSample[]): boolean {
  let total = 0;
  let hits = 0;
  for (const entry of resources) {
    if (!entry.name.includes('/_next/static/')) continue;
    if (typeof entry.transferSize !== 'number' || typeof entry.decodedBodySize !== 'number')
      continue;
    total += 1;
    if (entry.transferSize === 0 && entry.decodedBodySize > 0) hits += 1;
  }
  return total > 0 && hits * 2 >= total;
}

/**
 * `soft` when Live is not the page this document loaded on (a client-side navigation brought the
 * person here, or they left Live and came back); otherwise `cached` or `first` by the assets.
 */
export function navigationKindOf(input: {
  landingPath: string | null;
  currentPath: string;
  earlierVisits: number;
  resources: readonly ResourceSample[];
}): LiveNavigationKind {
  if (input.earlierVisits > 0 || input.landingPath !== input.currentPath) return 'soft';
  return assetsCameFromCache(input.resources) ? 'cached' : 'first';
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A route template safe to store: ids replaced, only path characters kept, at most 200 long. */
export function livePageOf(template: string): string {
  const cleaned = template
    .split('/')
    .map((segment) => (UUID.test(segment) ? '[id]' : segment.replace(/[^A-Za-z0-9_\-[\]]/g, '_')))
    .join('/');
  const page = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  return page.slice(0, 200);
}

/** Live 1.0 targets: visible in 1 s is good; past 2.5 s (the first-visit target) is poor. */
export const CANVAS_READY_GOOD_MS = 1_000;
export const CANVAS_READY_POOR_MS = 2_500;

export function canvasReadyRating(ms: number): LiveVitalRating {
  if (ms <= CANVAS_READY_GOOD_MS) return 'good';
  if (ms <= CANVAS_READY_POOR_MS) return 'needs-improvement';
  return 'poor';
}

/** The owner's rule for every Live response (2026-12-20): ready within 6 s; half of it is good. */
export const LIVE_RESPONSE_BUDGET_MS = 6_000;

export function liveResponseRating(ms: number): LiveVitalRating {
  if (ms <= LIVE_RESPONSE_BUDGET_MS / 2) return 'good';
  if (ms <= LIVE_RESPONSE_BUDGET_MS) return 'needs-improvement';
  return 'poor';
}
