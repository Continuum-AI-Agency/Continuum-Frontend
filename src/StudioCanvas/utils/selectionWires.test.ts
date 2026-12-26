import { describe, expect, it } from 'bun:test';
import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';
import { planSelectionWires } from './selectionWires';

const node = (id: string, type: string): StudioNode => ({
  id,
  type,
  data: {},
  position: { x: 0, y: 0 },
  selected: true,
});
const primary = { source: 'a', sourceHandle: 'image', target: 'g', targetHandle: 'ref-image' };
describe('selection wiring', () => {
  it('fans images into one reference port, skipping incompatible and duplicate outputs', () => {
    const nodes = [
      node('a', 'image'),
      node('b', 'image'),
      node('c', 'audio'),
      node('d', 'image'),
      node('g', 'nanoGen'),
    ];
    const plan = planSelectionWires(
      primary,
      nodes,
      [{ ...primary, id: 'existing', source: 'd' }],
      new Set(['a', 'b', 'c', 'd']),
    );
    expect(plan?.connections).toEqual([primary, { ...primary, source: 'b' }]);
    expect(plan?.skipped.map((s) => s.code)).toEqual([
      'incompatible_data_type',
      'duplicate_connection',
    ]);
  });
  it('fans one output into selected nodes with a single save and undo frame', () => {
    const nodes = [node('a', 'image'), node('g', 'nanoGen'), node('h', 'nanoGen')];
    const plan = planSelectionWires(primary, nodes, [], new Set(['g', 'h']));
    expect(plan?.connections).toEqual([primary, { ...primary, target: 'h' }]);
    useStudioStore.setState({
      nodes,
      edges: [],
      history: { past: [], future: [] },
      saveTrigger: 0,
    });
    expect(useStudioStore.getState().connectBatch(plan?.connections ?? [])).toBe(true);
    expect(useStudioStore.getState().edges).toHaveLength(2);
    expect(useStudioStore.getState().history.past).toHaveLength(1);
    expect(useStudioStore.getState().saveTrigger).toBe(1);
    useStudioStore.getState().undo();
    expect(useStudioStore.getState().edges).toHaveLength(0);
    useStudioStore.getState().redo();
    expect(useStudioStore.getState().edges).toHaveLength(2);
  });
  it('uses the rendered prompt alias across generator families', () => {
    const nodes = [node('a', 'string'), node('g', 'nanoGen'), node('v', 'videoGen')];
    const wire = { ...primary, sourceHandle: 'text', targetHandle: 'prompt' };
    const plan = planSelectionWires(wire, nodes, [], new Set(['g', 'v']));
    expect(plan?.connections).toEqual([wire, { ...wire, target: 'v', targetHandle: 'prompt-in' }]);
  });
  it('reserves finite capacity for the explicitly dragged wire', () => {
    const nodes = [node('b', 'string'), node('a', 'string'), node('g', 'nanoGen')];
    const wire = { ...primary, sourceHandle: 'text', targetHandle: 'prompt' };
    const plan = planSelectionWires(wire, nodes, [], new Set(['a', 'b']));
    expect(plan?.connections).toEqual([wire]);
    expect(plan?.skipped).toEqual([{ nodeId: 'b', code: 'target_at_capacity' }]);
  });
  it('leaves folded handles and connections inside the selection on the ordinary route', () => {
    const nodes = [node('a', 'image'), node('g', 'nanoGen')];
    expect(planSelectionWires(primary, nodes, [], new Set(['a', 'g']))).toBeNull();
    expect(
      planSelectionWires({ ...primary, target: 'card' }, nodes, [], new Set(['a', 'g'])),
    ).toBeNull();
  });
});
