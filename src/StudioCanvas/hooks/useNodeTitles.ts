'use client';

import { STUDIO_NODE_REGISTRY, type StudioNodeType } from '@continuum/contracts';
import { useCallback } from 'react';
import { useStudioStore } from '../stores/useStudioStore';
import { useStudioMetadata } from './useStudioMetadata';

/**
 * Names a node by id for lists that point at nodes (a quote's lines, a failing publish check):
 * its own label, else its type's. Read at call time, so a list never subscribes to the graph.
 */
export function useNodeTitles(): (nodeId: string) => string {
  const metadata = useStudioMetadata();
  return useCallback(
    (nodeId: string) => {
      const node = useStudioStore.getState().getNodeById(nodeId);
      if (!node) return nodeId;
      const label = (node.data as { label?: unknown }).label;
      if (typeof label === 'string' && label.trim()) return label.trim();
      const type = node.type ?? '';
      return metadata(STUDIO_NODE_REGISTRY[type as StudioNodeType]?.label ?? type);
    },
    [metadata],
  );
}

/** Selects one node on the canvas, so a list entry can show the person where it points. */
export function selectCanvasNode(nodeId: string): void {
  const { nodes, onNodesChange } = useStudioStore.getState();
  onNodesChange(
    nodes
      .filter((node) => node.selected || node.id === nodeId)
      .map((node) => ({ type: 'select' as const, id: node.id, selected: node.id === nodeId })),
  );
}
