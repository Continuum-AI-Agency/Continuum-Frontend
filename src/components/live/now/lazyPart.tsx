'use client';

// A piece of the Live canvas that the first frame of a typical Now does not draw — a module body
// only some types have (the week board, the campaign board, the creative wall), a compared pair,
// what a popover holds — kept out of the canvas's first-load JS as a chunk of its own. It loads on
// intent (a hover or focus on what opens it), when idle after the canvas is up, or when the canvas
// about to be drawn needs it (NowPanel waits for those before its first draw, as it does for the
// archetype renderers). Once loaded it draws synchronously, so it never flashes a placeholder again.

import { type ComponentType, use } from 'react';
import { afterLoadIdle } from '@/lib/observability/afterLoadIdle';

/** What a canvas needs to wait for a part, whatever props it draws with. */
export type Preloadable = {
  name: string;
  preload: () => Promise<void>;
  loaded: () => boolean;
};

export type LazyPart<P extends object> = Preloadable & {
  /** Draws the part; suspends (the nearest Suspense shows its fallback) until it has loaded. */
  Component: ComponentType<P>;
};

export function lazyPart<P extends object>(
  name: string,
  load: () => Promise<ComponentType<P>>,
): LazyPart<P> {
  let View: ComponentType<P> | null = null;
  let loading: Promise<void> | null = null;
  const preload = () => {
    loading ??= load().then(
      (loaded) => {
        View = loaded;
      },
      (error: unknown) => {
        // A chunk that failed (a deploy in between) is fetched again on the next draw.
        loading = null;
        throw error;
      },
    );
    return loading;
  };
  function Part(props: P) {
    if (!View) use(preload());
    const Ready = View as ComponentType<P> | null;
    return Ready ? <Ready {...props} /> : null;
  }
  Part.displayName = `LiveLazy(${name})`;
  return { name, Component: Part, preload, loaded: () => View !== null };
}

/** Starts loading these parts once the page is loaded and idle, so a first click is instant. */
export function preloadWhenIdle(parts: readonly Preloadable[]): void {
  if (typeof window === 'undefined') return;
  afterLoadIdle(() => {
    for (const part of parts) part.preload().catch(() => undefined);
  });
}
