// The classification half of ../reachability.ts. That module only fans out what request() saw;
// this one decides when those reports add up to "Continuum can't be reached from this browser"
// (or "is having trouble"), and when they stop doing so. The app-shell notice and the telemetry
// beacon both read it.
//
// The banner is global, so it must not cry wolf: one endpoint's own 500, or a business 429
// ("busy", "at capacity") while every other call succeeds, is that surface's error to show, not
// the shell's. Only signals that the host itself is out of reach open an episode at once.

import { type ApiReachReport, onApiReach } from '@/lib/api/reachability';

/** Why the Backend counts as unreachable from this browser. */
export type ApiReachFailureKind =
  | 'network'
  | 'timeout'
  | 'edge_block'
  | 'rate_limited'
  | 'server_error';

export const API_REACH_FAILURE_KINDS = [
  'network',
  'timeout',
  'edge_block',
  'rate_limited',
  'server_error',
] as const satisfies readonly ApiReachFailureKind[];

/** Kinds where this browser cannot get to the host at all, so the person's own network, VPN or
 *  firewall is worth checking. The other kinds are the Backend answering badly. */
export function isUnreachableKind(kind: ApiReachFailureKind): boolean {
  return kind === 'network' || kind === 'timeout' || kind === 'edge_block';
}

export type ApiReachVerdict =
  | { verdict: 'reached' }
  | { verdict: 'failed'; kind: ApiReachFailureKind }
  /** An answer from the Backend itself that says nothing about reachability (a 401, a JSON 403,
   *  a 404, a 422): the browser got through, and whatever was wrong is the caller's to show. */
  | { verdict: 'neutral' };

const isJsonContent = (contentType: string | null): boolean =>
  contentType !== null && /\bjson\b/i.test(contentType);

/**
 * The Backend answers every route in JSON. A 403 or 503 that is NOT JSON came from something in
 * front of it (Cloudflare's block page is HTML), which is the incident this module exists for.
 */
export function classifyApiReach(report: ApiReachReport): ApiReachVerdict {
  if (report.outcome !== 'response') return { verdict: 'failed', kind: report.outcome };
  const { status, contentType } = report;
  if (status >= 200 && status < 300) return { verdict: 'reached' };
  if (status === 429) return { verdict: 'failed', kind: 'rate_limited' };
  if ((status === 403 || status === 503) && !isJsonContent(contentType)) {
    return { verdict: 'failed', kind: 'edge_block' };
  }
  if (status >= 500) return { verdict: 'failed', kind: 'server_error' };
  return { verdict: 'neutral' };
}

/** One stretch of time in which the Backend could not be reached. */
export type ApiReachEpisode = {
  /** Distinct per episode in this page's life, so a dismissal or a beacon is tied to one. A
   *  relapse soon after recovery resumes the same id (see RELAPSE_WINDOW_MS). */
  id: number;
  kind: ApiReachFailureKind;
  /** The path that failed first, without its query string. */
  path: string;
  /** The HTTP status, or null for a network failure or timeout. */
  status: number | null;
  startedAt: number;
};

/** A network failure or timeout opens an episode only when no response at all (any status)
 *  arrives within this window: one dropped connection is not a blocked host. */
export const NETWORK_FAILURE_GRACE_MS = 2_000;
/** Backend-side failures (5xx, 429) open an episode only when this many arrive, across at least
 *  PERSISTENT_FAILURE_MIN_PATHS distinct paths, inside PERSISTENT_FAILURE_WINDOW_MS, with no
 *  success in between. One endpoint failing on its own never reaches it. */
export const PERSISTENT_FAILURE_COUNT = 3;
export const PERSISTENT_FAILURE_MIN_PATHS = 2;
export const PERSISTENT_FAILURE_WINDOW_MS = 30_000;
/** A failure this soon after an episode closed resumes that episode (same id, so a dismissal and
 *  the beacon hold) instead of starting a new one. */
export const RELAPSE_WINDOW_MS = 60_000;
/** A resumed episode has already flapped once, so it closes only after a success followed by
 *  this long with no failure, rather than on every success. */
export const RELAPSED_CLEAR_QUIET_MS = 15_000;

type Timer = unknown;

export type ApiReachabilityStoreOptions = {
  now?: () => number;
  setTimer?: (run: () => void, ms: number) => Timer;
  clearTimer?: (timer: Timer) => void;
};

export type ApiReachabilityStore = {
  report(report: ApiReachReport): void;
  /** The open episode, or null while the Backend is reachable. The same object until it changes,
   *  so it backs useSyncExternalStore directly. */
  current(): ApiReachEpisode | null;
  subscribe(onChange: () => void): () => void;
  /** Called once per episode id, when it first opens: the beacon's trigger. */
  onEpisodeStart(listener: (episode: ApiReachEpisode) => void): () => void;
};

export function stripQuery(path: string): string {
  const cut = path.search(/[?#]/);
  return cut === -1 ? path : path.slice(0, cut);
}

export function createApiReachabilityStore(
  options: ApiReachabilityStoreOptions = {},
): ApiReachabilityStore {
  const now = options.now ?? Date.now;
  const setTimer = options.setTimer ?? ((run, ms) => setTimeout(run, ms));
  const clearTimer =
    options.clearTimer ?? ((timer) => clearTimeout(timer as ReturnType<typeof setTimeout>));

  let episode: ApiReachEpisode | null = null;
  /** Whether the open episode is a resumed one (it already closed once and came back). */
  let relapsed = false;
  let lastClosed: { episode: ApiReachEpisode; at: number } | null = null;
  let nextId = 1;
  let pendingUnanswered: Timer | null = null;
  let pendingClose: Timer | null = null;
  /** Backend-side failures since the last success, oldest first. */
  let recentServerFailures: Array<{ at: number; path: string }> = [];
  const changeListeners = new Set<() => void>();
  const startListeners = new Set<(episode: ApiReachEpisode) => void>();

  const notify = <T>(listeners: Set<(value: T) => void>, value: T) => {
    for (const listener of listeners) {
      try {
        listener(value);
      } catch (error) {
        // Reachability is decoration: a listener fault must never reach the request it observes.
        console.warn('[api-reach] listener failed', error);
      }
    }
  };

  const cancel = (timer: Timer | null): null => {
    if (timer !== null) clearTimer(timer);
    return null;
  };

  const open = (kind: ApiReachFailureKind, path: string, status: number | null) => {
    if (episode) return;
    const at = now();
    if (lastClosed && at - lastClosed.at < RELAPSE_WINDOW_MS) {
      episode = { ...lastClosed.episode, kind, path: stripQuery(path), status };
      relapsed = true;
      lastClosed = null;
      notify(changeListeners, undefined);
      return;
    }
    episode = { id: nextId++, kind, path: stripQuery(path), status, startedAt: at };
    relapsed = false;
    lastClosed = null;
    notify(changeListeners, undefined);
    notify(startListeners, episode);
  };

  const close = () => {
    pendingClose = cancel(pendingClose);
    if (!episode) return;
    lastClosed = { episode, at: now() };
    episode = null;
    relapsed = false;
    notify(changeListeners, undefined);
  };

  const persistentServerFailure = (path: string): boolean => {
    const at = now();
    recentServerFailures = recentServerFailures.filter(
      (failure) => at - failure.at < PERSISTENT_FAILURE_WINDOW_MS,
    );
    recentServerFailures.push({ at, path: stripQuery(path) });
    const paths = new Set(recentServerFailures.map((failure) => failure.path));
    return (
      recentServerFailures.length >= PERSISTENT_FAILURE_COUNT &&
      paths.size >= PERSISTENT_FAILURE_MIN_PATHS
    );
  };

  return {
    report(report) {
      const result = classifyApiReach(report);
      // Any answer at all, a 401 or a 404 included, proves the host is reachable.
      if (report.outcome === 'response') pendingUnanswered = cancel(pendingUnanswered);

      if (result.verdict === 'neutral') return;
      if (result.verdict === 'reached') {
        recentServerFailures = [];
        if (!episode) return;
        if (!relapsed) {
          close();
          return;
        }
        if (pendingClose === null) {
          pendingClose = setTimer(() => {
            pendingClose = null;
            close();
          }, RELAPSED_CLEAR_QUIET_MS);
        }
        return;
      }

      pendingClose = cancel(pendingClose);
      if (episode) return;
      const { kind } = result;
      if (kind === 'network' || kind === 'timeout') {
        if (pendingUnanswered !== null) return;
        pendingUnanswered = setTimer(() => {
          pendingUnanswered = null;
          open(kind, report.path, null);
        }, NETWORK_FAILURE_GRACE_MS);
        return;
      }
      const status = report.outcome === 'response' ? report.status : null;
      if (kind === 'edge_block') {
        open(kind, report.path, status);
        return;
      }
      if (persistentServerFailure(report.path)) {
        recentServerFailures = [];
        open(kind, report.path, status);
      }
    },
    current: () => episode,
    subscribe(onChange) {
      changeListeners.add(onChange);
      return () => {
        changeListeners.delete(onChange);
      };
    },
    onEpisodeStart(listener) {
      startListeners.add(listener);
      return () => {
        startListeners.delete(listener);
      };
    },
  };
}

/** This page's one store, fed by every request() through onApiReach. Only the browser tracks
 *  reachability: on the server this module is shared by every request, so a failure there would
 *  surface in another user's render. */
export const apiReachability = createApiReachabilityStore();

if (typeof window !== 'undefined') {
  onApiReach((report) => apiReachability.report(report));
}
