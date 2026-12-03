'use client';

// "Los Modules que lo usan se recalculan con un resaltado": after a knowledge edit the Backend names
// the modules it re-read; this announces them on the window, and `useKnowledgeHighlight(moduleId)`
// lights a module for LIVE_RECIPE_HIGHLIGHT_MS when it is one of them. Mounted by the integrator in
// LiveModuleFrame next to the recipe highlight.

import { LIVE_RECIPE_HIGHLIGHT_MS } from '@continuum/contracts';
import { useEffect, useState } from 'react';

export const LIVE_KNOWLEDGE_RECOMPUTED_EVENT = 'live:knowledge-recomputed';

export type KnowledgeRecomputedDetail = { brandId: string; moduleIds: string[] };

export function announceRecomputed(brandId: string, moduleIds: string[]): void {
  if (typeof window === 'undefined' || moduleIds.length === 0) return;
  window.dispatchEvent(
    new CustomEvent<KnowledgeRecomputedDetail>(LIVE_KNOWLEDGE_RECOMPUTED_EVENT, {
      detail: { brandId, moduleIds },
    }),
  );
}

/** True for LIVE_RECIPE_HIGHLIGHT_MS after an edit recomputed this module. */
export function useKnowledgeHighlight(moduleId: string): boolean {
  const [lit, setLit] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onRecomputed = (event: Event) => {
      const detail = (event as CustomEvent<KnowledgeRecomputedDetail>).detail;
      if (!detail?.moduleIds.includes(moduleId)) return;
      setLit(true);
      clearTimeout(timer);
      timer = setTimeout(() => setLit(false), LIVE_RECIPE_HIGHLIGHT_MS);
    };
    window.addEventListener(LIVE_KNOWLEDGE_RECOMPUTED_EVENT, onRecomputed);
    return () => {
      window.removeEventListener(LIVE_KNOWLEDGE_RECOMPUTED_EVENT, onRecomputed);
      clearTimeout(timer);
    };
  }, [moduleId]);
  return lit;
}
