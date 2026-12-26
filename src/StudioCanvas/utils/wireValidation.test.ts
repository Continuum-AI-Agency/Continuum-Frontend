import { describe, expect, it } from 'bun:test';
import { createWireCheck, shouldDetachWire, wireMessage, wireRadius } from './wireValidation';

const nodes = [
  { id: 'a', type: 'image' },
  { id: 'b', type: 'layerEditor' },
  { id: 'c', type: 'video' },
  { id: 'd', type: 'layerEditor' },
];
const edge = {
  id: 'first',
  source: 'a',
  sourceHandle: 'image',
  target: 'b',
  targetHandle: 'image-in',
};
const output = { nodeId: 'a', id: 'image', type: 'source' } as const;
const input = { nodeId: 'b', id: 'image-in', type: 'target' } as const;

describe('wire feedback', () => {
  it('reuses only the same candidate until the graph or reconnected edge changes', () => {
    const check = createWireCheck(nodes, [edge]);
    expect(check(edge)).toBe('duplicate_connection');
    expect(check({ ...edge })).toBe('duplicate_connection');
    expect(check(edge, edge.id)).toBe('valid');
    const prompt = { ...edge, sourceHandle: 'text', targetHandle: 'prompt' };
    const textCheck = createWireCheck(
      [
        { id: 'a', type: 'string' },
        { id: 'd', type: 'string' },
        { id: 'b', type: 'nanoGen' },
      ],
      [prompt],
    );
    expect(textCheck({ ...prompt, source: 'd' })).toBe('target_at_capacity');
    expect(textCheck({ ...prompt, source: 'd' }, edge.id)).toBe('valid');
    expect(createWireCheck(nodes, [])(edge)).toBe('valid');
  });
  it('explains backward drags, mismatches, disabled ports and loops', () => {
    const check = createWireCheck(nodes, [edge]);
    expect(wireMessage(input, output, false, check)).toBe('wireDuplicate');
    expect(wireMessage(output, output, false, check)).toBe('wireSameSide');
    expect(wireMessage(output, input, true, check)).toBe('wireReady');
    expect(wireMessage(output, input, false, createWireCheck(nodes, []))).toBe('wireMissing');
    expect(
      wireMessage(
        { ...output, nodeId: 'c', id: 'video' },
        input,
        false,
        createWireCheck(nodes, []),
      ),
    ).toBe('wireMismatch');
    const loop = createWireCheck(nodes, [{ ...edge, source: 'd' }]);
    expect(wireMessage({ ...output, nodeId: 'b' }, { ...input, nodeId: 'd' }, false, loop)).toBe(
      'wireLoop',
    );
  });
  it('only detaches an existing wire on an intentional empty pane drop', () => {
    const pane = document.createElement('div');
    pane.className = 'react-flow__pane';
    const drop = new MouseEvent('mouseup');
    pane.dispatchEvent(drop);
    const empty = { toNode: null, toHandle: null, isValid: null };
    expect(shouldDetachWire(drop, empty)).toBe(true);
    expect(shouldDetachWire(drop, { ...empty, toHandle: input, isValid: false })).toBe(false);
    expect(shouldDetachWire(drop, { ...empty, toNode: nodes[1], isValid: true })).toBe(false);
    const outside = new MouseEvent('mouseup');
    document.createElement('div').dispatchEvent(outside);
    expect(shouldDetachWire(outside, empty)).toBe(false);
  });
  it('keeps the same snap distance in compact and detailed views', () => {
    for (const zoom of [0.1, 0.36, 1, 2]) expect(wireRadius(zoom) * zoom).toBeCloseTo(24);
  });
});
