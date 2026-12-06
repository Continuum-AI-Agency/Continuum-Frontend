import { describe, expect, it } from 'bun:test';
import {
  inlinePipelineGraph,
  pipelineInputHandle,
  pipelineNodeDataFrom,
  pipelineOutputHandle,
  readPipelineNodeData,
} from './pipeline-node';
import type { CanvasPipelineMetadata } from './workflow-fragment';
import {
  createNodeData,
  getAllowedSourceHandles,
  getAllowedTargetHandles,
  getStudioPortMetadata,
  validateConnection,
} from './workflow-graph';

const pipelineRow = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Product hero',
  nodes: [
    { id: 'brief', type: 'string', position: { x: 100, y: 50 } },
    { id: 'product', type: 'image', position: { x: 100, y: 300 } },
    { id: 'hero', type: 'nanoGen', position: { x: 500, y: 100 } },
    { id: 'clip', type: 'videoGen', position: { x: 900, y: 100 } },
  ],
  edges: [
    { id: 'e1', source: 'brief', target: 'hero', targetHandle: 'prompt' },
    { id: 'e2', source: 'product', target: 'hero', targetHandle: 'ref-image' },
    { id: 'e3', source: 'hero', target: 'clip', targetHandle: 'first-frame' },
  ],
  pipeline: {
    version: 1,
    kind: 'pipeline',
    familyId: '22222222-2222-4222-8222-222222222222',
    revision: 3,
    inputPorts: [
      { id: 'brief', nodeRef: 'brief', label: 'Brief', origin: 'open' },
      { id: 'product', nodeRef: 'product', dataType: 'image', alsoFeeds: [{ nodeRef: 'clip', handleId: 'ref-image' }] },
    ],
    outputPorts: [
      { id: 'still', nodeRef: 'hero', handleId: 'image', label: 'Hero still' },
      { id: 'reel', nodeRef: 'clip', handleId: 'video' },
    ],
  } as unknown as CanvasPipelineMetadata,
};

const pipelineNode = () => ({
  id: 'p1',
  type: 'pipeline',
  data: createNodeData('pipeline', pipelineNodeDataFrom(pipelineRow)).data,
});

describe('pipelineNodeDataFrom', () => {
  it('pins the family and revision and types every port', () => {
    const data = pipelineNodeDataFrom(pipelineRow);
    expect(data).toMatchObject({
      pipelineId: pipelineRow.id,
      familyId: '22222222-2222-4222-8222-222222222222',
      revision: 3,
      collapsed: true,
    });
    expect(data.inputs).toEqual([
      { id: 'brief', label: 'Brief', kind: 'text', required: true },
      { id: 'product', label: 'product', kind: 'image', required: false },
    ]);
    expect(data.outputs.map((port) => port.kind)).toEqual(['image', 'video']);
  });

  it('falls back to the row id and revision 1 for a pipeline published before revisions', () => {
    const { familyId: _f, revision: _r, ...legacy } = pipelineRow.pipeline;
    const data = pipelineNodeDataFrom({ ...pipelineRow, pipeline: legacy as CanvasPipelineMetadata });
    expect(data.familyId).toBe(pipelineRow.id);
    expect(data.revision).toBe(1);
  });
});

describe('pipeline node wiring', () => {
  it('exposes one handle per declared port, labelled from the port', () => {
    const node = pipelineNode();
    expect(getAllowedTargetHandles(node)).toEqual([
      pipelineInputHandle('brief'),
      pipelineInputHandle('product'),
    ]);
    expect(getAllowedSourceHandles(node)).toEqual([
      pipelineOutputHandle('still'),
      pipelineOutputHandle('reel'),
    ]);
    const inputs = getStudioPortMetadata(node, 'input');
    expect(inputs.map(({ name, dataType, required }) => ({ name, dataType, required }))).toEqual([
      { name: 'Brief', dataType: 'text', required: true },
      { name: 'product', dataType: 'image', required: false },
    ]);
  });

  it('an unpinned pipeline has no handles', () => {
    const node = { id: 'p0', type: 'pipeline', data: createNodeData('pipeline').data };
    expect(getAllowedTargetHandles(node)).toEqual([]);
    expect(getAllowedSourceHandles(node)).toEqual([]);
    expect(readPipelineNodeData(node.data)).toBeNull();
  });

  it('accepts text on a text port and an image on an image port, once each', () => {
    const nodes = [
      pipelineNode(),
      { id: 's', type: 'string', data: { value: 'x' } },
      { id: 'img', type: 'image', data: {} },
    ];
    const text = { source: 's', target: 'p1', targetHandle: 'in:brief' };
    expect(validateConnection(text, [], nodes).code).toBe('valid');
    expect(validateConnection({ ...text, source: 'img' }, [], nodes).valid).toBe(false);
    expect(
      validateConnection({ source: 'img', target: 'p1', targetHandle: 'in:product' }, [], nodes)
        .code,
    ).toBe('valid');
    const taken = [{ id: 'x', ...text }];
    expect(validateConnection({ ...text, source: 'img' }, taken, nodes).valid).toBe(false);
  });

  it('a still output feeds a generator reference, a clip output does not', () => {
    const nodes = [pipelineNode(), { id: 'gen', type: 'nanoGen', data: createNodeData('nanoGen').data }];
    const edge = { source: 'p1', target: 'gen', targetHandle: 'ref-image' };
    expect(validateConnection({ ...edge, sourceHandle: 'out:still' }, [], nodes).code).toBe('valid');
    expect(validateConnection({ ...edge, sourceHandle: 'out:reel' }, [], nodes).valid).toBe(false);
  });
});

describe('inlinePipelineGraph (Detach)', () => {
  const detached = () =>
    inlinePipelineGraph({
      node: { id: 'p1', position: { x: 1000, y: 2000 } },
      pipeline: {
        nodes: pipelineRow.nodes,
        edges: pipelineRow.edges,
        inputPorts: pipelineRow.pipeline.inputPorts,
        outputPorts: pipelineRow.pipeline.outputPorts,
      },
      edges: [
        { id: 'w1', source: 'img', target: 'p1', targetHandle: 'in:product' },
        { id: 'w2', source: 'p1', sourceHandle: 'out:reel', target: 'exp', targetHandle: 'media-in' },
        { id: 'w3', source: 'p1', sourceHandle: 'out:gone', target: 'exp', targetHandle: 'media-in' },
        { id: 'w4', source: 'a', target: 'b' },
      ],
    });

  it('inlines the inner nodes under prefixed ids, moved to where the box stood', () => {
    const { nodes } = detached();
    expect(nodes.map((node) => node.id)).toEqual(['p1-brief', 'p1-product', 'p1-hero', 'p1-clip']);
    expect(nodes[0]?.position).toEqual({ x: 1000, y: 2000 });
    expect(nodes[2]?.position).toEqual({ x: 1400, y: 2050 });
  });

  it('re-points port wires at the nodes behind them and keeps unrelated wires', () => {
    const { edges } = detached();
    expect(edges.filter((edge) => edge.source === 'img')).toEqual([
      { id: 'w1-0', source: 'img', target: 'p1-product', targetHandle: null },
      { id: 'w1-1', source: 'img', target: 'p1-clip', targetHandle: 'ref-image' },
    ]);
    expect(edges.find((edge) => edge.id === 'w2')).toEqual({
      id: 'w2',
      source: 'p1-clip',
      sourceHandle: 'video',
      target: 'exp',
      targetHandle: 'media-in',
    });
    expect(edges.some((edge) => edge.id === 'w3')).toBe(false);
    expect(edges.some((edge) => edge.id === 'w4')).toBe(true);
    expect(edges.filter((edge) => edge.id?.startsWith('p1-e'))).toHaveLength(3);
    expect(edges.every((edge) => edge.source !== 'p1' && edge.target !== 'p1')).toBe(true);
  });
});
