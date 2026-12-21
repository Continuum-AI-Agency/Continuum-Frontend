'use client';

import { useEffect, useState } from 'react';
import { useStudioStore } from '../../stores/useStudioStore';

/**
 * A count that rises once the canvas graph has been still for `settleMs`. Read through a store
 * subscription, not a selector, so a drag or an agent streaming nodes in never re-renders the
 * reader per frame; it re-renders once, after the graph settles.
 */
export function useGraphSettled(settleMs: number): number {
  const [settled, setSettled] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = useStudioStore.subscribe((next, previous) => {
      if (next.nodes === previous.nodes && next.edges === previous.edges) return;
      clearTimeout(timer);
      timer = setTimeout(() => setSettled((count) => count + 1), settleMs);
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [settleMs]);
  return settled;
}
