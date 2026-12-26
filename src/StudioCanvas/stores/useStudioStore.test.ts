import { beforeEach, describe, expect, it } from 'bun:test';
import {
  getVideoGeneratorImageReferenceHandle,
  getVideoGeneratorReferenceModes,
  resolveVideoGeneratorModel,
  resolveVideoGeneratorReferenceMode,
  VIDEO_GENERATOR_MODELS,
} from '@continuum/contracts';
import type { Connection, Edge } from '@xyflow/react';
import type { StudioNode } from '../types';
import { validateConnection } from '../utils/isValidConnection';
import { useStudioStore } from './useStudioStore';

describe('useStudioStore', () => {
  beforeEach(() => {
    useStudioStore.setState({
      nodes: [],
      edges: [],
      defaultEdgeType: 'bezier',
    });
  });

  it('should add nodes', () => {
    const node: StudioNode = {
      id: '1',
      position: { x: 0, y: 0 },
      data: { label: 'Node 1' },
      type: 'default',
    };

    useStudioStore.getState().setNodes([node]);
    expect(useStudioStore.getState().nodes).toHaveLength(1);
    expect(useStudioStore.getState().nodes[0]).toEqual(node);
  });

  it('should update node data', () => {
    const node: StudioNode = {
      id: '1',
      position: { x: 0, y: 0 },
      data: { label: 'Node 1', value: 'old' },
      type: 'default',
    };

    useStudioStore.setState({ nodes: [node] });
    useStudioStore.getState().updateNodeData('1', { value: 'new' });

    const updatedNodes = useStudioStore.getState().nodes;
    expect(updatedNodes[0].data.value).toBe('new');
    expect(updatedNodes[0].data.label).toBe('Node 1');
  });

  it('should validate connection limits for NanoGenNode', () => {
    const nodes: StudioNode[] = [
      { id: '1', position: { x: 0, y: 0 }, data: {}, type: 'string' },
      { id: '2', position: { x: 0, y: 0 }, data: {}, type: 'nanoGen' },
    ];
    useStudioStore.getState().setNodes(nodes);

    // First connection to prompt
    const conn1: Connection = {
      source: '1',
      sourceHandle: 'text',
      target: '2',
      targetHandle: 'prompt',
    };
    useStudioStore.getState().onConnect(conn1);
    expect(useStudioStore.getState().edges).toHaveLength(1);

    // Second connection to prompt (should fail)
    const conn2: Connection = {
      source: '1',
      sourceHandle: 'text',
      target: '2',
      targetHandle: 'prompt',
    };
    useStudioStore.getState().onConnect(conn2);
    expect(useStudioStore.getState().edges).toHaveLength(1);
  });

  // Bug #301: a Router with a Text Block wired in showed the badge `Unset` and the body
  // `Connect a source`. `lockedType` was stamped only by a RUN, so a router the user had
  // plainly connected described itself as unconnected until somebody pressed Run.
  it('stamps a router modality when the wire lands, not when a run reaches it', () => {
    useStudioStore.getState().setNodes([
      { id: 'text1', position: { x: 0, y: 0 }, data: { value: 'hello' }, type: 'string' },
      { id: 'route', position: { x: 0, y: 0 }, data: { lockedType: null }, type: 'router' },
    ] as StudioNode[]);

    useStudioStore.getState().onConnect({
      source: 'text1',
      sourceHandle: 'text',
      target: 'route',
      targetHandle: 'in',
    });

    expect(useStudioStore.getState().edges).toHaveLength(1);
    expect(useStudioStore.getState().nodes.find((n) => n.id === 'route')?.data.lockedType).toBe(
      'text',
    );
  });

  // #301 again, on the path the LIVE canvas actually takes. The test above wires the
  // router by hand, so it only ever exercised `onConnect`; a graph rehydrated from
  // canvas_sessions, applied from a template, or written by studio_workflow arrives
  // through setNodes/setEdges with its edges ALREADY there and fires no connection at
  // all. That router mounted reading "Unset" while its unit test stayed green.
  it('stamps a router modality on a graph that arrives already wired', () => {
    useStudioStore.getState().setNodes([
      { id: 'text1', position: { x: 0, y: 0 }, data: { value: 'hello' }, type: 'string' },
      { id: 'route', position: { x: 0, y: 0 }, data: { lockedType: null }, type: 'router' },
    ] as StudioNode[]);
    useStudioStore
      .getState()
      .setEdges([
        { id: 'e1', source: 'text1', sourceHandle: 'text', target: 'route', targetHandle: 'in' },
      ]);

    expect(useStudioStore.getState().nodes.find((n) => n.id === 'route')?.data.lockedType).toBe(
      'text',
    );
  });

  it('should allow valid NanoGenNode connections', () => {
    const nodes: StudioNode[] = [
      { id: 'text1', position: { x: 0, y: 0 }, data: {}, type: 'string' },
      { id: 'img1', position: { x: 0, y: 0 }, data: {}, type: 'image' },
      { id: 'nano', position: { x: 0, y: 0 }, data: {}, type: 'nanoGen' },
    ];
    useStudioStore.getState().setNodes(nodes);

    // Text to Prompt
    useStudioStore.getState().onConnect({
      source: 'text1',
      sourceHandle: 'text',
      target: 'nano',
      targetHandle: 'prompt',
    });

    // Image to Ref Images
    useStudioStore.getState().onConnect({
      source: 'img1',
      sourceHandle: 'image',
      target: 'nano',
      targetHandle: 'ref-image',
    });

    expect(useStudioStore.getState().edges).toHaveLength(2);
  });

  it('should allow only one prompt-in connection', () => {
    const nodes: StudioNode[] = [
      { id: 'text1', position: { x: 0, y: 0 }, data: {}, type: 'string' },
      { id: 'text2', position: { x: 0, y: 0 }, data: {}, type: 'string' },
      { id: 'veo', position: { x: 0, y: 0 }, data: {}, type: 'veoDirector' },
    ];
    useStudioStore.getState().setNodes(nodes);

    useStudioStore.getState().onConnect({
      source: 'text1',
      sourceHandle: 'text',
      target: 'veo',
      targetHandle: 'prompt-in',
    });

    useStudioStore.getState().onConnect({
      source: 'text2',
      sourceHandle: 'text',
      target: 'veo',
      targetHandle: 'prompt-in',
    });

    expect(useStudioStore.getState().edges).toHaveLength(1);
  });

  it('should allow only one negative connection', () => {
    const nodes: StudioNode[] = [
      { id: 'text1', position: { x: 0, y: 0 }, data: {}, type: 'string' },
      { id: 'text2', position: { x: 0, y: 0 }, data: {}, type: 'string' },
      { id: 'veo', position: { x: 0, y: 0 }, data: {}, type: 'veoDirector' },
    ];
    useStudioStore.getState().setNodes(nodes);

    useStudioStore.getState().onConnect({
      source: 'text1',
      sourceHandle: 'text',
      target: 'veo',
      targetHandle: 'negative',
    });

    useStudioStore.getState().onConnect({
      source: 'text2',
      sourceHandle: 'text',
      target: 'veo',
      targetHandle: 'negative',
    });

    expect(useStudioStore.getState().edges).toHaveLength(1);
  });

  it('should enforce connection types', () => {
    const nodes: StudioNode[] = [
      { id: 'image1', position: { x: 0, y: 0 }, data: {}, type: 'image' },
      { id: 'nano', position: { x: 0, y: 0 }, data: {}, type: 'nanoGen' },
    ];
    useStudioStore.getState().setNodes(nodes);

    // Image to Prompt (Invalid: Image -> Text)
    useStudioStore.getState().onConnect({
      source: 'image1',
      sourceHandle: 'image',
      target: 'nano',
      targetHandle: 'prompt',
    });

    expect(useStudioStore.getState().edges).toHaveLength(0);

    // Image to Ref Images (Valid)
    useStudioStore.getState().onConnect({
      source: 'image1',
      sourceHandle: 'image',
      target: 'nano',
      targetHandle: 'ref-image',
    });

    expect(useStudioStore.getState().edges).toHaveLength(1);
  });

  it('should gate video reference mode inputs', () => {
    const nodes: StudioNode[] = [
      { id: 'img1', position: { x: 0, y: 0 }, data: {}, type: 'image' },
      {
        id: 'veo',
        position: { x: 0, y: 0 },
        data: { referenceMode: 'images' },
        type: 'veoDirector',
      },
    ];
    useStudioStore.getState().setNodes(nodes);

    useStudioStore.getState().onConnect({
      source: 'img1',
      sourceHandle: 'image',
      target: 'veo',
      targetHandle: 'ref-images',
    });
    expect(useStudioStore.getState().edges).toHaveLength(1);

    useStudioStore.getState().onConnect({
      source: 'img1',
      sourceHandle: 'image',
      target: 'veo',
      targetHandle: 'first-frame',
    });
    expect(useStudioStore.getState().edges).toHaveLength(1);
  });

  it('should support up to 14 reference images', () => {
    const targetId = 'nano';
    const nodes: StudioNode[] = [
      { id: targetId, position: { x: 0, y: 0 }, data: {}, type: 'nanoGen' },
    ];

    // Create 15 image nodes
    for (let i = 0; i < 15; i++) {
      nodes.push({ id: `img${i}`, position: { x: 0, y: 0 }, data: {}, type: 'image' });
    }
    useStudioStore.getState().setNodes(nodes);

    // Connect 14 images
    for (let i = 0; i < 14; i++) {
      useStudioStore.getState().onConnect({
        source: `img${i}`,
        sourceHandle: 'image',
        target: targetId,
        targetHandle: 'ref-image',
      });
    }
    expect(useStudioStore.getState().edges).toHaveLength(14);

    // Connect 15th image (should fail)
    useStudioStore.getState().onConnect({
      source: 'img14',
      sourceHandle: 'image',
      target: targetId,
      targetHandle: 'ref-image',
    });
    expect(useStudioStore.getState().edges).toHaveLength(14);
  });

  it('should cap Kling Omni image references to 4 when ref video is connected', () => {
    const nodes: StudioNode[] = [
      {
        id: 'kling',
        position: { x: 0, y: 0 },
        data: { model: 'kling-omni', prompt: '' },
        type: 'videoGen',
      } as any,
      { id: 'videoRef', position: { x: 0, y: 0 }, data: { video: '' }, type: 'video' },
      { id: 'img1', position: { x: 0, y: 0 }, data: { image: '' }, type: 'image' },
      { id: 'img2', position: { x: 0, y: 0 }, data: { image: '' }, type: 'image' },
      { id: 'img3', position: { x: 0, y: 0 }, data: { image: '' }, type: 'image' },
      { id: 'img4', position: { x: 0, y: 0 }, data: { image: '' }, type: 'image' },
      { id: 'img5', position: { x: 0, y: 0 }, data: { image: '' }, type: 'image' },
    ];
    useStudioStore.getState().setNodes(nodes);

    useStudioStore.getState().onConnect({
      source: 'videoRef',
      sourceHandle: 'video',
      target: 'kling',
      targetHandle: 'ref-video',
    });

    ['img1', 'img2', 'img3', 'img4', 'img5'].forEach((id) => {
      useStudioStore.getState().onConnect({
        source: id,
        sourceHandle: 'image',
        target: 'kling',
        targetHandle: 'ref-images',
      });
    });

    const refVideoEdges = useStudioStore
      .getState()
      .edges.filter((edge) => edge.targetHandle === 'ref-video');
    const refImageEdges = useStudioStore
      .getState()
      .edges.filter((edge) => edge.targetHandle === 'ref-images');

    expect(refVideoEdges).toHaveLength(1);
    expect(refImageEdges).toHaveLength(4);
  });
});

// ---------------------------------------------------------------------------
// A brand switch used to clear the canvas brand outright. The mounted canvas only
// re-reads it from a prop effect, so every generation after an in-place switch ran
// brand-less and the Backend answered it as a permissions denial.
// ---------------------------------------------------------------------------
describe('resetForBrandSwitch', () => {
  it('clears the graph but carries the brand being switched to', () => {
    useStudioStore.setState({
      brandId: 'brand-a',
      nodes: [{ id: '1', position: { x: 0, y: 0 }, type: 'nanoGen', data: {} } as StudioNode],
    });

    useStudioStore.getState().resetForBrandSwitch('brand-b');

    expect(useStudioStore.getState().brandId).toBe('brand-b');
    expect(useStudioStore.getState().nodes).toEqual([]);
  });

  it('leaves no brand when the switch names none', () => {
    useStudioStore.setState({ brandId: 'brand-a' });

    useStudioStore.getState().resetForBrandSwitch();

    expect(useStudioStore.getState().brandId).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Bug #261: copy/cut carried nodes only, so a pasted group arrived unwired.
// ---------------------------------------------------------------------------
describe('clipboard carries the edges inside the selection', () => {
  const connectedPair = (): { nodes: StudioNode[]; edges: Edge[] } => ({
    nodes: [
      {
        id: 'gen',
        position: { x: 0, y: 0 },
        type: 'nanoGen',
        data: { model: 'nano-banana' },
        selected: true,
      },
      {
        id: 'consumer',
        position: { x: 300, y: 0 },
        type: 'nanoGen',
        data: { model: 'nano-banana' },
        selected: true,
      },
      { id: 'outside', position: { x: 0, y: 300 }, type: 'image', data: { image: '' } },
    ],
    edges: [
      {
        id: 'e-internal',
        source: 'gen',
        sourceHandle: 'image-2',
        target: 'consumer',
        targetHandle: 'ref-image',
      },
      {
        id: 'e-dangling',
        source: 'outside',
        sourceHandle: 'image',
        target: 'consumer',
        targetHandle: 'ref-images',
      },
    ],
  });

  beforeEach(() => {
    const { nodes, edges } = connectedPair();
    useStudioStore.setState({ nodes: [], edges: [], clipboard: [], clipboardEdges: [] });
    useStudioStore.getState().setNodes(nodes);
    useStudioStore.getState().setEdges(edges);
    expect(useStudioStore.getState().edges).toHaveLength(2);
  });

  it('pastes the internal edge with both handles preserved', () => {
    useStudioStore.getState().copySelectedNodes();
    useStudioStore.getState().pasteNodes();

    const state = useStudioStore.getState();
    const pastedNodes = state.nodes.filter((node) => node.selected);
    expect(pastedNodes).toHaveLength(2);

    const pastedIds = new Set(pastedNodes.map((node) => node.id));
    const pastedEdges = state.edges.filter(
      (edge) => pastedIds.has(edge.source) && pastedIds.has(edge.target),
    );
    expect(pastedEdges).toHaveLength(1);
    expect(pastedEdges[0].sourceHandle).toBe('image-2');
    expect(pastedEdges[0].targetHandle).toBe('ref-image');
    // Remapped onto the copies, not left pointing at the originals.
    expect(pastedEdges[0].source).not.toBe('gen');
    expect(pastedEdges[0].target).not.toBe('consumer');
    expect(pastedEdges[0].id).not.toBe('e-internal');
    // The originals and the dangling edge are untouched.
    expect(state.edges.filter((edge) => edge.id === 'e-internal')).toHaveLength(1);
    expect(state.edges.filter((edge) => edge.source === 'outside')).toHaveLength(1);
  });

  it('does not carry an edge with one endpoint outside the selection', () => {
    useStudioStore.getState().copySelectedNodes();
    expect(useStudioStore.getState().clipboardEdges.map((edge) => edge.id)).toEqual(['e-internal']);

    useStudioStore.getState().pasteNodes();
    const state = useStudioStore.getState();
    const pastedIds = new Set(state.nodes.filter((node) => node.selected).map((node) => node.id));
    expect(state.edges.filter((edge) => pastedIds.has(edge.target))).toHaveLength(1);
  });

  it('cut then paste restores the internal edge', () => {
    useStudioStore.getState().cutSelectedNodes();
    expect(useStudioStore.getState().nodes.map((node) => node.id)).toEqual(['outside']);
    expect(useStudioStore.getState().edges).toHaveLength(0);

    useStudioStore.getState().pasteNodes();
    const state = useStudioStore.getState();
    const pastedIds = new Set(state.nodes.filter((node) => node.selected).map((node) => node.id));
    expect(pastedIds.size).toBe(2);
    expect(state.edges).toHaveLength(1);
    expect(state.edges[0].sourceHandle).toBe('image-2');
    expect(state.edges[0].targetHandle).toBe('ref-image');
    expect(pastedIds.has(state.edges[0].source)).toBe(true);
    expect(pastedIds.has(state.edges[0].target)).toBe(true);
  });
});

describe('a copied Video Editor node never shares its project', () => {
  const editor = (id: string, selected = true): StudioNode => ({
    id,
    position: { x: 0, y: 0 },
    type: 'timelineEditor',
    data: {
      items: [],
      videoProjectId: 'project-1',
      videoProductionSeeded: true,
      productionSeed: { recipe: 'storyboard' },
    } as unknown as StudioNode['data'],
    selected,
  });
  const projectOf = (node: StudioNode | undefined) =>
    (node?.data as { videoProjectId?: string } | undefined)?.videoProjectId;

  beforeEach(() => {
    useStudioStore.setState({ nodes: [], edges: [], clipboard: [], clipboardEdges: [] });
    useStudioStore.getState().setNodes([editor('editor')]);
  });

  it('duplicate and copy-paste start their own project and keep the seed', () => {
    useStudioStore.getState().duplicateNode('editor');
    useStudioStore.getState().copySelectedNodes();
    useStudioStore.getState().pasteNodes();
    const copies = useStudioStore.getState().nodes.filter((node) => node.id !== 'editor');
    expect(copies).toHaveLength(2);
    for (const copy of copies) {
      expect(projectOf(copy)).toBeUndefined();
      expect(
        (copy.data as { videoProductionSeeded?: boolean }).videoProductionSeeded,
      ).toBeUndefined();
      expect((copy.data as { productionSeed?: unknown }).productionSeed).toBeDefined();
    }
    expect(projectOf(useStudioStore.getState().nodes.find((node) => node.id === 'editor'))).toBe(
      'project-1',
    );
  });

  it('cut and paste is a move and keeps the project', () => {
    useStudioStore.getState().cutSelectedNodes();
    useStudioStore.getState().pasteNodes();
    const [moved] = useStudioStore.getState().nodes;
    expect(moved?.id).not.toBe('editor');
    expect(projectOf(moved)).toBe('project-1');
  });
});

// ---------------------------------------------------------------------------
// normalizeEdges — legacy handle remapping and survival tests
// These verify the root cause fix: setEdges/setNodes must not silently drop
// edges whose handles need a canonical rename.
// ---------------------------------------------------------------------------
describe('normalizeEdges legacy handle remapping', () => {
  beforeEach(() => {
    useStudioStore.setState({ nodes: [], edges: [] });
  });

  it('refuses a legacy "text" targetHandle on nanoGen — contracts has no such input', () => {
    const nodes: StudioNode[] = [
      { id: 'str1', position: { x: 0, y: 0 }, data: {}, type: 'string' },
      { id: 'nano1', position: { x: 0, y: 0 }, data: {}, type: 'nanoGen' },
    ];
    useStudioStore.getState().setNodes(nodes);

    // Inject a stored edge with the legacy "text" targetHandle.
    useStudioStore.getState().setEdges([
      {
        id: 'e-legacy-text',
        source: 'str1',
        sourceHandle: 'text',
        target: 'nano1',
        targetHandle: 'text',
        type: 'dataType',
      },
    ]);

    expect(useStudioStore.getState().edges).toHaveLength(0);
  });

  it('refuses a legacy "text" targetHandle on videoGen — contracts has no such input', () => {
    const nodes: StudioNode[] = [
      { id: 'str1', position: { x: 0, y: 0 }, data: { model: 'veo-3.1-fast' }, type: 'string' },
      { id: 'vid1', position: { x: 0, y: 0 }, data: { model: 'veo-3.1-fast' }, type: 'videoGen' },
    ];
    useStudioStore.getState().setNodes(nodes);

    useStudioStore.getState().setEdges([
      {
        id: 'e-legacy-vid-text',
        source: 'str1',
        sourceHandle: 'text',
        target: 'vid1',
        targetHandle: 'text',
        type: 'dataType',
      },
    ]);

    expect(useStudioStore.getState().edges).toHaveLength(0);
  });

  it('re-seats a "prompt" edge on videoGen onto the "prompt-in" dot the node draws', () => {
    const nodes: StudioNode[] = [
      { id: 'str1', position: { x: 0, y: 0 }, data: {}, type: 'string' },
      { id: 'vid1', position: { x: 0, y: 0 }, data: { model: 'veo-3.1' }, type: 'videoGen' },
    ];
    useStudioStore.getState().setNodes(nodes);

    useStudioStore.getState().setEdges([
      {
        id: 'e-legacy-prompt',
        source: 'str1',
        sourceHandle: 'text',
        target: 'vid1',
        targetHandle: 'prompt',
        type: 'dataType',
      },
    ]);

    const edges = useStudioStore.getState().edges;
    expect(edges).toHaveLength(1);
    expect(edges[0].targetHandle).toBe('prompt-in');
  });

  it('re-seats a "ref-image" edge on veo-3.1 onto the "ref-images" dot the node draws', () => {
    const nodes: StudioNode[] = [
      { id: 'img1', position: { x: 0, y: 0 }, data: {}, type: 'image' },
      { id: 'vid1', position: { x: 0, y: 0 }, data: { model: 'veo-3.1' }, type: 'videoGen' },
    ];
    useStudioStore.getState().setNodes(nodes);

    useStudioStore.getState().setEdges([
      {
        id: 'e-legacy-ref-image',
        source: 'img1',
        sourceHandle: 'image',
        target: 'vid1',
        targetHandle: 'ref-image',
        type: 'dataType',
      },
    ]);

    const edges = useStudioStore.getState().edges;
    expect(edges).toHaveLength(1);
    expect(edges[0].targetHandle).toBe('ref-images');
  });

  it('keeps a canonical prompt-in edge on videoGen without remapping', () => {
    const nodes: StudioNode[] = [
      { id: 'str1', position: { x: 0, y: 0 }, data: {}, type: 'string' },
      { id: 'vid1', position: { x: 0, y: 0 }, data: { model: 'veo-3.1-fast' }, type: 'videoGen' },
    ];
    useStudioStore.getState().setNodes(nodes);

    useStudioStore.getState().setEdges([
      {
        id: 'e-canonical',
        source: 'str1',
        sourceHandle: 'text',
        target: 'vid1',
        targetHandle: 'prompt-in',
        type: 'dataType',
      },
    ]);

    const edges = useStudioStore.getState().edges;
    expect(edges).toHaveLength(1);
    expect(edges[0].targetHandle).toBe('prompt-in');
  });

  it('detachNodeConnections removes only the target node edges and keeps the node', () => {
    const nodes: StudioNode[] = [
      { id: 'img1', position: { x: 0, y: 0 }, data: {}, type: 'image' },
      { id: 'str1', position: { x: 0, y: 0 }, data: {}, type: 'string' },
      { id: 'nano1', position: { x: 0, y: 0 }, data: {}, type: 'nanoGen' },
    ];
    useStudioStore.getState().setNodes(nodes);
    useStudioStore.getState().setEdges([
      {
        id: 'e-img-nano',
        source: 'img1',
        sourceHandle: 'image',
        target: 'nano1',
        targetHandle: 'ref-image',
        type: 'dataType',
      },
      {
        id: 'e-str-nano',
        source: 'str1',
        sourceHandle: 'text',
        target: 'nano1',
        targetHandle: 'prompt',
        type: 'dataType',
      },
    ]);

    useStudioStore.getState().detachNodeConnections('img1');

    const state = useStudioStore.getState();
    // Node is preserved
    expect(state.nodes.some((n) => n.id === 'img1')).toBe(true);
    // img1's edge is gone; str1's edge to nano1 is intact
    expect(state.edges).toHaveLength(1);
    expect(state.edges[0].id).toBe('e-str-nano');
    // Detached edge id is tracked for sync
    expect(state.deletedEdgeIds).toContain('e-img-nano');
  });

  it('detachNodeConnections is a no-op when the node has no connections', () => {
    const nodes: StudioNode[] = [{ id: 'img1', position: { x: 0, y: 0 }, data: {}, type: 'image' }];
    useStudioStore.getState().setNodes(nodes);
    const snapshotBefore = useStudioStore.getState().history.past.length;

    useStudioStore.getState().detachNodeConnections('img1');

    const state = useStudioStore.getState();
    expect(state.nodes).toHaveLength(1);
    expect(state.edges).toHaveLength(0);
    // No snapshot taken (no change)
    expect(state.history.past.length).toBe(snapshotBefore);
  });

  it('drops an edge whose targetHandle has no valid mapping (genuinely invalid)', () => {
    const nodes: StudioNode[] = [
      { id: 'str1', position: { x: 0, y: 0 }, data: {}, type: 'string' },
      { id: 'nano1', position: { x: 0, y: 0 }, data: {}, type: 'nanoGen' },
    ];
    useStudioStore.getState().setNodes(nodes);

    useStudioStore.getState().setEdges([
      {
        id: 'e-bogus',
        source: 'str1',
        sourceHandle: 'text',
        target: 'nano1',
        targetHandle: 'totally-unknown-handle',
        type: 'dataType',
      },
    ]);

    expect(useStudioStore.getState().edges).toHaveLength(0);
  });

  it('stamps the correct dataType for an audio source connection (was mis-colored as text)', () => {
    const nodes: StudioNode[] = [
      { id: 'audio1', position: { x: 0, y: 0 }, data: {}, type: 'audio' },
      { id: 'str1', position: { x: 0, y: 0 }, data: {}, type: 'string' },
    ];
    useStudioStore.getState().setNodes(nodes);

    useStudioStore.getState().onConnect({
      source: 'audio1',
      sourceHandle: 'audio',
      target: 'str1',
      targetHandle: 'audio',
    });

    const [edge] = useStudioStore.getState().edges;
    expect((edge.data as { dataType?: string } | undefined)?.dataType).toBe('audio');
  });

  it('stamps the correct dataType for a document source connection (was mis-colored as text)', () => {
    const nodes: StudioNode[] = [
      { id: 'doc1', position: { x: 0, y: 0 }, data: {}, type: 'document' },
      { id: 'str1', position: { x: 0, y: 0 }, data: {}, type: 'string' },
    ];
    useStudioStore.getState().setNodes(nodes);

    useStudioStore.getState().onConnect({
      source: 'doc1',
      sourceHandle: 'document',
      target: 'str1',
      targetHandle: 'document',
    });

    const [edge] = useStudioStore.getState().edges;
    expect((edge.data as { dataType?: string } | undefined)?.dataType).toBe('document');
  });
});

// ---------------------------------------------------------------------------
// Video reference mode — handle remapping and mode-driven edge pruning
// ---------------------------------------------------------------------------
describe('video reference mode edge normalization', () => {
  beforeEach(() => {
    useStudioStore.setState({ nodes: [], edges: [] });
  });

  const seed = (videoData: Record<string, unknown>) => {
    const nodes: StudioNode[] = [
      { id: 'img1', position: { x: 0, y: 0 }, data: {}, type: 'image' },
      { id: 'vid1', position: { x: 0, y: 0 }, data: videoData, type: 'videoGen' },
    ];
    useStudioStore.getState().setNodes(nodes);
  };

  const setEdge = (targetHandle: string) => {
    useStudioStore.getState().setEdges([
      {
        id: `e-${targetHandle}`,
        source: 'img1',
        sourceHandle: 'image',
        target: 'vid1',
        targetHandle,
        type: 'dataType',
      },
    ]);
  };

  it('refuses a legacy frame-N handle — contracts has no such input', () => {
    seed({ model: 'veo-3.1-fast', referenceMode: 'frames' });
    setEdge('frame-0');

    expect(useStudioStore.getState().edges).toHaveLength(0);
  });

  it('keeps a first-frame edge on a frames-mode veo-3.1 node', () => {
    seed({ model: 'veo-3.1', referenceMode: 'frames' });
    setEdge('first-frame');

    expect(useStudioStore.getState().edges).toHaveLength(1);
  });

  it('prunes a first-frame edge once the node switches to images mode', () => {
    seed({ model: 'veo-3.1', referenceMode: 'images' });
    setEdge('first-frame');

    expect(useStudioStore.getState().edges).toHaveLength(0);
  });

  it('keeps a ref-images edge on an images-mode veo-3.1-fast node — the mirror', () => {
    seed({ model: 'veo-3.1-fast', referenceMode: 'images' });
    setEdge('ref-images');

    expect(useStudioStore.getState().edges).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Rendered-handle parity — the id the node DRAWS must survive normalizeEdges
// unchanged. These tests inject the handle the rail actually renders rather than
// the canonical id: asserting on 'ref-images' directly is why the regression that
// flipped the rendered id to the singular alias shipped green.
// ---------------------------------------------------------------------------
describe('rendered image-reference handle survives normalization', () => {
  beforeEach(() => {
    useStudioStore.setState({ nodes: [], edges: [] });
  });

  const connectImageTo = (
    node: Pick<StudioNode, 'type' | 'data'>,
    targetHandle: string,
  ): Edge[] => {
    useStudioStore.getState().setNodes([
      { id: 'img1', position: { x: 0, y: 0 }, data: {}, type: 'image' },
      { id: 'vid1', position: { x: 0, y: 0 }, data: node.data, type: node.type },
    ]);
    useStudioStore.getState().setEdges([
      {
        id: 'e-ref',
        source: 'img1',
        sourceHandle: 'image',
        target: 'vid1',
        targetHandle,
        type: 'dataType',
      },
    ]);
    return useStudioStore.getState().edges;
  };

  for (const model of VIDEO_GENERATOR_MODELS) {
    for (const mode of getVideoGeneratorReferenceModes(model)) {
      const rendered = getVideoGeneratorImageReferenceHandle(model, mode);
      if (!rendered) continue;

      it(`${model} in ${mode} mode keeps its rendered '${rendered}' handle`, () => {
        const edges = connectImageTo(
          { type: 'videoGen', data: { model, referenceMode: mode } },
          rendered,
        );

        expect(edges).toHaveLength(1);
        expect(edges[0].targetHandle).toBe(rendered);
      });
    }
  }

  it('does not drop the singular handle pixverse-v6 is the only model to render', () => {
    const edges = connectImageTo({ type: 'videoGen', data: { model: 'pixverse-v6' } }, 'ref-image');

    expect(edges).toHaveLength(1);
    expect(edges[0].targetHandle).toBe('ref-image');
  });

  it('still migrates a legacy singular handle on a plural-rendering model', () => {
    const edges = connectImageTo({ type: 'videoGen', data: { model: 'veo-3.1' } }, 'ref-image');

    expect(edges).toHaveLength(1);
    expect(edges[0].targetHandle).toBe('ref-images');
  });

  it('accepts the handles a legacy veoDirector node renders with no data.model', () => {
    const model = resolveVideoGeneratorModel({ type: 'veoDirector', data: {} });
    const rendered = getVideoGeneratorImageReferenceHandle(
      model,
      resolveVideoGeneratorReferenceMode({ type: 'veoDirector', data: {} }),
    );

    expect(rendered).toBeDefined();
    const edges = connectImageTo({ type: 'veoDirector', data: {} }, rendered as string);

    expect(edges).toHaveLength(1);
    expect(edges[0].targetHandle).toBe(rendered);
  });
});

// ---------------------------------------------------------------------------
// apiRender variable handles — the vocabulary is the template contract stamped on the
// node. Without it contracts (and so the server) knows no variable-* input.
// ---------------------------------------------------------------------------
describe('normalizeEdges apiRender dynamic variable handles', () => {
  beforeEach(() => {
    useStudioStore.setState({ nodes: [], edges: [] });
  });

  const hydrate = (apiRenderData: Record<string, unknown>, edges: Edge[]): Edge[] => {
    useStudioStore.getState().setNodes([
      { id: 'img1', position: { x: 0, y: 0 }, data: {}, type: 'image' },
      { id: 'api1', position: { x: 0, y: 0 }, data: apiRenderData, type: 'apiRender' },
    ] as StudioNode[]);
    useStudioStore.getState().setEdges(edges);
    return useStudioStore.getState().edges;
  };

  const wire = (targetHandle: string): Edge => ({
    id: `e-${targetHandle}`,
    source: 'img1',
    sourceHandle: 'image',
    target: 'api1',
    targetHandle,
    type: 'dataType',
  });

  it('refuses a variable-* edge while the node carries no template contract', () => {
    const edges = hydrate({ label: 'API Render', variables: {} }, [wire('variable-image')]);

    expect(edges).toHaveLength(0);
  });

  it('drops a variable-* edge once the contract is loaded and does not name it', () => {
    const edges = hydrate(
      {
        label: 'API Render',
        templateKey: '166',
        variables: {},
        variableDefinitions: [{ key: 'hero_image', kind: 'image' }],
      },
      [wire('variable-image'), wire('variable-hero_image')],
    );

    expect(edges).toHaveLength(1);
    expect(edges[0].targetHandle).toBe('variable-hero_image');
  });
});

// ---------------------------------------------------------------------------
// The server's arbiter. The Backend judges every canvas edge with the contracts'
// validateConnection (validateWorkflowGraph → validateGraphConnections), so the canvas
// may refuse an edge on handle grounds only when that check does.
// ---------------------------------------------------------------------------
describe('normalizeEdges agrees with the contracts handle check', () => {
  const HANDLE_REFUSALS = ['source_has_no_output', 'unknown_source_port', 'unknown_target_port'];
  const nodes: StudioNode[] = [
    { id: 'str', position: { x: 0, y: 0 }, data: {}, type: 'string' },
    { id: 'img', position: { x: 0, y: 0 }, data: {}, type: 'image' },
    { id: 'note', position: { x: 0, y: 0 }, data: {}, type: 'note' },
    { id: 'nano', position: { x: 0, y: 0 }, data: {}, type: 'nanoGen' },
    { id: 'cut', position: { x: 0, y: 0 }, data: {}, type: 'timelineEditor' },
    { id: 'api', position: { x: 0, y: 0 }, data: {}, type: 'apiRender' },
  ];
  const edge = (
    id: string,
    source: string,
    sourceHandle: string,
    target: string,
    targetHandle: string,
  ): Edge => ({
    id,
    source,
    sourceHandle,
    target,
    targetHandle,
  });
  const cases: Edge[] = [
    edge('ok-prompt', 'str', 'text', 'nano', 'prompt'),
    edge('ok-ref', 'img', 'image', 'nano', 'ref-image'),
    edge('clip-slot', 'img', 'image', 'cut', 'clip-slot-1'),
    edge('note-has-no-output', 'note', 'text', 'nano', 'prompt'),
    edge('bad-source', 'str', 'image', 'nano', 'prompt'),
    edge('bad-target', 'str', 'text', 'nano', 'nope'),
    edge('legacy-text', 'str', 'text', 'nano', 'text'),
    edge('api-without-contract', 'img', 'image', 'api', 'variable-hero'),
  ];

  beforeEach(() => {
    useStudioStore.setState({ nodes, edges: [], deletedEdgeIds: [] });
  });

  for (const candidate of cases) {
    const verdict = validateConnection(candidate, [], nodes);
    const refused = HANDLE_REFUSALS.includes(verdict.code);
    it(`${refused ? 'drops' : 'keeps'} ${candidate.id} (${verdict.code})`, () => {
      useStudioStore.getState().setEdges([candidate]);
      expect(useStudioStore.getState().edges.map((kept) => kept.id)).toEqual(
        refused ? [] : [candidate.id],
      );
    });
  }

  it('names the refused edge in a console warning', () => {
    const warnings: unknown[][] = [];
    const original = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args);
    try {
      useStudioStore.getState().setEdges([edge('e-refused', 'str', 'text', 'nano', 'nope')]);
    } finally {
      console.warn = original;
    }
    expect(warnings.some((args) => String(args[0]).includes('e-refused'))).toBe(true);
  });

  // A refusal is the canvas declining to draw an edge, not the person deleting it: the
  // save sends deleted_edge_ids as tombstones, so one there would delete it for everyone.
  it('never records a refused edge as deleted', () => {
    useStudioStore.getState().setEdges(cases);
    useStudioStore.getState().setNodes(nodes);
    expect(useStudioStore.getState().getDeletedEdgeIds()).toEqual([]);
  });
});

describe('duplicateNode carries the inputs', () => {
  const makeNode = (id: string, type: string): StudioNode =>
    ({ id, type, position: { x: 0, y: 0 }, data: {} }) as StudioNode;

  // Handles are real ones: `setEdges` validates against the node type and silently drops
  // an edge whose handle is not in the allowed set, which would make these pass or fail
  // for a reason that has nothing to do with duplication.
  const intoStack = (id: string, source: string): Edge =>
    ({ id, source, target: 'stack', targetHandle: 'image-in' }) as Edge;

  it('rewires the copy to the same upstream sources', () => {
    const store = useStudioStore.getState();
    store.setNodes([
      makeNode('src-a', 'image'),
      makeNode('src-b', 'image'),
      makeNode('stack', 'layerEditor'),
    ]);
    store.setEdges([intoStack('e1', 'src-a'), intoStack('e2', 'src-b')]);

    useStudioStore.getState().duplicateNode('stack');

    const copy = useStudioStore
      .getState()
      .nodes.find((node) => node.id !== 'stack' && node.type === 'layerEditor');
    expect(copy).toBeDefined();

    // A Layer Editor's source pool is built from EDGES, so a copy with none resolved no
    // pixels at all — layers placed, named, and invisible.
    const intoCopy = useStudioStore.getState().edges.filter((edge) => edge.target === copy?.id);
    expect(intoCopy).toHaveLength(2);
    expect(intoCopy.map((edge) => edge.source).sort()).toEqual(['src-a', 'src-b']);
    expect(intoCopy.every((edge) => edge.targetHandle === 'image-in')).toBe(true);
  });

  it('does NOT carry the outputs — a duplicate is a variant, not a second feed', () => {
    const store = useStudioStore.getState();
    store.setNodes([makeNode('src-a', 'image'), makeNode('stack', 'layerEditor')]);
    store.setEdges([intoStack('e1', 'src-a')]);

    useStudioStore.getState().duplicateNode('src-a');

    const copy = useStudioStore
      .getState()
      .nodes.find((node) => node.id !== 'src-a' && node.type === 'image');
    const outOfCopy = useStudioStore.getState().edges.filter((edge) => edge.source === copy?.id);
    expect(outOfCopy).toHaveLength(0);
  });

  it('leaves the original wired exactly as it was', () => {
    const store = useStudioStore.getState();
    store.setNodes([makeNode('src-a', 'image'), makeNode('stack', 'layerEditor')]);
    store.setEdges([intoStack('e1', 'src-a')]);

    useStudioStore.getState().duplicateNode('stack');

    const intoOriginal = useStudioStore.getState().edges.filter((edge) => edge.target === 'stack');
    expect(intoOriginal).toHaveLength(1);
    expect(intoOriginal[0].source).toBe('src-a');
  });
});

describe('normalizeEdges scales with the edge count', () => {
  // 10,000 limited ref-image edges across 5,000 nanoGen targets. The old pass re-counted
  // every accepted edge for each new one (O(E²), ~seconds here); a per-handle tally is
  // linear and lands in milliseconds.
  it('normalizes 10,000 pooled edges in well under a second', () => {
    const nodes: StudioNode[] = [{ id: 'img', position: { x: 0, y: 0 }, data: {}, type: 'image' }];
    const edges: Edge[] = [];
    for (let i = 0; i < 5000; i++) {
      nodes.push({ id: `nano${i}`, position: { x: 0, y: 0 }, data: {}, type: 'nanoGen' });
      for (let j = 0; j < 2; j++) {
        edges.push({
          id: `e${i}-${j}`,
          source: 'img',
          sourceHandle: 'image',
          target: `nano${i}`,
          targetHandle: 'ref-image',
        });
      }
    }
    useStudioStore.setState({ nodes, edges: [] });

    const started = performance.now();
    useStudioStore.getState().setEdges(edges);
    const elapsed = performance.now() - started;

    expect(useStudioStore.getState().edges).toHaveLength(10_000);
    expect(elapsed).toBeLessThan(300);
  });

  it('still caps a pooled handle at its limit', () => {
    const nodes: StudioNode[] = [
      { id: 'nano', position: { x: 0, y: 0 }, data: {}, type: 'nanoGen' },
      { id: 'img', position: { x: 0, y: 0 }, data: {}, type: 'image' },
    ];
    const edges: Edge[] = Array.from({ length: 20 }, (_, i) => ({
      id: `e${i}`,
      source: 'img',
      sourceHandle: 'image',
      target: 'nano',
      targetHandle: i % 2 === 0 ? 'ref-image' : 'ref-images',
    }));
    useStudioStore.setState({ nodes, edges: [] });
    useStudioStore.getState().setEdges(edges);
    expect(useStudioStore.getState().edges).toHaveLength(14);
  });
});

describe('an agent turn undoes as one step', () => {
  const node = (id: string): StudioNode => ({
    id,
    position: { x: 0, y: 0 },
    data: { label: id },
    type: 'default',
  });

  beforeEach(() => {
    useStudioStore.setState({
      nodes: [node('before')],
      edges: [],
      history: { past: [], future: [] },
      undoGroup: null,
    });
  });

  // What the composer does per patch frame: record the group, then apply the graph.
  const applyAgentPatch = (nodes: StudioNode[]) => {
    const store = useStudioStore.getState();
    store.recordUndoGroup();
    store.setNodes(nodes);
  };

  it('restores the pre-turn graph in one undo, however many patches the turn streamed', () => {
    useStudioStore.getState().beginUndoGroup();
    applyAgentPatch([node('before'), node('a')]);
    applyAgentPatch([node('before'), node('a'), node('b')]);
    applyAgentPatch([node('b')]);

    expect(useStudioStore.getState().history.past).toHaveLength(1);
    useStudioStore.getState().undo();
    expect(useStudioStore.getState().nodes.map((n) => n.id)).toEqual(['before']);
  });

  it('keeps the graph from before the turn even when Realtime applied an edit first', () => {
    useStudioStore.getState().beginUndoGroup();
    // The row broadcast can beat the stream's patch frame; neither may move the checkpoint.
    useStudioStore.getState().setNodes([node('before'), node('a')]);
    applyAgentPatch([node('before'), node('a')]);

    useStudioStore.getState().undo();
    expect(useStudioStore.getState().nodes.map((n) => n.id)).toEqual(['before']);
  });

  it('adds no history for a turn that changed nothing', () => {
    useStudioStore.getState().beginUndoGroup();
    expect(useStudioStore.getState().history.past).toHaveLength(0);
  });

  it('opens a fresh group per turn, so two turns are two steps', () => {
    useStudioStore.getState().beginUndoGroup();
    applyAgentPatch([node('a')]);
    useStudioStore.getState().beginUndoGroup();
    applyAgentPatch([node('b')]);

    useStudioStore.getState().undo();
    expect(useStudioStore.getState().nodes.map((n) => n.id)).toEqual(['a']);
    useStudioStore.getState().undo();
    expect(useStudioStore.getState().nodes.map((n) => n.id)).toEqual(['before']);
  });

  it('records nothing outside a turn', () => {
    applyAgentPatch([node('a')]);
    expect(useStudioStore.getState().history.past).toHaveLength(0);
  });
});

describe('undo and redo round-trip (plan 037)', () => {
  const node = (id: string, label = id): StudioNode => ({
    id,
    position: { x: 0, y: 0 },
    data: { label },
    type: 'default',
  });

  beforeEach(() => {
    useStudioStore.setState({
      nodes: [],
      edges: [],
      history: { past: [], future: [] },
      undoGroup: null,
    });
  });

  const edit = (apply: () => void) => {
    useStudioStore.getState().takeSnapshot();
    apply();
  };

  it('undo restores the snapshot before an edit and redo re-applies it', () => {
    edit(() => useStudioStore.getState().setNodes([node('a')]));
    edit(() => useStudioStore.getState().updateNodeData('a', { label: 'changed' }));
    const changed = useStudioStore.getState().nodes;

    useStudioStore.getState().undo();
    expect(useStudioStore.getState().nodes).toEqual([node('a')]);
    useStudioStore.getState().redo();
    expect(useStudioStore.getState().nodes).toEqual(changed);
  });

  it('undo with no history and redo with no future change nothing', () => {
    useStudioStore.setState({ nodes: [node('a')] });
    const before = useStudioStore.getState().nodes;
    useStudioStore.getState().undo();
    useStudioStore.getState().redo();
    expect(useStudioStore.getState().nodes).toBe(before);
  });

  it('a new edit after an undo clears the redo stack', () => {
    edit(() => useStudioStore.getState().setNodes([node('a')]));
    useStudioStore.getState().undo();
    expect(useStudioStore.getState().history.future).toHaveLength(1);
    edit(() => useStudioStore.getState().setNodes([node('b')]));
    expect(useStudioStore.getState().history.future).toHaveLength(0);
  });
});
