import { describe, expect, it } from 'bun:test';
import type { Node } from '@xyflow/react';
import { resolveCollisions } from './nodeCollisions';

const box = (id: string, x: number, y: number): Node => ({
  id,
  position: { x, y },
  data: {},
  width: 100,
  height: 100,
});

/** A side × side lattice with 300px pitch: 100px nodes + 20px margins never touch. */
const lattice = (side: number): Node[] => {
  const nodes: Node[] = [];
  for (let row = 0; row < side; row++) {
    for (let col = 0; col < side; col++) nodes.push(box(`n${row}-${col}`, col * 300, row * 300));
  }
  return nodes;
};

describe('resolveCollisions', () => {
  it('pushes two overlapping nodes apart', () => {
    const [a, b] = resolveCollisions([box('a', 0, 0), box('b', 50, 0)]);
    const gap = Math.abs(a.position.x - b.position.x);
    expect(gap).toBeGreaterThanOrEqual(140 - 0.5);
  });

  it('leaves nodes that touch nothing as the same objects', () => {
    const nodes = lattice(5);
    const result = resolveCollisions(nodes);
    result.forEach((node, index) => expect(node).toBe(nodes[index]));
  });

  it('checks only the moved nodes: an untouched overlap elsewhere is left where the user put it', () => {
    const nodes = [box('dropped', 0, 0), box('neighbour', 60, 0), box('old-a', 5000, 0), box('old-b', 5050, 0)];
    const result = resolveCollisions(nodes, { movedIds: new Set(['dropped']) });
    const byId = new Map(result.map((node) => [node.id, node]));
    expect(byId.get('dropped')?.position).not.toEqual({ x: 0, y: 0 });
    expect(byId.get('neighbour')?.position).not.toEqual({ x: 60, y: 0 });
    expect(byId.get('old-a')).toBe(nodes[2]);
    expect(byId.get('old-b')).toBe(nodes[3]);
  });

  it('cascades: a node pushed by the moved one is itself checked', () => {
    // dropped overlaps mid; pushing mid right makes it hit far.
    const nodes = [box('dropped', 0, 0), box('mid', 90, 0), box('far', 235, 0)];
    const result = resolveCollisions(nodes, { movedIds: new Set(['dropped']) });
    const far = result.find((node) => node.id === 'far');
    expect(far?.position.x).toBeGreaterThan(235);
  });

  it('settles one dropped node on a 2,500-node canvas in milliseconds', () => {
    const nodes = lattice(50);
    nodes.push(box('dropped', 30, 30));
    const started = performance.now();
    const result = resolveCollisions(nodes, { movedIds: new Set(['dropped']) });
    const elapsed = performance.now() - started;
    expect(result.filter((node, index) => node !== nodes[index]).length).toBeLessThanOrEqual(4);
    expect(elapsed).toBeLessThan(50);
  });
});
