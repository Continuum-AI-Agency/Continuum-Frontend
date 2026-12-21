// Per-node reads of the store's graph.
//
// A node that subscribes to `state.nodes` or `state.edges` re-renders whenever ANY node
// moves or changes, so on a large canvas every drag frame re-rendered every such node.
// These selectors hand a node only its own slice of the graph, and compare that slice by
// what a node can derive from it, so an unrelated edit leaves it alone.
//
// The indexes are built once per array identity (the store replaces the arrays on every
// write) and shared by every mounted node, so a store update costs O(N + E) once plus the
// size of each node's own neighbourhood, instead of O(N + E) per node.

import type { Edge } from '@xyflow/react';
import { useMemo } from 'react';
import { useStoreWithEqualityFn } from 'zustand/traditional';
import type { StudioNode } from '../types';
import { nodesBeforeDrag, useStudioStore } from './useStudioStore';

interface StudioGraph {
  nodes: readonly StudioNode[];
  edges: readonly Edge[];
}

/** A node, the edges within `radius` hops of it, and the nodes those edges reach. */
export interface NodeNeighborhood {
  nodes: StudioNode[];
  edges: Edge[];
}

interface EdgeIndex {
  incident: Map<string, Edge[]>;
  order: Map<Edge, number>;
}

const nodeIndexes = new WeakMap<readonly StudioNode[], Map<string, StudioNode>>();
const edgeIndexes = new WeakMap<readonly Edge[], EdgeIndex>();

function nodeIndex(nodes: readonly StudioNode[]): Map<string, StudioNode> {
  let index = nodeIndexes.get(nodes);
  if (!index) {
    index = new Map(nodes.map((node) => [node.id, node]));
    nodeIndexes.set(nodes, index);
  }
  return index;
}

function edgeIndex(edges: readonly Edge[]): EdgeIndex {
  let index = edgeIndexes.get(edges);
  if (!index) {
    const incident = new Map<string, Edge[]>();
    const order = new Map<Edge, number>();
    const attach = (nodeId: string, edge: Edge) => {
      const list = incident.get(nodeId);
      if (list) list.push(edge);
      else incident.set(nodeId, [edge]);
    };
    edges.forEach((edge, position) => {
      order.set(edge, position);
      attach(edge.source, edge);
      if (edge.target !== edge.source) attach(edge.target, edge);
    });
    index = { incident, order };
    edgeIndexes.set(edges, index);
  }
  return index;
}

/**
 * Radius 1 is what most nodes read: their own edges and the nodes at the far ends. Radius
 * 2 adds the edges of those neighbours — what a node needs to ask a neighbour about ITS
 * inputs (a text box asking its generator which design references feed it). Edges keep
 * the store's order, because an ordered input port means the order the user wired it.
 */
export function selectNodeNeighborhood(
  state: StudioGraph,
  nodeId: string,
  radius = 1,
): NodeNeighborhood {
  const nodeById = nodeIndex(state.nodes);
  const { incident, order } = edgeIndex(state.edges);
  const reached = new Set([nodeId]);
  const edgeSet = new Set<Edge>();
  let frontier = [nodeId];
  for (let hop = 0; hop < radius && frontier.length > 0; hop += 1) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const edge of incident.get(id) ?? []) {
        edgeSet.add(edge);
        for (const end of [edge.source, edge.target]) {
          if (reached.has(end)) continue;
          reached.add(end);
          next.push(end);
        }
      }
    }
    frontier = next;
  }
  const edges = [...edgeSet];
  if (radius > 1) edges.sort((left, right) => (order.get(left) ?? 0) - (order.get(right) ?? 0));
  const nodes: StudioNode[] = [];
  for (const id of reached) {
    const node = nodeById.get(id);
    if (node) nodes.push(node);
  }
  return { nodes, edges };
}

/**
 * Same edges (by identity), and the same nodes by what can be derived from them: id, type
 * and data. Position is deliberately ignored — a neighbour being dragged changes nothing a
 * node reads from it.
 */
export function sameNeighborhood(left: NodeNeighborhood, right: NodeNeighborhood): boolean {
  if (left === right) return true;
  if (left.edges.length !== right.edges.length || left.nodes.length !== right.nodes.length) {
    return false;
  }
  for (let index = 0; index < left.edges.length; index += 1) {
    if (left.edges[index] !== right.edges[index]) return false;
  }
  for (let index = 0; index < left.nodes.length; index += 1) {
    const a = left.nodes[index];
    const b = right.nodes[index];
    if (a.id !== b.id || a.type !== b.type || a.data !== b.data) return false;
  }
  return true;
}

/** The store graph around one node; re-renders only when that slice changes. */
export function useNodeNeighborhood(nodeId: string, radius = 1): NodeNeighborhood {
  const select = useMemo(() => {
    let previous: { nodes: StudioNode[]; edges: Edge[]; value: NodeNeighborhood } | undefined;
    return (state: ReturnType<typeof useStudioStore.getState>) => {
      const nodes = nodesBeforeDrag(state.nodes);
      if (previous?.nodes === nodes && previous.edges === state.edges) return previous.value;
      const value = selectNodeNeighborhood(state, nodeId, radius);
      previous = { nodes, edges: state.edges, value };
      return value;
    };
  }, [nodeId, radius]);
  return useStoreWithEqualityFn(useStudioStore, select, sameNeighborhood);
}

/** Whether the store graph holds any edge at this node — what "Detach" is enabled on. */
export function useNodeHasEdges(nodeId: string): boolean {
  return useStudioStore((state) => edgeIndex(state.edges).incident.has(nodeId));
}
