'use client';

import { createNodeData } from '@continuum/contracts';
import {
  type Edge,
  type Node,
  type OnConnectEnd,
  type OnConnectStart,
  type XYPosition,
} from '@xyflow/react';
import { useCallback, useRef } from 'react';
import { v4 as uuidv4 } from 'uuid';
import {
  type EdgeDataType,
  getTargetHandleCandidatesForNodeType,
  resolveEdgeDataType,
} from '../utils/handleResolution';
import { getAllowedSourceHandles, isValidConnection } from '../utils/isValidConnection';

/** Where a dragged wire started: the node, the handle, and which side of it. */
export interface WireStart {
  nodeId: string;
  handleId: string;
  handleType: 'source' | 'target';
}

/**
 * A wire released over empty canvas. It no longer creates anything by itself: it opens
 * the Add palette at the drop point, and the node picked there is wired to `start`.
 */
export interface PendingWire extends WireStart {
  screenPosition: { x: number; y: number };
  /** Alt was held on release, so the palette lists only nodes that can take the wire. */
  compatibleOnly: boolean;
}

type WireNode = { id: string; type?: string; data?: unknown };
type WireEdge = { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null };

/**
 * The edge that connects a newly placed node to the wire it was picked for, or null when
 * no handle of that node can take it. The connection validator is the judge, so this
 * answers the palette's "compatible only" filter and the edge it then draws identically.
 */
export function wireEdgeFor(
  start: WireStart,
  node: WireNode,
  nodes: readonly WireNode[],
  edges: readonly WireEdge[],
  pathType?: string,
): Edge | null {
  const graph = [...nodes, node] as Parameters<typeof isValidConnection>[2];
  const data = (node.data ?? {}) as Record<string, unknown>;
  const attempts =
    start.handleType === 'source'
      ? getTargetHandleCandidatesForNodeType(
          node.type as Parameters<typeof getTargetHandleCandidatesForNodeType>[0],
          start.handleId,
          data,
        ).map((targetHandle) => ({
          source: start.nodeId,
          sourceHandle: start.handleId,
          target: node.id,
          targetHandle,
        }))
      : getAllowedSourceHandles(node as Parameters<typeof getAllowedSourceHandles>[0]).map(
          (sourceHandle) => ({
            source: node.id,
            sourceHandle,
            target: start.nodeId,
            targetHandle: start.handleId,
          }),
        );
  const connection = attempts.find((attempt) =>
    isValidConnection(attempt, edges as Parameters<typeof isValidConnection>[1], graph),
  );
  if (!connection) return null;
  const sourceNode = graph.find((candidate) => candidate.id === connection.source);
  return {
    id: `e-${connection.source}-${connection.target}-${Date.now()}`,
    ...connection,
    type: 'dataType',
    className: 'studio-edge studio-edge--connected',
    data: {
      dataType: resolveEdgeDataType(connection.sourceHandle, sourceNode),
      pathType,
    },
  };
}

/**
 * Turns a wire dropped on empty pane into a `PendingWire` for the Add palette. A drop on
 * a node or handle is xyflow's ordinary connect and is left alone.
 */
export function useEdgeDropNode(onWireDrop: (wire: PendingWire) => void) {
  const startRef = useRef<WireStart | null>(null);

  const onConnectStart = useCallback<OnConnectStart>((_, params) => {
    startRef.current =
      params.nodeId && params.handleId && params.handleType
        ? { nodeId: params.nodeId, handleId: params.handleId, handleType: params.handleType }
        : null;
  }, []);

  const onConnectEnd = useCallback<OnConnectEnd>(
    (event, connectionState) => {
      const start = startRef.current;
      startRef.current = null;
      if (!start || connectionState.toNode || connectionState.toHandle) return;
      const target = event.target;
      if (!(target instanceof Element) || !target.closest('.react-flow__pane')) return;
      const point =
        'changedTouches' in event ? (event as TouchEvent).changedTouches[0] : (event as MouseEvent);
      onWireDrop({
        ...start,
        screenPosition: { x: point.clientX, y: point.clientY },
        compatibleOnly: 'altKey' in event && event.altKey,
      });
    },
    [onWireDrop],
  );

  return { onConnectStart, onConnectEnd };
}

// ---------------------------------------------------------------------------
// Burn in an image dropped onto a video node
// ---------------------------------------------------------------------------

export interface BurnInOverlayGraph {
  node: Node;
  edges: Edge[];
}

/**
 * The action node + two edges an accepted "Burn in as overlay" offer produces.
 *
 * Pure so the graph it writes is testable: this is the one place that decides an image
 * dropped on a clip becomes `video.overlay` wired base→`in` and image→`overlay-in`, and
 * a wrong handle here is an edge the canvas draws but the executor refuses.
 *
 * The action node is placed to the RIGHT of the clip, where the eye already expects the
 * output of a chain, rather than under the pointer — the pointer is over the clip, which
 * is exactly where a new node must not land.
 */
export function buildBurnInOverlay(args: {
  videoNodeId: string;
  videoHandleId: string;
  imageNodeId: string;
  imageHandleId?: string;
  position: XYPosition;
  pathType?: string;
}): BurnInOverlayGraph {
  const actionNodeId = uuidv4();
  const { data, style } = createNodeData('action', {
    actionId: 'video.overlay',
    label: 'Burn In',
  });
  const imageHandleId = args.imageHandleId ?? 'image';
  const edge = (
    source: string,
    sourceHandle: string,
    targetHandle: string,
    dataType: EdgeDataType,
  ): Edge => ({
    id: `e-${source}-${actionNodeId}-${targetHandle}`,
    source,
    sourceHandle,
    target: actionNodeId,
    targetHandle,
    type: 'dataType',
    className: 'studio-edge studio-edge--connected',
    data: { dataType, pathType: args.pathType },
  });

  return {
    node: {
      id: actionNodeId,
      type: 'action',
      position: { x: args.position.x + 260, y: args.position.y },
      data,
      style,
    },
    edges: [
      edge(args.videoNodeId, args.videoHandleId, 'in', 'video'),
      edge(args.imageNodeId, imageHandleId, 'overlay-in', 'image'),
    ],
  };
}
