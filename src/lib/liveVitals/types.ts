// What the Live page reports to POST /api/live/vitals: one batch of real-user speed metrics from
// one Live visit. Mirrors the Backend's liveVitalsBatchSchema (App/live/vitals/schema.ts).
// TODO(contracts): move this shape into packages/contracts (src/live/vitals.ts) and import it on
// both sides; it was built in a lane that did not own contracts.

export const LIVE_VITALS_PATH = '/api/live/vitals';

export type LiveVitalName = 'LCP' | 'INP' | 'CLS' | 'TTFB' | 'FCP' | 'live-canvas-ready';
export type LiveVitalRating = 'good' | 'needs-improvement' | 'poor';

/**
 * How the visit loaded. `first`: the app's static assets came over the network; `cached`: from
 * the browser cache; `soft`: a client-side navigation into Live, where the page-load metrics
 * (LCP, FCP, TTFB, CLS) belong to another page and are not reported.
 */
export type LiveNavigationKind = 'first' | 'cached' | 'soft';

export type LiveVital = { name: LiveVitalName; value: number; rating: LiveVitalRating };

/** Who and where a batch is from; null while the visit cannot send yet (no brand or token). */
export type LiveVitalsContext = {
  brandId: string;
  accessToken: string;
  navigation: LiveNavigationKind;
  page: string;
  moduleCount: number | null;
};

export type LiveVitalsBatch = {
  brandId: string;
  accessToken: string;
  navigation: LiveNavigationKind;
  page: string;
  moduleCount: number | null;
  metrics: LiveVital[];
};
