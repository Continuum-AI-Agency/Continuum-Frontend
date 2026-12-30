'use client';

// The halftone horizon behind a page. The still paints first and stays whenever the live one cannot
// run. Decorative: say what is happening in text as well as with `active`.
import { type RefObject, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { type HorizonSession, openHorizonSession } from './horizonSession';

export type HorizonBackdropProps = {
  /** The content beside (desktop) or below (phone) the horizon. Keep the element mounted. */
  panelRef: RefObject<HTMLElement | null>;
  /** Up to two texts drawn on the horizon, which the storm stays off. Keep them mounted. */
  markRef?: RefObject<HTMLElement | null>;
  lineRef?: RefObject<HTMLElement | null>;
  /** True only while real work is running. */
  active?: boolean;
  /** Overrides the box: 42dvh tall on phones, the fixed full screen from `lg`. */
  className?: string;
};

export function HorizonBackdrop({
  panelRef,
  markRef,
  lineRef,
  active = false,
  className,
}: HorizonBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sessionRef = useRef<HorizonSession | null>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const panel = panelRef.current;
    if (!canvas || !panel) return;
    const session = openHorizonSession({
      canvas,
      panel,
      quiet: [markRef?.current ?? null, lineRef?.current ?? null],
      onLiveChange: setLive,
    });
    sessionRef.current = session;
    return () => {
      session.dispose();
      sessionRef.current = null;
    };
  }, [panelRef, markRef, lineRef]);

  useEffect(() => {
    sessionRef.current?.setActive(active);
  }, [active]);

  return (
    <div
      aria-hidden="true"
      className={cn('absolute inset-x-0 top-0 h-[42dvh] lg:fixed lg:h-[100dvh]', className)}
    >
      <picture>
        <source media="(min-width: 1024px)" srcSet="/assets/login/horizon-wide.avif" />
        <source media="(min-width: 640px)" srcSet="/assets/login/horizon-tablet.avif" />
        <img
          src="/assets/login/horizon-phone.avif"
          alt=""
          fetchPriority="high"
          className="absolute inset-0 size-full object-cover object-left-top lg:[clip-path:inset(0_var(--horizon-panel,min(32rem,40vw))_0_0)]"
        />
      </picture>
      <canvas
        ref={canvasRef}
        className={cn(
          'absolute inset-0 size-full motion-safe:transition-opacity motion-safe:duration-500',
          live ? 'opacity-100' : 'opacity-0',
        )}
      />
    </div>
  );
}
