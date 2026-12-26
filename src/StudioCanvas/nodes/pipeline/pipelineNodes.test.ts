import { describe, expect, it } from 'bun:test';
import { pipelineInputHandle, pipelineOutputHandle } from '@continuum/contracts';
import type { Edge } from '@xyflow/react';
import type { AiStudioWorkflow } from '@/lib/schemas/aiStudio';
import type { StudioNode } from '../../types';
import {
  detachPipelineNode,
  pipelineNodeDataOf,
  pipelineNodeFor,
  pipelinePinState,
} from './pipelineNodes';

const FAMILY = '22222222-2222-4222-8222-222222222222';

const workflow = (revision = 3): AiStudioWorkflow => ({
  id: '11111111-1111-4111-8111-111111111111',
  brandProfileId: 'brand-1',
  name: 'Product hero',
  nodes: [
    { id: 'brief', type: 'string', position: { x: 100, y: 50 }, data: { value: '' } },
    { id: 'hero', type: 'nanoGen', position: { x: 500, y: 100 }, data: {} },
  ],
  edges: [{ id: 'e1', source: 'brief', target: 'hero', targetHandle: 'prompt' }],
  metadata: {
    pipeline: {
      version: 1,
      kind: 'generation',
      familyId: FAMILY,
      revision,
      inputPorts: [{ id: 'brief', nodeRef: 'brief', label: 'Brief', origin: 'open' }],
      outputPorts: [{ id: 'still', nodeRef: 'hero', handleId: 'image', label: 'Hero still' }],
    },
  },
  createdAt: '2026-12-01T00:00:00.000Z',
});

const plainWorkflow: AiStudioWorkflow = { ...workflow(), metadata: undefined };

const pinOf = (row: AiStudioWorkflow) => {
  const pin = pipelineNodeDataOf(row);
  if (!pin) throw new Error('fixture is not a published pipeline');
  return pin;
};

describe('pipelineNodeDataOf', () => {
  it('pins a published pipeline row to its revision with typed ports', () => {
    expect(pipelineNodeDataOf(workflow())).toMatchObject({
      pipelineId: '11111111-1111-4111-8111-111111111111',
      familyId: FAMILY,
      revision: 3,
      name: 'Product hero',
      inputs: [{ id: 'brief', label: 'Brief', kind: 'text', required: true }],
      outputs: [{ id: 'still', label: 'Hero still', kind: 'image', required: false }],
    });
  });

  it('is null for a saved workflow that was never published', () => {
    expect(pipelineNodeDataOf(plainWorkflow)).toBeNull();
  });
});

describe('pipelineNodeFor', () => {
  it('drops ONE pipeline node carrying the pin and ports at the given point', () => {
    const pin = pinOf(workflow());
    const node = pipelineNodeFor(pin, 'node-1', { x: 40, y: 80 });

    expect(node.id).toBe('node-1');
    expect(node.type).toBe('pipeline');
    expect(node.position).toEqual({ x: 40, y: 80 });
    expect(node.data).toMatchObject({
      pipelineId: pin.pipelineId,
      familyId: FAMILY,
      revision: 3,
      collapsed: true,
      inputs: pin.inputs,
      outputs: pin.outputs,
    });
    expect(node.style).toEqual({ width: 280, height: 180 });
  });
});

describe('pipelinePinState', () => {
  const pin = pinOf(workflow(3));

  it('is current while the row is still at the pinned revision', () => {
    expect(pipelinePinState(pin, [workflow(3)])).toBe('current');
  });

  it('is stale once the row was republished', () => {
    expect(pipelinePinState(pin, [workflow(4)])).toBe('stale');
  });

  it('is missing when the row is gone or no longer a pipeline', () => {
    expect(pipelinePinState(pin, [])).toBe('missing');
    expect(pipelinePinState(pin, [plainWorkflow])).toBe('missing');
  });

  it('is unknown before the rows load', () => {
    expect(pipelinePinState(pin, undefined)).toBe('unknown');
  });
});

describe('detachPipelineNode', () => {
  const box = pipelineNodeFor(pinOf(workflow()), 'p1', { x: 1000, y: 500 });
  const upstream = { id: 'up', type: 'string', position: { x: 0, y: 0 }, data: {} } as StudioNode;
  const downstream = {
    id: 'down',
    type: 'image',
    position: { x: 2000, y: 0 },
    data: {},
  } as StudioNode;
  const edges: Edge[] = [
    { id: 'in', source: 'up', target: 'p1', targetHandle: pipelineInputHandle('brief') },
    { id: 'out', source: 'p1', sourceHandle: pipelineOutputHandle('still'), target: 'down' },
  ];

  it('replaces the box with the inlined graph, placed where the box stood, and rewires it', () => {
    const next = detachPipelineNode({
      node: box,
      graph: { nodes: workflow().nodes as StudioNode[], edges: workflow().edges as Edge[] },
      metadata: workflow().metadata,
      nodes: [upstream, box, downstream],
      edges,
    });
    if (!next) throw new Error('expected a detach');

    expect(next.nodes.map((node) => node.id)).toEqual(['up', 'down', 'p1-brief', 'p1-hero']);
    expect(next.nodes.find((node) => node.id === 'p1-brief')?.position).toEqual({
      x: 1000,
      y: 500,
    });
    const wires = next.edges.map((edge) => [edge.source, edge.target, edge.targetHandle ?? null]);
    expect(wires).toContainEqual(['up', 'p1-brief', null]);
    expect(wires).toContainEqual(['p1-hero', 'down', null]);
    expect(wires).toContainEqual(['p1-brief', 'p1-hero', 'prompt']);
    expect(next.edges.some((edge) => edge.source === 'p1' || edge.target === 'p1')).toBe(false);
  });

  it('refuses a row that is not a published pipeline', () => {
    expect(
      detachPipelineNode({
        node: box,
        graph: { nodes: [], edges: [] },
        metadata: undefined,
        nodes: [box],
        edges: [],
      }),
    ).toBeNull();
  });
});
