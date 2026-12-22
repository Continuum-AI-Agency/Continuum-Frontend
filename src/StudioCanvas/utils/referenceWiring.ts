import {
  getStudioPortMetadata,
  getVideoGeneratorImageReferenceHandle,
  isVideoGeneratorNodeType,
  resolveVideoGeneratorModel,
  resolveVideoGeneratorReferenceMode,
  validateConnection,
} from '@continuum/contracts';
import type { Connection, Edge } from '@xyflow/react';
import type { StudioNode } from '../types';

// The contract accepts some legacy aliases and all four possible image variations.
// An interactive connection must land on a handle actually drawn on this node.
export function drawnPorts(node: StudioNode, direction: 'input' | 'output') {
  const ports = getStudioPortMetadata(node, direction);
  if (direction === 'output') {
    return node.type === 'nanoGen' ? ports.slice(0, Number(node.data.variationCount ?? 1)) : ports;
  }
  if (node.type === 'nanoGen') return ports.filter((p) => p.id !== 'ref-images');
  if (node.type === 'omniGen') return ports.filter((p) => p.id !== 'prompt');
  if (!isVideoGeneratorNodeType(node.type)) return ports;
  const ref = getVideoGeneratorImageReferenceHandle(
    resolveVideoGeneratorModel(node),
    resolveVideoGeneratorReferenceMode(node),
  );
  return ports.filter(
    (p) => p.id !== 'prompt' && (!['ref-images', 'ref-image'].includes(p.id) || p.id === ref),
  );
}

export function referenceConnection(
  source: StudioNode,
  target: StudioNode,
  nodes: StudioNode[],
  edges: Edge[],
  outputId?: string,
): Connection | null {
  const inputs = drawnPorts(target, 'input').filter((p) => !['trigger', 'negative'].includes(p.id));
  for (const output of drawnPorts(source, 'output')) {
    if (outputId && outputId !== output.id) continue;
    for (const input of inputs) {
      if (input.dataType !== output.dataType && output.dataType !== 'media') continue;
      const candidate = {
        source: source.id,
        sourceHandle: output.id,
        target: target.id,
        targetHandle: input.id,
      };
      if (validateConnection(candidate, edges, nodes).valid) return candidate;
    }
  }
  return null;
}

export function referencePosition(target: StudioNode, nodes: StudioNode[]) {
  const x = target.position.x - 380;
  let y = target.position.y;
  const occupied = nodes
    .filter((n) => n.position.x < x + 300 && n.position.x + (n.measured?.width ?? 320) > x - 32)
    .sort((a, b) => a.position.y - b.position.y);
  for (const n of occupied) {
    const bottom = n.position.y + (n.measured?.height ?? 220) + 36;
    if (n.position.y < y + 260 && bottom > y) y = bottom;
  }
  return { x, y };
}

export function mentionAt(value: string, caret: number) {
  return value[caret - 1] === '@' && (caret === 1 || /\s/.test(value[caret - 2] ?? ''));
}
