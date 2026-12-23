// The Live vitals reporter: one per document. A Live *visit* starts when Live mounts and ends when
// it unmounts; metrics belong to the open visit and leave in batches (batcher.ts) by beacon.
// Everything is sampled (100% while Live is in beta) and nothing here blocks rendering: web-vitals
// loads after the page is idle, and the beacon is fire-and-forget.
//
// A beacon cannot set an Authorization header, so the batch carries the bearer itself and goes
// as text/plain (CORS-safelisted, so no preflight a beacon could not wait for).

import { getApiBaseUrl } from '@/lib/api/config';
import { afterLoadIdle } from '@/lib/observability/afterLoadIdle';
import { createVitalsBatcher } from './batcher';
import { canvasReadyRating, liveResponseRating, navigationKindOf } from './navigation';
import {
  LIVE_VITALS_PATH,
  type LiveNavigationKind,
  type LiveVital,
  type LiveVitalsBatch,
} from './types';

/** Every Live visit reports while Live is in beta. */
export const LIVE_VITALS_SAMPLE_RATE = 1;

export const LIVE_CANVAS_READY_MARK = 'live-canvas-ready';

type Visit = {
  navigation: LiveNavigationKind;
  /** performance.now() the visit's timings count from: 0 on a page load, the mount on a soft one. */
  startMs: number;
  sampled: boolean;
  readyReported: boolean;
  moduleCount: number | null;
  /** How many canvases the visit has shown (its first is `live-canvas-ready`, later ones switches). */
  canvasViews: number;
  /** A canvas opened after the first, waiting for its modules: `live-tab-switch-ready`. */
  switching: { startMs: number; family: 'now' | 'saved' } | null;
};

let visit: Visit | null = null;
let visitsThisDocument = 0;
let brandId: string | null = null;
let accessToken: string | null = null;
let page = '/';
let vitalsListening = false;

function send(batch: LiveVitalsBatch): boolean {
  const url = `${getApiBaseUrl()}${LIVE_VITALS_PATH}`;
  const body = JSON.stringify(batch);
  if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    if (navigator.sendBeacon(url, new Blob([body], { type: 'text/plain;charset=UTF-8' })))
      return true;
  }
  // No beacon (or its queue is full): a keepalive fetch survives the page going away too.
  // Speed samples are best-effort; a failed one is dropped, never retried or surfaced.
  fetch(url, {
    method: 'POST',
    body,
    keepalive: true,
    credentials: 'omit',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
  }).catch(() => undefined);
  return true;
}

const batcher = createVitalsBatcher({
  send,
  context: () =>
    visit && brandId && accessToken
      ? {
          brandId,
          accessToken,
          navigation: visit.navigation,
          page,
          moduleCount: visit.moduleCount,
        }
      : null,
});

function landingPath(): string | null {
  const entry = performance.getEntriesByType('navigation')[0];
  if (!entry) return null;
  try {
    return new URL(entry.name).pathname;
  } catch {
    // An unparsable entry name gives no landing evidence; the visit then reads as soft.
    return null;
  }
}

/** Starts the visit if none is open (idempotent: the canvas hook and the shell both call it). */
export function ensureLiveVisit(): void {
  if (visit || typeof window === 'undefined') return;
  const navigation = navigationKindOf({
    landingPath: landingPath(),
    currentPath: window.location.pathname,
    earlierVisits: visitsThisDocument,
    resources: performance.getEntriesByType('resource') as PerformanceResourceTiming[],
  });
  visitsThisDocument += 1;
  visit = {
    navigation,
    startMs: navigation === 'soft' ? performance.now() : 0,
    sampled: Math.random() < LIVE_VITALS_SAMPLE_RATE,
    readyReported: false,
    moduleCount: null,
    canvasViews: 0,
    switching: null,
  };
}

/** Sends what the visit holds and closes it; a canvas still loading is sent as not settled. */
export function endLiveVisit(): void {
  if (!visit) return;
  closeUnsettledTimings();
  batcher.flush();
  batcher.clear();
  visit = null;
}

export function setLiveVitalsIdentity(next: { brandId: string; page: string }): void {
  brandId = next.brandId;
  page = next.page;
}

export function setLiveVitalsToken(token: string | null): void {
  accessToken = token;
}

export function flushLiveVitals(): void {
  batcher.flush();
}

/** The page is going away: what is still loading is recorded as waited-for, then sent. */
export function flushLiveVitalsOnLeave(): void {
  closeUnsettledTimings();
  batcher.flush();
}

function record(metric: LiveVital): void {
  if (!visit?.sampled) return;
  batcher.add(metric);
}

/** Is a Live visit open? Chat timings belong to Live only (chatTiming.ts). */
export function liveVisitOpen(): boolean {
  return visit !== null;
}

/** Records one Live speed timing (chat first content / complete) on the open visit. */
export function recordLiveTiming(timing: {
  name: 'live-chat-first-content' | 'live-chat-complete';
  value: number;
  family: string;
  settled: boolean;
}): void {
  const value = Math.max(0, Math.round(timing.value));
  record({ ...timing, value, rating: liveResponseRating(value) });
}

/**
 * A canvas the person left before it was ready: its wait so far, not settled. Every canvas open
 * then has a row, the ones that never finished included (the profile of 2026-12-20 could not see
 * them).
 */
function closeUnsettledTimings(): void {
  if (!visit) return;
  const now = performance.now();
  if (visit.canvasViews > 0 && !visit.readyReported) {
    visit.readyReported = true;
    const value = Math.max(0, Math.round(now - visit.startMs));
    record({ name: 'live-canvas-ready', value, rating: canvasReadyRating(value), settled: false });
  }
  if (visit.switching) {
    const value = Math.max(0, Math.round(now - visit.switching.startMs));
    record({
      name: 'live-tab-switch-ready',
      value,
      rating: liveResponseRating(value),
      family: visit.switching.family,
      settled: false,
    });
    visit.switching = null;
  }
}

/**
 * The canvas `target` (`now` or a saved canvas id) is now the one on screen: on mount and on every
 * change. The visit's first canvas is timed by `live-canvas-ready`; every later one (a saved tab,
 * back to Now, back from another Live tab) starts a `live-tab-switch-ready`. Returns the view's
 * sequence number, so the canvas hook knows which open it is waiting for.
 */
export function noteCanvasShown(target: string): number {
  if (!visit) return 0;
  // The same canvas let go and shown again in one task is a remount (React's dev double-invoke),
  // not a switch.
  if (released === target) {
    released = null;
    return visit.canvasViews;
  }
  visit.canvasViews += 1;
  if (visit.canvasViews === 1) return visit.canvasViews;
  closeUnsettledTimings();
  visit.switching = { startMs: performance.now(), family: target === 'now' ? 'now' : 'saved' };
  return visit.canvasViews;
}

let released: string | null = null;

/** The canvas `target` left the screen (the hook's cleanup); a same-task re-show is no switch. */
export function releaseCanvasShown(target: string): void {
  released = target;
  queueMicrotask(() => {
    if (released === target) released = null;
  });
}

/** Is the open visit waiting for a switched-to canvas? */
export function tabSwitchPending(): boolean {
  return visit?.switching != null;
}

/** Records `live-tab-switch-ready` for the canvas switched to, as of now (after it painted). */
export function reportTabSwitchReady(): void {
  if (!visit?.switching) return;
  const value = Math.max(0, Math.round(performance.now() - visit.switching.startMs));
  record({
    name: 'live-tab-switch-ready',
    value,
    rating: liveResponseRating(value),
    family: visit.switching.family,
    settled: true,
  });
  visit.switching = null;
}

/** Has the open visit already reported its canvas-ready mark (or is there no visit to report)? */
export function canvasReadyPending(): boolean {
  return visit !== null && !visit.readyReported;
}

/** Records `live-canvas-ready` once per visit, as of now (call it after the canvas painted). */
export function reportCanvasReady(moduleCount: number): void {
  if (!visit || visit.readyReported) return;
  visit.readyReported = true;
  visit.moduleCount = moduleCount;
  const value = Math.max(0, Math.round(performance.now() - visit.startMs));
  try {
    performance.mark(LIVE_CANVAS_READY_MARK, { detail: { moduleCount } });
  } catch {
    // performance.mark with options is missing in old browsers; the metric is still recorded.
  }
  record({ name: 'live-canvas-ready', value, rating: canvasReadyRating(value) });
}

/** Page-load metrics belong to the page the document loaded on, so a soft visit skips them. */
const PAGE_LOAD_METRICS = new Set(['LCP', 'FCP', 'TTFB', 'CLS']);

/** Subscribes to the Core Web Vitals once per document, after the page is idle. */
export function listenToWebVitals(): void {
  if (vitalsListening || typeof window === 'undefined') return;
  vitalsListening = true;
  afterLoadIdle(() => {
    void import('web-vitals').then(({ onCLS, onFCP, onINP, onLCP, onTTFB }) => {
      const take = (metric: {
        name: 'CLS' | 'FCP' | 'INP' | 'LCP' | 'TTFB';
        value: number;
        rating: LiveVital['rating'];
      }) => {
        if (!visit) return;
        if (visit.navigation === 'soft' && PAGE_LOAD_METRICS.has(metric.name)) return;
        record({
          name: metric.name,
          // CLS is a unitless score; the rest are milliseconds.
          value: metric.name === 'CLS' ? Number(metric.value.toFixed(4)) : Math.round(metric.value),
          rating: metric.rating,
        });
      };
      onLCP(take);
      onINP(take);
      onCLS(take);
      onFCP(take);
      onTTFB(take);
    });
  });
}
