import { useRef } from 'react';

import type { StudioNode } from '../types';

/**
 * The same array as last time when only where nodes sit changed. A drag, a selection
 * or a measurement hands the store a new nodes array every frame, but readiness, edge
 * styling and graph validation read only ids, types and data — on a 650-node MCP canvas
 * re-deriving them per pointer-move was the lock-up. Data is replaced, never mutated, in
 * the store, so a data reference that did not change is data that did not change.
 */
export function sameNodeStructure(previous: StudioNode[], next: StudioNode[]): boolean {
  if (previous === next) return true;
  if (previous.length !== next.length) return false;
  for (let index = 0; index < next.length; index++) {
    const before = previous[index];
    const after = next[index];
    if (before.id !== after.id || before.type !== after.type || before.data !== after.data) {
      return false;
    }
  }
  return true;
}

export function useStructuralNodes(nodes: StudioNode[]): StudioNode[] {
  const last = useRef(nodes);
  if (!sameNodeStructure(last.current, nodes)) last.current = nodes;
  return last.current;
}
