'use client';

// F10 "Los dos quedan juntos": a canvas draws a compare pair as one item. The copy leaves the
// layout (its original's slot holds both), and the original's slot renders <ComparePair>.

import { type LiveComparePair, type LiveModule, liveComparePairs } from '@continuum/contracts';
import { useMemo } from 'react';

export type ComparePairing<T extends LiveModule> = {
  /** The modules to lay out: every module but the copy side of a pair. */
  modules: T[];
  /** The pair whose original is this module, if any. */
  pairOf: (moduleId: string) => LiveComparePair<T> | undefined;
};

export function comparePairing<T extends LiveModule>(modules: readonly T[]): ComparePairing<T> {
  const pairs = liveComparePairs(modules.filter((module) => module.state !== 'removed'));
  const byOriginal = new Map(pairs.map((pair) => [pair.original.id, pair]));
  const copies = new Set(pairs.map((pair) => pair.copy.id));
  return {
    modules: modules.filter((module) => !copies.has(module.id)),
    pairOf: (moduleId) => byOriginal.get(moduleId),
  };
}

export function useComparePairing<T extends LiveModule>(modules: readonly T[]): ComparePairing<T> {
  return useMemo(() => comparePairing(modules), [modules]);
}
