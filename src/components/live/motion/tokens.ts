// Live's motion, as numbers for `motion` (owner decision, stage 4: expressive, never at rest). The
// source of truth is the generated Live tokens (../tokens.generated.css: --live-motion-* and
// --live-ease-*, which CSS and Tailwind read directly and which drop to 0ms under reduced motion);
// these mirror them for JS animations, and tokens.test.ts keeps the two in step.
//
// What moves: modules enter staggered in reading order when the canvas first draws; a module that
// changes place glides there; the module Jaina just added enters with a brief violet glow; hover
// brings up a soft surface. What never moves: anything at rest, a background refresh (same module,
// new data), and everything under prefers-reduced-motion.

/** Seconds, mirroring --live-motion-*. */
export const LIVE_DURATION = {
  /** --live-motion-enter: a module or a surface arriving. */
  enter: 0.22,
  /** --live-motion-glide: a module moving to a new place. */
  glide: 0.32,
  /** --live-motion-emphasis: a moment that asks to be seen (the latest answer arriving). */
  emphasis: 0.48,
  /** --live-motion-draw: a chart drawing in (the forms' own draw reads this). */
  draw: 0.9,
} as const;

/** Cubic-bezier control points, mirroring --live-ease-*. */
export const LIVE_EASE = {
  enter: [0.2, 0.8, 0.2, 1],
  glide: [0.4, 0, 0.2, 1],
  emphasis: [0.3, 1.3, 0.5, 1],
  draw: [0.65, 0, 0.35, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>;

/** Seconds between two modules entering, in reading order; capped so a long canvas is not slow. */
export const LIVE_STAGGER = { step: 0.045, maxSteps: 12 } as const;

/** How far (px) a module rises while it enters. */
export const LIVE_ENTER_RISE = 12;

/** How long the latest answer's violet glow stays before it fades (seconds): lit, then gone. */
export const LIVE_GLOW = { hold: LIVE_DURATION.emphasis, fade: LIVE_DURATION.emphasis * 2.5 };

/** The delay before the module at this reading position enters. */
export function enterDelay(index: number): number {
  return Math.min(Math.max(0, index), LIVE_STAGGER.maxSteps) * LIVE_STAGGER.step;
}
