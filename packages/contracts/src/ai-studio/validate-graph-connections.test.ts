import { describe, expect, it } from 'bun:test';
import {
  type GraphEdgeLike,
  type GraphNodeLike,
  getAllowedSourceHandles,
  getAllowedTargetHandles,
  STUDIO_NODE_TYPES,
  validateConnection,
  validateGraphConnections,
} from './workflow-graph';

// Deterministic PRNG so a failure names a seed that reproduces it.
function rng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function randomGraph(seed: number): { nodes: GraphNodeLike[]; edges: GraphEdgeLike[] } {
  const random = rng(seed);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
  const nodes: GraphNodeLike[] = Array.from({ length: 2 + Math.floor(random() * 24) }, (_, i) => ({
    id: `n${i}`,
    type: pick(STUDIO_NODE_TYPES),
    data: random() < 0.3 ? { lockedType: pick(['text', 'image', 'video']) } : {},
  }));
  const edges: GraphEdgeLike[] = [];
  const edgeCount = Math.floor(random() * 45);
  for (let i = 0; i < edgeCount; i++) {
    const roll = random();
    if (roll < 0.1 && edges.length > 0) {
      edges.push({ ...pick(edges), id: `e${i}` }); // parallel duplicate
      continue;
    }
    const source = roll < 0.13 ? { id: 'ghost', type: 'nanoGen' } : pick(nodes);
    const target = roll > 0.97 ? source : pick(nodes);
    const sourceHandles = getAllowedSourceHandles(source);
    const targetHandles = getAllowedTargetHandles(target);
    edges.push({
      id: `e${i}`,
      source: source.id,
      target: target.id,
      sourceHandle: sourceHandles.length && random() < 0.85 ? pick(sourceHandles) : 'junk',
      targetHandle: targetHandles.length && random() < 0.85 ? pick(targetHandles) : 'junk',
    });
  }
  return { nodes, edges };
}

describe('validateGraphConnections', () => {
  it('answers every edge exactly as validateConnection does against the other edges', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const { nodes, edges } = randomGraph(seed);
      const expected = edges.map((edge) =>
        validateConnection(
          edge,
          edges.filter((other) => other !== edge),
          nodes,
        ),
      );
      expect({ seed, results: validateGraphConnections(edges, nodes) }).toEqual({
        seed,
        results: expected,
      });
    }
  });

  it('finds a loop that runs through the rest of the graph', () => {
    const nodes = ['a', 'b', 'c'].map((id) => ({ id, type: 'string' }));
    const edges = [
      { id: 'ab', source: 'a', target: 'b', sourceHandle: 'text', targetHandle: 'prompt' },
      { id: 'bc', source: 'b', target: 'c', sourceHandle: 'text', targetHandle: 'prompt' },
      { id: 'ca', source: 'c', target: 'a', sourceHandle: 'text', targetHandle: 'prompt' },
    ];
    expect(validateGraphConnections(edges, nodes).map((result) => result.code)).toEqual(
      edges.map(
        (edge) =>
          validateConnection(
            edge,
            edges.filter((other) => other !== edge),
            nodes,
          ).code,
      ),
    );
  });
});
