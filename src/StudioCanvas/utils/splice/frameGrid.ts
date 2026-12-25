// The output frame grid. Frame n is shown at n / fps, and a stretch of the timeline owns the
// ticks in [start, end). Every seam is one shared number, so neighbouring stretches can neither
// both draw a tick nor leave one undrawn, whatever the clip lengths are.

/** Slack, in ticks, for times the Backend stores with six decimals (10/3 s as 3.333333). */
const TICK_TOLERANCE = 1e-3;

/**
 * A run of output ticks and the local clock at the first of them. `from`..`to` (exclusive) is
 * the part to draw: a snapshot draws one tick of the export's own run, so both compute the
 * same source second to the last bit.
 */
export type TickRun = {
  fps: number;
  first: number;
  from: number;
  to: number;
  /** Seconds into the clip (or the overlap) at `first`. */
  localStartSec: number;
};

// `+ 0` turns the -0 that rounding up a tiny negative gives into a plain 0.
const firstTickFrom = (sec: number, fps: number): number =>
  Math.ceil(sec * fps - TICK_TOLERANCE) + 0;

export const tickSec = (tick: number, fps: number): number => tick / fps;

/** The tick on screen at `sec`. */
export const tickAt = (sec: number, fps: number): number => Math.floor(sec * fps + TICK_TOLERANCE);

/** How early a tick may read a start time and still count as on it. */
export const tickGraceSec = (fps: number): number => TICK_TOLERANCE / fps;

/** Seconds from a run's first tick to `tick`. */
export const stepSec = (run: TickRun, tick: number): number => (tick - run.first) * (1 / run.fps);

export const localSecAt = (run: TickRun, tick: number): number =>
  run.localStartSec + stepSec(run, tick);

/**
 * The ticks of [startSec, endSec). `localAtStartSec` is the local clock at `startSec`; a run
 * that starts on the grid keeps it exactly.
 */
export function ticksWithin(
  startSec: number,
  endSec: number,
  fps: number,
  localAtStartSec = 0,
): TickRun {
  if (!Number.isFinite(fps) || fps <= 0)
    throw new Error('Output frame rate must be finite and positive.');
  const first = firstTickFrom(startSec, fps);
  const leadSec = tickSec(first, fps) - startSec;
  return {
    fps,
    first,
    from: first,
    to: Math.max(first, firstTickFrom(endSec, fps)),
    localStartSec: localAtStartSec + (Math.abs(leadSec) <= tickGraceSec(fps) ? 0 : leadSec),
  };
}
