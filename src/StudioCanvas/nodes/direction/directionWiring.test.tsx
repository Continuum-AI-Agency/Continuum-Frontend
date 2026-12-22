// A Direction and a Sequence wired the way the contracts handle table says: every edge the
// palette lets a person draw survives the store's normalizeEdges, and the one it must not
// draw (the sequence into a generator's prompt) is dropped.

import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { ReactFlowProvider } from '@xyflow/react';
import type { Edge } from '@xyflow/react';
import { cleanup, render, screen } from '@/components/library/__tests__/renderWithCreativeI18n';

import { ADD_NODE_GROUPS } from '../../components/addNodeCatalog';
import { useStudioStore } from '../../stores/useStudioStore';
import type { StudioNode } from '../../types';
import { createNodeConfig } from '../../utils/createNodeConfig';
import { resolveEdgeDataType } from '../../utils/handleResolution';
import { validateConnection } from '../../utils/isValidConnection';
import { PipelinePortMarks } from '../pipeline/PipelinePortBadge';

const node = (id: string, type: string, extra: Record<string, unknown> = {}): StudioNode =>
  ({ id, type, position: { x: 0, y: 0 }, ...createNodeConfig(type as never), ...extra }) as never;

const edge = (source: string, sourceHandle: string, target: string, targetHandle: string): Edge => ({
  id: `${source}.${sourceHandle}->${target}.${targetHandle}`,
  source,
  sourceHandle,
  target,
  targetHandle,
});

describe('Direction and Sequence on the canvas', () => {
  beforeEach(() => useStudioStore.setState({ nodes: [], edges: [] }));
  afterEach(cleanup);

  it('are offered in the Add palette', () => {
    const rows = ADD_NODE_GROUPS.flatMap((group) => group.rows.map((row) => row.type));
    expect(rows).toContain('direction');
    expect(rows).toContain('sequence');
  });

  it('are born valid: a direction holds a one-shot sequence', () => {
    const { data } = createNodeConfig('direction');
    expect(Array.isArray(data.sequence) && data.sequence.length).toBe(1);
  });

  it('accepts every wire the handle table allows, and normalizeEdges keeps them', () => {
    const nodes = [node('dir', 'direction'), node('gen', 'videoGen'), node('seq', 'sequence')];
    useStudioStore.setState({ nodes });
    const allowed = [
      edge('dir', 'shots', 'gen', 'prompt'),
      edge('dir', 'direction', 'seq', 'direction-in'),
      edge('gen', 'video', 'seq', 'clips-in'),
    ];
    for (const wire of allowed) expect(validateConnection(wire, [], nodes).valid).toBe(true);
    useStudioStore.getState().setEdges(allowed);
    expect(useStudioStore.getState().edges.map((kept) => kept.id)).toEqual(allowed.map((e) => e.id));
  });

  it('refuses the sequence into anything but a Sequence, and a second direction', () => {
    const nodes = [
      node('dir', 'direction'),
      node('dir2', 'direction'),
      node('gen', 'videoGen'),
      node('seq', 'sequence'),
    ];
    const first = edge('dir', 'direction', 'seq', 'direction-in');
    expect(validateConnection(edge('dir', 'direction', 'gen', 'prompt'), [], nodes).valid).toBe(false);
    expect(validateConnection(edge('dir2', 'direction', 'seq', 'direction-in'), [first], nodes).valid).toBe(
      false,
    );
  });

  it('colours the direction wire by its own kind', () => {
    expect(resolveEdgeDataType('direction')).toBe('direction');
    expect(resolveEdgeDataType('shots')).toBe('text');
  });

  it('draws a direction port mark with the direction kind', () => {
    const marked = {
      id: 'dir',
      type: 'direction',
      data: {
        sequence: [],
        pipelinePorts: [{ direction: 'input', id: 'cut', label: 'Cut', kind: 'direction' }],
      },
    };
    render(
      <ReactFlowProvider>
        <PipelinePortMarks node={marked} compact={false} />
      </ReactFlowProvider>,
    );
    const badge = screen.getByText('Cut');
    expect(badge.getAttribute('data-kind')).toBe('direction');
  });
});
