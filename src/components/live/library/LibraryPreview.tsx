'use client';

// A module's real form over a sample payload (samples.ts): the same ArchetypeBody the canvas
// draws, so what the person sees here is what lands on the canvas — with their own figures once
// placed. The preview is a picture, not a control: it is inert and hidden from assistive tech (the
// card's title and question say what it is) and nothing in it takes focus (`inert` is not used: the
// app's StrandedLockGuard lifts any `inert` it finds outside an open dialog). It draws only once it
// scrolls near the viewport, so a long gallery stays fast.

import type { LiveArchetype, LiveLocale, LiveSize } from '@continuum/contracts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { ArchetypeBody } from '../archetypes/ArchetypeBody';
import { previewModule } from './samples';

export type LibraryPreviewProps = {
  type: string;
  archetype: LiveArchetype;
  title: string;
  size: LiveSize;
  locale: LiveLocale;
  className?: string;
  /** Draw at once (the configure dialog); otherwise when it nears the viewport. */
  eager?: boolean;
};

function useNearViewport(eager: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(eager);
  useEffect(() => {
    if (near) return;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (records) => {
        if (records.some((record) => record.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: '400px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [near]);
  return { ref, near };
}

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** Keeps every focusable thing the drawing renders (a "Ver datos" link) out of the tab order. */
function useUnfocusable(ref: React.RefObject<HTMLDivElement | null>, active: boolean) {
  useEffect(() => {
    const node = ref.current;
    if (!active || !node) return;
    const strip = () => {
      for (const el of node.querySelectorAll<HTMLElement>(FOCUSABLE)) el.tabIndex = -1;
    };
    strip();
    const observer = new MutationObserver(strip);
    observer.observe(node, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [ref, active]);
}

export function LibraryPreview({
  type,
  archetype,
  title,
  size,
  locale,
  className,
  eager = false,
}: LibraryPreviewProps) {
  const { ref, near } = useNearViewport(eager);
  useUnfocusable(ref, near);
  const module = useMemo(
    () => previewModule({ type, archetype, title, size, locale }),
    [type, archetype, title, size, locale],
  );
  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={cn('pointer-events-none relative overflow-hidden select-none', className)}
      data-testid="live-library-preview"
      data-archetype={archetype}
    >
      {near ? <ArchetypeBody module={module} size={size} /> : null}
    </div>
  );
}
