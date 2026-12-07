// What a read is over — its window, its ranking, the dimension it splits by, the basis it compares
// on. A card is a title, the figures and one "why" chip (the demo's piece), so this is never its own
// caption line: the frame folds it into the title's tooltip, and inside the body it stays for
// screen readers only (ReadContext in ./primitives).

import type { LiveArchetype, LiveModule } from '@continuum/contracts';

const CONTEXT_FIELD: Partial<Record<LiveArchetype, string>> = {
  ranked_list: 'rankedBy',
  kpi_strip: 'window',
  breakdown: 'dimension',
  comparison: 'basis',
  media_grid: 'orderedBy',
};

/** The read's context line for a ready module whose archetype carries one; null otherwise. */
export function readContextOf(module: Pick<LiveModule, 'archetype' | 'envelope'>): string | null {
  const field = CONTEXT_FIELD[module.archetype];
  const data = module.envelope.data;
  if (!field || module.envelope.status !== 'ready' || typeof data !== 'object' || data === null) {
    return null;
  }
  const value = (data as Record<string, unknown>)[field];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}
