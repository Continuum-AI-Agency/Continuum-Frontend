'use client';

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

const COARSE_CELL = 30;
const FINE_CELL = 6;
/** On this lattice, half a cell is the radius at which the dots close over every gap. */
const CLOSED = 0.56;
const RESOLVE_SECONDS = 0.3;

/**
 * A 45° halftone screen as a CSS mask: two square grids of dots, the second moved by half a cell.
 * As `progress` goes from 0 to 1 the dots get finer and larger until nothing is masked.
 */
export function halftoneScreen(progress: number) {
  const cell = COARSE_CELL + (FINE_CELL - COARSE_CELL) * progress;
  const radius = cell * CLOSED * progress;
  const dot = `radial-gradient(circle at center, #000 ${radius.toFixed(2)}px, transparent ${(radius + 0.75).toFixed(2)}px)`;
  const half = (cell / 2).toFixed(2);
  return {
    maskImage: `${dot}, ${dot}`,
    maskSize: `${cell.toFixed(2)}px ${cell.toFixed(2)}px`,
    maskPosition: `0 0, ${half}px ${half}px`,
  };
}

/**
 * Lets a finished picture come out of the horizon behind it, dots first. Only the real picture is
 * ever drawn, in its own colors, and the mask is gone once it is whole. Touching it, focusing it
 * or asking for less motion shows it whole at once.
 */
export function HalftoneReveal({
  shown,
  className,
  children,
}: {
  /** True once the picture has really loaded. */
  shown: boolean;
  className?: string;
  children: ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const [whole, setWhole] = useState(false);
  const running = useRef<ReturnType<typeof animate> | null>(null);
  const progress = useMotionValue(0);
  const maskImage = useTransform(progress, (value) =>
    value === 1 ? 'none' : halftoneScreen(value).maskImage,
  );
  const maskSize = useTransform(progress, (value) => halftoneScreen(value).maskSize);
  const maskPosition = useTransform(progress, (value) => halftoneScreen(value).maskPosition);

  const finish = useCallback(() => {
    running.current?.stop();
    running.current = null;
    progress.set(1);
    setWhole(true);
  }, [progress]);

  useEffect(() => {
    if (!shown || whole) return;
    if (reduceMotion) {
      finish();
      return;
    }
    running.current = animate(progress, 1, {
      duration: RESOLVE_SECONDS,
      ease: 'easeOut',
      onComplete: finish,
    });
    return () => running.current?.stop();
  }, [shown, whole, reduceMotion, progress, finish]);

  return (
    <motion.div
      data-reveal={whole ? 'whole' : shown ? 'resolving' : 'waiting'}
      className={cn('size-full', !shown && 'opacity-0', className)}
      style={{ maskImage, maskSize, maskPosition }}
      onPointerDown={shown ? finish : undefined}
      onFocus={shown ? finish : undefined}
    >
      {children}
    </motion.div>
  );
}
