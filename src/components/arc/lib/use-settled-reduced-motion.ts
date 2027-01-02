'use client';

import { useReducedMotion } from 'motion/react';
import { useSyncExternalStore } from 'react';

const subscribe = () => () => undefined;

/**
 * The reader's reduced-motion setting, read only once hydration has settled. The server cannot read
 * it and draws the animated control, so the first client render must draw the same, or React warns
 * that the attributes did not match (a still control drops `tabindex` and its glyph's transform).
 * `false` on the server and while hydrating; the setting itself from the next render on.
 */
export function useSettledReducedMotion(): boolean {
  const prefersReduced = useReducedMotion() ?? false;
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return hydrated && prefersReduced;
}
