// Whether this browser can reach the Backend at all. request() (./http.ts) reports every
// response and every network failure here, and the app-shell notice subscribes. A customer whose
// browser was blocked at the edge saw an empty Planner and a "no accounts" composer with no hint
// why; this is the one place that sees every Backend call, so it is where that hint starts.

export type ApiReachReport =
  | { path: string; outcome: 'network' | 'timeout' }
  | { path: string; outcome: 'response'; status: number; contentType: string | null };

type Listener = (report: ApiReachReport) => void;

const listeners = new Set<Listener>();

export function reportApiReach(report: ApiReachReport): void {
  for (const listener of listeners) {
    try {
      listener(report);
    } catch (error) {
      // Reachability is decoration: a listener fault must never fail the request it observes.
      console.warn('[api-reach] listener failed', error);
    }
  }
}

export function onApiReach(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
