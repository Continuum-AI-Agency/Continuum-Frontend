// One same-origin report per unreachable episode, so the team learns a customer's browser cannot
// reach the Backend without waiting for them to write in. Same origin on purpose: the Backend host
// is exactly what this browser cannot reach.
//
// The body is the episode's path, status and kind, nothing else: the route identifies the caller
// from its own session cookie, so no token ever needs to travel in the payload.

import { z } from 'zod';
import {
  API_REACH_FAILURE_KINDS,
  type ApiReachabilityStore,
  type ApiReachEpisode,
  apiReachability,
  stripQuery,
} from './store';

export const API_REACH_BEACON_PATH = '/api/telemetry/api-reachability';

/** At most one beacon a minute per user: the route's limit. */
export const API_REACH_BEACON_MIN_INTERVAL_MS = 60_000;
/** The page waits a little longer than the route's window, so network jitter between two beacons
 *  cannot land the second inside the route's minute and be refused. */
const CLIENT_MIN_INTERVAL_MS = API_REACH_BEACON_MIN_INTERVAL_MS + 2_000;

/** Strict: an unknown key is refused, so nothing rides along with the three fields. */
export const apiReachBeaconBodySchema = z
  .object({
    path: z
      .string()
      .min(1)
      .max(512)
      .refine((path) => path.startsWith('/'), 'path must be a Backend path')
      .transform(stripQuery),
    status: z.number().int().min(100).max(599).nullable(),
    kind: z.enum(API_REACH_FAILURE_KINDS),
  })
  .strict();

export type ApiReachBeaconBody = z.infer<typeof apiReachBeaconBodySchema>;

export function beaconBodyFor(episode: ApiReachEpisode): ApiReachBeaconBody {
  return { path: stripQuery(episode.path), status: episode.status, kind: episode.kind };
}

export type BeaconSend = (url: string, init: RequestInit) => Promise<unknown>;

const sendSameOrigin: BeaconSend = (url, init) => fetch(url, init);

export type ApiReachBeaconOptions = {
  store?: ApiReachabilityStore;
  send?: BeaconSend;
  now?: () => number;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
  minIntervalMs?: number;
};

export type ApiReachBeacon = {
  /** Starts reporting episodes; returns the stop. Sends for an episode already open at start. */
  start(): () => void;
};

export function createApiReachBeacon(options: ApiReachBeaconOptions = {}): ApiReachBeacon {
  const store = options.store ?? apiReachability;
  const send = options.send ?? sendSameOrigin;
  const now = options.now ?? Date.now;
  const setTimer = options.setTimer ?? ((run, ms) => setTimeout(run, ms));
  const clearTimer =
    options.clearTimer ?? ((timer) => clearTimeout(timer as ReturnType<typeof setTimeout>));
  const minIntervalMs = options.minIntervalMs ?? CLIENT_MIN_INTERVAL_MS;
  // Kept across stop/start so a remount (React's dev double effect, a layout re-render) never
  // sends the same episode twice or resets the one-a-minute budget.
  const sentEpisodeIds = new Set<number>();
  let lastSentAt = Number.NEGATIVE_INFINITY;
  let deferred: unknown = null;

  const deliver = (episode: ApiReachEpisode) => {
    const init: RequestInit = {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(beaconBodyFor(episode)),
    };
    // Through a promise so a synchronous throw (no fetch at all) is caught the same way.
    Promise.resolve()
      .then(() => send(API_REACH_BEACON_PATH, init))
      .catch((error: unknown) => {
        console.warn('[api-reach] beacon not delivered', error);
      });
  };

  /** Re-checks once the budget allows: an episode the limit held back is still reported if it
   *  is still open then. A block that outlasts the minute is the case this beacon exists for. */
  const deferUntilBudget = (wait: number) => {
    if (deferred !== null) return;
    deferred = setTimer(() => {
      deferred = null;
      const open = store.current();
      if (open) reportEpisode(open);
    }, wait);
  };

  const reportEpisode = (episode: ApiReachEpisode) => {
    if (sentEpisodeIds.has(episode.id)) return;
    const wait = lastSentAt + minIntervalMs - now();
    if (wait > 0) {
      deferUntilBudget(wait);
      return;
    }
    sentEpisodeIds.add(episode.id);
    lastSentAt = now();
    deliver(episode);
  };

  return {
    start() {
      const open = store.current();
      if (open) reportEpisode(open);
      const unsubscribe = store.onEpisodeStart(reportEpisode);
      return () => {
        unsubscribe();
        if (deferred !== null) clearTimer(deferred);
        deferred = null;
      };
    },
  };
}

export const apiReachBeacon = createApiReachBeacon();
