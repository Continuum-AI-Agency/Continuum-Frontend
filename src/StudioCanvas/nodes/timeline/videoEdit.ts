import {
  TIMELINE_MEDIA_INPUT_HANDLE,
  TIMELINE_MEDIA_POOL_LIMIT,
  timelineMediaKind,
  validateConnection,
} from '@continuum/contracts';
import type { Edge, XYPosition } from '@xyflow/react';
import { v4 as uuid } from 'uuid';
import type { StudioNode } from '../../types';
import { createNodeConfig } from '../../utils/createNodeConfig';
import { drawnPorts } from '../../utils/referenceWiring';

// Plan before mutating. A mixed selection must never silently drop a clip.
export function videoEdit(
  nodes: StudioNode[],
  edges: Edge[],
  point: XYPosition,
  edgeType: string,
  sourceId?: string,
) {
  const sources = nodes.filter((n) => (sourceId ? n.id === sourceId : n.selected));
  if ((sourceId && !sources.length) || sources.length > TIMELINE_MEDIA_POOL_LIMIT) return null;
  if (sources.length === 1 && sources[0].type === 'timelineEditor') return { editor: sources[0] };
  const editors = nodes.filter((n) => n.type === 'timelineEditor' && !n.hidden);
  if (!sources.length && editors.length === 1) return { editor: editors[0] };

  const editor = {
    id: uuid(),
    type: 'timelineEditor',
    selected: true,
    position: sources.length
      ? {
          x:
            Math.max(...sources.map((n) => n.position.x + (n.measured?.width ?? n.width ?? 320))) +
            96,
          y: Math.min(...sources.map((n) => n.position.y)),
        }
      : point,
    ...createNodeConfig('timelineEditor'),
  } as StudioNode;
  const graph = [...nodes, editor];
  const wires: Edge[] = [];
  for (const source of sources) {
    const outputs = drawnPorts(source, 'output').filter((p) => timelineMediaKind(source, p.id));
    if (source.hidden || outputs.length !== 1) return null;
    const wire = {
      id: uuid(),
      type: edgeType,
      source: source.id,
      sourceHandle: outputs[0].id,
      target: editor.id,
      targetHandle: TIMELINE_MEDIA_INPUT_HANDLE,
    };
    if (!validateConnection(wire, [...edges, ...wires], graph).valid) return null;
    wires.push(wire);
  }
  if (wires.length) {
    const requested = new Map(wires.map((w) => [w.source, w.sourceHandle]));
    const connected = new Map<string, Set<string>>();
    for (const edge of edges) {
      if (
        edge.targetHandle !== TIMELINE_MEDIA_INPUT_HANDLE ||
        !edge.sourceHandle ||
        requested.get(edge.source) !== edge.sourceHandle
      )
        continue;
      const inputs = connected.get(edge.target) ?? new Set<string>();
      inputs.add(edge.source);
      connected.set(edge.target, inputs);
    }
    const matches = editors.filter((n) => connected.get(n.id)?.size === requested.size);
    if (matches.length === 1) return { editor: matches[0] };
  }
  return { editor, wires };
}
