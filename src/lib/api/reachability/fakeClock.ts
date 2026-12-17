// A deterministic clock and timer queue for the reachability store and beacon, shared by their
// unit tests and api-reachability.bench.ts so timing rules are checked without real waits.

export type FakeClock = {
  now: () => number;
  setTimer: (run: () => void, ms: number) => unknown;
  clearTimer: (timer: unknown) => void;
  /** Moves time forward, running every timer that falls due, in due order. */
  advance: (ms: number) => void;
  pending: () => number;
};

export function createFakeClock(start = 0): FakeClock {
  let at = start;
  let nextHandle = 1;
  const timers = new Map<number, { due: number; run: () => void }>();
  return {
    now: () => at,
    setTimer(run, ms) {
      const handle = nextHandle++;
      timers.set(handle, { due: at + ms, run });
      return handle;
    },
    clearTimer(timer) {
      timers.delete(timer as number);
    },
    advance(ms) {
      const target = at + ms;
      for (;;) {
        let next: [number, { due: number; run: () => void }] | null = null;
        for (const entry of timers) {
          if (entry[1].due <= target && (!next || entry[1].due < next[1].due)) next = entry;
        }
        if (!next) break;
        timers.delete(next[0]);
        at = next[1].due;
        next[1].run();
      }
      at = target;
    },
    pending: () => timers.size,
  };
}
