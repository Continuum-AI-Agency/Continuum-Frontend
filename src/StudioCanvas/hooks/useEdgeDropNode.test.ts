import { describe, expect, it } from 'bun:test';
import { isValidConnection } from '../utils/isValidConnection';
import { buildBurnInOverlay, wireEdgeFor } from './useEdgeDropNode';

import { createNodeConfig } from '../utils/createNodeConfig';

const placed = (id: string, type: Parameters<typeof createNodeConfig>[0]) => ({
  id,
  type,
  data: createNodeConfig(type).data,
});

describe('wireEdgeFor — the edge a wire dropped on empty canvas becomes', () => {
  const image = placed('img-1', 'image');
  const gen = placed('gen-1', 'nanoGen');

  it('wires an output into a new node that accepts it', () => {
    const consumer = placed('new-1', 'nanoGen');
    const edge = wireEdgeFor(
      { nodeId: image.id, handleId: 'image', handleType: 'source' },
      consumer,
      [image],
      [],
    );
    expect(edge?.source).toBe('img-1');
    expect(edge?.target).toBe('new-1');
    expect(edge?.targetHandle).toBeTruthy();
    expect((edge?.data as { dataType?: string }).dataType).toBe('image');
  });

  it('refuses a new node with no input that takes the output', () => {
    expect(
      wireEdgeFor(
        { nodeId: image.id, handleId: 'image', handleType: 'source' },
        placed('new-1', 'note'),
        [image],
        [],
      ),
    ).toBeNull();
  });

  it('feeds an input from a new node whose output fits it', () => {
    const edge = wireEdgeFor(
      { nodeId: gen.id, handleId: 'prompt', handleType: 'target' },
      placed('new-1', 'string'),
      [gen],
      [],
    );
    expect(edge?.source).toBe('new-1');
    expect(edge?.target).toBe('gen-1');
    expect(edge?.targetHandle).toBe('prompt');
  });

  it('refuses a new node whose output the input cannot take', () => {
    expect(
      wireEdgeFor(
        { nodeId: gen.id, handleId: 'prompt', handleType: 'target' },
        placed('new-1', 'image'),
        [gen],
        [],
      ),
    ).toBeNull();
  });

  it('refuses a single-slot input that is already wired', () => {
    const text = placed('txt-1', 'string');
    const occupied = [
      { id: 'e-1', source: 'txt-1', sourceHandle: 'text', target: 'gen-1', targetHandle: 'prompt' },
    ];
    expect(
      wireEdgeFor(
        { nodeId: gen.id, handleId: 'prompt', handleType: 'target' },
        placed('new-1', 'string'),
        [gen, text],
        occupied,
      ),
    ).toBeNull();
  });
});

describe('buildBurnInOverlay', () => {
  const built = buildBurnInOverlay({
    videoNodeId: 'clip-1',
    videoHandleId: 'video',
    imageNodeId: 'still-1',
    position: { x: 100, y: 40 },
    pathType: 'bezier',
  });

  it('creates a Burn In action node set to video.overlay', () => {
    expect(built.node.type).toBe('action');
    expect((built.node.data as { actionId?: string }).actionId).toBe('video.overlay');
  });

  it('wires the clip into "in" and the image into "overlay-in"', () => {
    // The handles are `video.overlay`'s declared ports. A wrong one here draws an edge
    // the canvas accepts and the executor refuses at run time.
    const byHandle = new Map(built.edges.map((edge) => [edge.targetHandle, edge]));
    expect(byHandle.get('in')?.source).toBe('clip-1');
    expect(byHandle.get('in')?.sourceHandle).toBe('video');
    expect(byHandle.get('overlay-in')?.source).toBe('still-1');
    expect(byHandle.get('overlay-in')?.sourceHandle).toBe('image');
  });

  it('agrees with the connection validator about both edges', () => {
    const nodes = [
      { id: 'clip-1', type: 'video', data: {} },
      { id: 'still-1', type: 'image', data: {} },
      { id: built.node.id, type: 'action', data: built.node.data as Record<string, unknown> },
    ];
    for (const edge of built.edges) {
      expect(
        isValidConnection(
          {
            source: edge.source,
            sourceHandle: edge.sourceHandle ?? null,
            target: edge.target,
            targetHandle: edge.targetHandle ?? null,
          },
          [],
          nodes,
        ),
      ).toBe(true);
    }
  });

  it('labels each edge with what actually flows down it', () => {
    const byHandle = new Map(built.edges.map((edge) => [edge.targetHandle, edge]));
    expect((byHandle.get('in')?.data as { dataType?: string })?.dataType).toBe('video');
    expect((byHandle.get('overlay-in')?.data as { dataType?: string })?.dataType).toBe('image');
  });

  it('lands to the right of the clip, never under the pointer', () => {
    expect(built.node.position.x).toBeGreaterThan(100);
    expect(built.node.position.y).toBe(40);
  });

  it('gives the two edges distinct ids', () => {
    expect(new Set(built.edges.map((edge) => edge.id)).size).toBe(2);
  });
});
