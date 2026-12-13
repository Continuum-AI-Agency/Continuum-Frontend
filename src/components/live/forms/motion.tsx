'use client';

// How a chart moves. Owner rules (2026-12-13): on load lines draw left to right, bars grow and
// donuts sweep to their value; on a change the person made, numbers roll from their previous value
// and bars slide to their new place; on hover the pointed series lights and the rest dim. Nothing
// moves at rest, a background refresh never animates, and prefers-reduced-motion turns it all off.
//
// Durations and curves are the Live motion tokens (../motion/tokens.ts, mirroring --live-motion-*
// and --live-ease-*): a chart draws with `draw`, a value moves with `glide`, a hover with `enter`.
//
// Two gates decide whether something moves:
// - Entrance: a chart plays its entrance the first time its key (module + form) is drawn on this
//   page. A module that re-reads and draws again (a background refresh) is not new: it snaps.
// - Change: a value that changes within INTENT_MS of the person's own pointer or key press moved
//   because of them and animates; any other change is a refresh and snaps.

import { motion, useReducedMotion } from 'motion/react';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { LIVE_DURATION, LIVE_EASE, LIVE_STAGGER } from '../motion/tokens';

/** The chart moves, each on its Live motion token. */
export const duration = {
  /** A hover dims or lights a series. */
  hover: LIVE_DURATION.enter,
  /** A value slides or rolls to its new place. */
  change: LIVE_DURATION.glide,
  /** A line draws across its chart. */
  draw: LIVE_DURATION.draw,
  /** A bar grows from its base. */
  grow: LIVE_DURATION.emphasis,
  /** A donut sweeps to its value. */
  sweep: LIVE_DURATION.draw,
} as const;

type Curve = [number, number, number, number];

export const easing = {
  /** Decelerates into place: entrances and changes. */
  out: [...LIVE_EASE.glide] as Curve,
  /** Draws calm at both ends: lines and sweeps. */
  inOut: [...LIVE_EASE.draw] as Curve,
  /** Grows with the entrance curve. */
  enter: [...LIVE_EASE.enter] as Curve,
} as const;

/** Delay between two bars of one chart growing, in seconds; capped so a long list still lands fast. */
export const STAGGER = LIVE_STAGGER.step;
const MAX_STAGGER = LIVE_STAGGER.step * LIVE_STAGGER.maxSteps;

export function staggerOf(index: number): number {
  return Math.min(index * STAGGER, MAX_STAGGER);
}

// --- intent --------------------------------------------------------------------------------------

const INTENT_MS = 1500;
let lastIntent = Number.NEGATIVE_INFINITY;
let listening = false;

function listenForIntent(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  const mark = () => {
    lastIntent = performance.now();
  };
  window.addEventListener('pointerdown', mark, { capture: true, passive: true });
  window.addEventListener('keydown', mark, { capture: true, passive: true });
  window.addEventListener('input', mark, { capture: true, passive: true });
}

/** True when the person acted a moment ago: what changes now changes because of them. */
export function changeIsIntended(now = typeof performance === 'undefined' ? 0 : performance.now()) {
  return now - lastIntent < INTENT_MS;
}

/** Marks an intent by hand (a test, or a control that changes values without a pointer). */
export function markIntent(now = typeof performance === 'undefined' ? 0 : performance.now()) {
  lastIntent = now;
}

// --- entrance ------------------------------------------------------------------------------------

/** Keys of the charts already drawn on this page: drawing one again is a refresh, not a load. */
const drawn = new Set<string>();

const ChartKeyContext = createContext<string | null>(null);

/** Names the chart below it (module id and form) so a redraw of the same chart does not replay. */
export function ChartMotionKey({ value, children }: { value: string; children: ReactNode }) {
  return <ChartKeyContext.Provider value={value}>{children}</ChartKeyContext.Provider>;
}

/** Whether this chart plays its entrance: once per chart key per page, never with reduced motion. */
export function useEntrance(): boolean {
  const reduce = useReducedMotion();
  const key = useContext(ChartKeyContext);
  // Decided on the first render and held: a chart that plays its entrance plays all of it.
  const [enter] = useState(() => {
    if (key === null) return true;
    if (drawn.has(key)) return false;
    return true;
  });
  useEffect(() => {
    listenForIntent();
    if (key !== null) drawn.add(key);
  }, [key]);
  return enter && reduce !== true;
}

/** The transition a changed value takes: animated when the person caused it, a snap otherwise. */
export function useChangeTransition(): () => {
  duration: number;
  ease: [number, number, number, number];
} {
  const reduce = useReducedMotion();
  useEffect(listenForIntent, []);
  return () =>
    reduce !== true && changeIsIntended()
      ? { duration: duration.change, ease: easing.out }
      : { duration: 0, ease: easing.out };
}

/** Forget what was drawn (tests). */
export function resetChartMotion(): void {
  drawn.clear();
  lastIntent = Number.NEGATIVE_INFINITY;
}

// --- the moves -----------------------------------------------------------------------------------

/** Lines that draw from left to right on load: a clip that opens across the drawing. */
export function DrawIn({ children }: { children: ReactNode }) {
  const enter = useEntrance();
  const [done, setDone] = useState(!enter);
  if (done) return <g>{children}</g>;
  return (
    <motion.g
      animate={{ clipPath: 'inset(-20% -2% -20% 0%)' }}
      data-form-motion="draw"
      initial={{ clipPath: 'inset(-20% 100% -20% 0%)' }}
      onAnimationComplete={() => setDone(true)}
      transition={{ duration: duration.draw, ease: easing.inOut }}
    >
      {children}
    </motion.g>
  );
}

/** What follows a drawn line (a projection): fades in once the line has drawn, on load only. */
export function FadeInAfterDraw({ children }: { children: ReactNode }) {
  const enter = useEntrance();
  if (!enter) return <g>{children}</g>;
  return (
    <motion.g
      animate={{ opacity: 1 }}
      data-form-motion="fade-after-draw"
      initial={{ opacity: 0 }}
      transition={{ duration: duration.change, ease: easing.out, delay: duration.draw }}
    >
      {children}
    </motion.g>
  );
}

/** A bar that grows from its base on load: `from` is the edge it grows out of. */
export function Grow({
  from,
  index = 0,
  children,
}: {
  from: 'bottom' | 'left' | 'top';
  index?: number;
  children: ReactNode;
}) {
  const enter = useEntrance();
  if (!enter) return <g>{children}</g>;
  const axis = from === 'left' ? 'scaleX' : 'scaleY';
  return (
    <motion.g
      animate={{ [axis]: 1 }}
      data-form-motion="grow"
      initial={{ [axis]: 0 }}
      style={{
        transformBox: 'fill-box',
        transformOrigin:
          from === 'left' ? 'left center' : from === 'top' ? 'center top' : 'center bottom',
      }}
      transition={{ duration: duration.grow, ease: easing.enter, delay: staggerOf(index) }}
    >
      {children}
    </motion.g>
  );
}

/** A row that slides to its new place when the ranking changes (the person's change only). */
export function Slide({ y, children }: { y: number; children: ReactNode }) {
  const transition = useChangeTransition();
  const first = useRef(true);
  const spec = first.current ? { duration: 0 } : transition();
  first.current = false;
  return (
    <motion.g animate={{ y }} initial={false} transition={spec}>
      {children}
    </motion.g>
  );
}

/**
 * A ring that sweeps clockwise from 12 o'clock to its value on load: a mask whose stroke runs
 * round the ring once. `r` is the ring's outer radius.
 */
export function Sweep({
  cx,
  cy,
  r,
  children,
}: {
  cx: number;
  cy: number;
  r: number;
  children: ReactNode;
}) {
  const enter = useEntrance();
  const [done, setDone] = useState(!enter);
  const id = `sweep-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  if (done) return <g>{children}</g>;
  return (
    <g data-form-motion="sweep">
      <mask id={id}>
        <motion.circle
          animate={{ pathLength: 1 }}
          cx={cx}
          cy={cy}
          fill="none"
          initial={{ pathLength: 0 }}
          onAnimationComplete={() => setDone(true)}
          r={r / 2 + 1}
          stroke="white"
          strokeWidth={r + 4}
          transform={`rotate(-90 ${cx} ${cy})`}
          transition={{ duration: duration.sweep, ease: easing.inOut }}
        />
      </mask>
      <g mask={`url(#${id})`}>{children}</g>
    </g>
  );
}

/**
 * Hover highlight for any chart: when a series (`data-form-series`) is lit (`data-hot`) or a mark
 * (`data-form-item`, not a trend's day slot) is under the pointer, the others dim. CSS only, so it
 * costs nothing at rest.
 */
export const HOVER_DIM_CLASS = [
  '[&_[data-form-series]]:transition-opacity',
  '[&_[data-form-item]]:transition-opacity',
  '[&_[data-form-series]]:duration-150',
  '[&_[data-form-item]]:duration-150',
  '[&:has([data-form-series][data-hot])_[data-form-series]:not([data-hot])]:opacity-25',
  '[&:has([data-form-item]:not([data-form-slot]):hover)_[data-form-item]:not([data-form-slot]):not(:hover)]:opacity-40',
  'motion-reduce:[&_[data-form-series]]:transition-none',
  'motion-reduce:[&_[data-form-item]]:transition-none',
].join(' ');

/**
 * The same highlight for a mark being read (hovered, touched or focused, `data-form-reading`,
 * set by useFormPointing): it stays lit, the chart's other marks dim. On the chart slot, so the
 * forms drawn in HTML (figure tiles, the gallery) dim like the drawn ones.
 */
export const POINT_DIM_CLASS = [
  '[&_[data-form-item]]:transition-opacity',
  '[&_[data-form-item]]:duration-150',
  '[&:has([data-form-reading])_[data-form-item]:not([data-form-slot]):not([data-form-reading])]:opacity-40',
  'motion-reduce:[&_[data-form-item]]:transition-none',
].join(' ');

// --- the lit series ------------------------------------------------------------------------------

type HotSeries = { hot: string | null; setHot: (key: string | null) => void };

const HotSeriesContext = createContext<HotSeries>({ hot: null, setHot: () => undefined });

/** Holds which series the pointer lights, for one chart. */
export function HotSeriesProvider({ children }: { children: ReactNode }) {
  const [hot, setHot] = useState<string | null>(null);
  return <HotSeriesContext.Provider value={{ hot, setHot }}>{children}</HotSeriesContext.Provider>;
}

export function useHotSeries(): HotSeries {
  return useContext(HotSeriesContext);
}
