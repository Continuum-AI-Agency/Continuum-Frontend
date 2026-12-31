import { describe, expect, it } from 'bun:test';

import {
  applyOps,
  autoLayout,
  buildWorkflowGraph,
  mergeGraphs,
  namespaceGraphIds,
  nodeIsMissingPrompt,
  resolveConnection,
  unrenderableEdges,
  validateWorkflowGraph,
  type WorkflowEdge,
  type WorkflowNode,
  workflowEditOpSchema,
} from './workflow-builder';

const node = (id: string, type: string, data: Record<string, unknown> = {}) => ({
  id,
  type,
  position: { x: 0, y: 0 },
  data,
});

describe('resolveConnection', () => {
  it('routes a text source into a generator prompt', () => {
    const r = resolveConnection(node('t', 'string'), node('n', 'nanoGen'));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.sourceHandle).toBe('text');
      expect(r.targetHandle).toBe('prompt');
    }
  });

  it('routes an image source into a ref-image handle', () => {
    const r = resolveConnection(node('i', 'image'), node('n', 'nanoGen'));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.targetHandle).toBe('ref-image');
  });

  it('routes an image into a veo-fast first-frame (model gating)', () => {
    const r = resolveConnection(node('i', 'image'), node('v', 'veoFast'));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.targetHandle).toBe('first-frame');
  });

  it('honors a role hint when several handles are valid', () => {
    const r = resolveConnection(
      node('t', 'string'),
      node('v', 'videoGen', { model: 'kling-omni' }),
      { roleHint: 'negative' },
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.targetHandle).toBe('negative');
  });

  it('fails when no compatible handle exists', () => {
    const r = resolveConnection(node('a', 'audio'), node('n', 'nanoGen'));
    expect(r.ok).toBe(false);
  });
});

describe('autoLayout', () => {
  it('places downstream nodes to the right of their sources', () => {
    const nodes = [node('a', 'string'), node('b', 'nanoGen'), node('c', 'veoFast')];
    const edges = [
      { id: 'e1', source: 'a', target: 'b', sourceHandle: 'text', targetHandle: 'prompt' },
      { id: 'e2', source: 'b', target: 'c', sourceHandle: 'image', targetHandle: 'first-frame' },
    ];
    const laid = autoLayout(nodes, edges);
    const x = Object.fromEntries(laid.map((n) => [n.id, n.position.x]));
    expect(x.a).toBeLessThan(x.b);
    expect(x.b).toBeLessThan(x.c);
  });
});

describe('buildWorkflowGraph', () => {
  it('assembles a valid text → image → video pipeline with resolved handles', () => {
    const { graph, errors } = buildWorkflowGraph(
      [
        { ref: 'prompt', type: 'string', data: { value: 'a red sneaker' } },
        { ref: 'img', type: 'nanoGen' },
        // A generator needs a prompt of its own once nothing feeds its prompt
        // handle — the image reaches `vid` on first-frame, not on prompt.
        { ref: 'vid', type: 'veoFast', data: { prompt: 'pan slowly across the sneaker' } },
      ],
      [
        { from_ref: 'prompt', to_ref: 'img' },
        { from_ref: 'img', to_ref: 'vid' },
      ],
    );
    expect(errors).toHaveLength(0);
    expect(graph.nodes).toHaveLength(3);
    expect(graph.edges).toHaveLength(2);
    expect(validateWorkflowGraph(graph).ok).toBe(true);
  });

  it('stamps geometry from the node style so the layout has real boxes to work with', () => {
    const { graph } = buildWorkflowGraph([
      { ref: 'img', type: 'nanoGen', data: { positivePrompt: 'a red sneaker' } },
      { ref: 'vid', type: 'veoFast', data: { prompt: 'pan across it', aspectRatio: '9:16' } },
    ]);
    const portrait = graph.nodes.find((n) => n.id === 'vid');
    expect(portrait?.width).toBeGreaterThan(0);
    expect(portrait?.height).toBeGreaterThan(0);
    // 9:16 is taller than it is wide — the geometry must follow the ratio, not a
    // hardcoded landscape box (the shape bug #230 shipped through this builder).
    expect(portrait?.height).toBeGreaterThan(portrait?.width ?? 0);
    expect(portrait?.width).toBe(portrait?.style?.width);
    expect(portrait?.height).toBe(portrait?.style?.height);
  });

  it('warns about a generator it left without a prompt', () => {
    const { warnings, graph } = buildWorkflowGraph([
      { ref: 'prompt', type: 'string', data: { value: 'a red sneaker' } },
      { ref: 'img', type: 'nanoGen' },
    ]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('img');
    expect(validateWorkflowGraph(graph).ok).toBe(false);
  });

  it('warns about a prompt node it left empty', () => {
    const { warnings } = buildWorkflowGraph([{ ref: 'prompt', type: 'string' }]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('prompt');
  });

  it('stays silent when every generator carries or is wired a prompt', () => {
    const { warnings } = buildWorkflowGraph(
      [
        { ref: 'prompt', type: 'string', data: { value: 'a red sneaker' } },
        { ref: 'img', type: 'nanoGen' },
        { ref: 'own', type: 'nanoGen', data: { positivePrompt: 'its own brief' } },
      ],
      [{ from_ref: 'prompt', to_ref: 'img' }],
    );
    expect(warnings).toHaveLength(0);
  });

  it('reports an error for an impossible connection but still builds the nodes', () => {
    const { graph, errors } = buildWorkflowGraph(
      [
        { ref: 'a', type: 'audio' },
        { ref: 'n', type: 'nanoGen' },
      ],
      [{ from_ref: 'a', to_ref: 'n' }],
    );
    expect(graph.nodes).toHaveLength(2);
    expect(graph.edges).toHaveLength(0);
    expect(errors.length).toBeGreaterThan(0);
  });
});

describe('applyOps', () => {
  const seed = () =>
    buildWorkflowGraph(
      [
        { ref: 'prompt', type: 'string', data: { value: 'hi' } },
        { ref: 'img', type: 'nanoGen' },
      ],
      [{ from_ref: 'prompt', to_ref: 'img' }],
    ).graph;

  it('adds a node and connects it', () => {
    const { graph, errors } = applyOps(seed(), [
      { op: 'add_node', ref: 'vid', type: 'veoFast' },
      { op: 'connect', from: 'img', to: 'vid' },
    ]);
    expect(errors).toHaveLength(0);
    expect(graph.nodes.map((n) => n.id)).toContain('vid');
    expect(graph.edges.some((e) => e.source === 'img' && e.target === 'vid')).toBe(true);
  });

  // QA: "when we create nodes it tends to stack them on top when using the MCP".
  // `makeNode` starts every node at the origin and `applyOps` used to return them there,
  // so a run of add_node ops produced one pile no later layout pass could resolve.
  it('places added nodes clear of each other and of the work already on the canvas', () => {
    const base = seed();
    const { graph } = applyOps(base, [
      { op: 'add_node', ref: 'a', type: 'nanoGen' },
      { op: 'add_node', ref: 'b', type: 'nanoGen' },
      { op: 'add_node', ref: 'c', type: 'veoFast' },
    ]);

    const added = ['a', 'b', 'c'].map((id) => {
      const node = graph.nodes.find((n) => n.id === id);
      if (!node) throw new Error(`${id} was not added`);
      return node;
    });
    expect(added.some((n) => n.position.x === 0 && n.position.y === 0)).toBe(false);
    expect(new Set(added.map((n) => `${n.position.x},${n.position.y}`)).size).toBe(3);

    // Existing work keeps the position the user gave it, and the new block sits below it.
    for (const before of base.nodes) {
      const after = graph.nodes.find((n) => n.id === before.id);
      expect(after?.position).toEqual(before.position);
    }
    const lowestExisting = Math.max(...base.nodes.map((n) => n.position.y));
    expect(Math.min(...added.map((n) => n.position.y))).toBeGreaterThan(lowestExisting);
  });

  it('lays added nodes out along their own wiring, not in one column', () => {
    const { graph } = applyOps(seed(), [
      { op: 'add_node', ref: 'p2', type: 'string', data: { value: 'hi' } },
      { op: 'add_node', ref: 'g2', type: 'nanoGen' },
      { op: 'connect', from: 'p2', to: 'g2' },
    ]);
    const p2 = graph.nodes.find((n) => n.id === 'p2');
    const g2 = graph.nodes.find((n) => n.id === 'g2');
    expect(g2?.position.x).toBeGreaterThan(p2?.position.x ?? 0);
  });

  it("rewires a node's output to a new target", () => {
    const base = applyOps(seed(), [
      { op: 'add_node', ref: 'img2', type: 'nanoGen' },
      { op: 'add_node', ref: 'vid', type: 'veoFast' },
      { op: 'connect', from: 'img', to: 'vid' },
    ]).graph;
    const { graph } = applyOps(base, [
      { op: 'rewire', from: 'img2', to: 'vid', role: 'last-frame' },
    ]);
    const intoVid = graph.edges.filter((e) => e.target === 'vid');
    expect(intoVid.some((e) => e.source === 'img2')).toBe(true);
  });

  it('removes a node and its edges', () => {
    const { graph } = applyOps(seed(), [{ op: 'remove_node', id: 'img' }]);
    expect(graph.nodes.map((n) => n.id)).not.toContain('img');
    expect(graph.edges).toHaveLength(0);
  });

  it('attaches an image asset to an image node and rejects a video asset there', () => {
    const withImg = applyOps(seed(), [{ op: 'add_node', ref: 'ref', type: 'image' }]).graph;
    const ok = applyOps(withImg, [
      {
        op: 'attach_media',
        id: 'ref',
        media: {
          bucket: 'media-library',
          storagePath: 'b/ref.png',
          fileName: 'ref.png',
          mediaKind: 'image',
        },
      },
    ]);
    expect(ok.errors).toHaveLength(0);
    const refNode = ok.graph.nodes.find((n) => n.id === 'ref');
    expect((refNode?.data as Record<string, unknown>).sourcePath).toBe('b/ref.png');

    const bad = applyOps(withImg, [
      {
        op: 'attach_media',
        id: 'ref',
        media: {
          bucket: 'media-library',
          storagePath: 'b/clip.mp4',
          fileName: 'clip.mp4',
          mediaKind: 'video',
        },
      },
    ]);
    expect(bad.errors.length).toBeGreaterThan(0);
  });

  it('keeps the library asset id on the node so the generation stays traceable', () => {
    const withImg = applyOps(seed(), [{ op: 'add_node', ref: 'ref', type: 'image' }]).graph;
    const attached = applyOps(withImg, [
      {
        op: 'attach_media',
        id: 'ref',
        media: {
          assetId: 'asset-77',
          bucket: 'media-library',
          storagePath: 'b/ref.png',
          fileName: 'ref.png',
          mediaKind: 'image',
        },
      },
    ]);
    expect(attached.errors).toHaveLength(0);
    const refNode = attached.graph.nodes.find((n) => n.id === 'ref');
    expect((refNode?.data as Record<string, unknown>).assetId).toBe('asset-77');

    // Re-attaching media that has no library row must not leave the old id behind:
    // the node would credit its generation to an asset it no longer holds.
    const reattached = applyOps(attached.graph, [
      {
        op: 'attach_media',
        id: 'ref',
        media: {
          bucket: 'media-library',
          storagePath: 'b/other.png',
          fileName: 'other.png',
          mediaKind: 'image',
        },
      },
    ]);
    const reattachedNode = reattached.graph.nodes.find((n) => n.id === 'ref');
    expect((reattachedNode?.data as Record<string, unknown>).assetId).toBeUndefined();
  });

  it('marks a node that shows a Library rendition, and clears it for the next media', () => {
    const withImg = applyOps(seed(), [{ op: 'add_node', ref: 'ref', type: 'image' }]).graph;
    const attached = applyOps(withImg, [
      {
        op: 'attach_media',
        id: 'ref',
        media: {
          assetId: 'asset-psd',
          bucket: 'media-previews',
          storagePath: 'b/hero.preview.png',
          fileName: 'hero.psd',
          mediaKind: 'image',
          renditionRole: 'preview_image',
        },
      },
    ]);
    const data = (graph: typeof attached.graph) =>
      graph.nodes.find((n) => n.id === 'ref')?.data as Record<string, unknown>;
    expect(data(attached.graph).renditionRole).toBe('preview_image');

    const reattached = applyOps(attached.graph, [
      {
        op: 'attach_media',
        id: 'ref',
        media: { bucket: 'media-library', storagePath: 'b/a.png', mediaKind: 'image' },
      },
    ]);
    expect(data(reattached.graph).renditionRole).toBeUndefined();
    const detached = applyOps(attached.graph, [{ op: 'detach_media', id: 'ref' }]);
    expect('renditionRole' in data(detached.graph)).toBe(false);
  });

  it('drops the library asset id on detach_media', () => {
    const withImg = applyOps(seed(), [{ op: 'add_node', ref: 'ref', type: 'image' }]).graph;
    const attached = applyOps(withImg, [
      {
        op: 'attach_media',
        id: 'ref',
        media: {
          assetId: 'asset-77',
          bucket: 'media-library',
          storagePath: 'b/ref.png',
          fileName: 'ref.png',
          mediaKind: 'image',
        },
      },
    ]).graph;

    const { graph } = applyOps(attached, [{ op: 'detach_media', id: 'ref' }]);
    const refNode = graph.nodes.find((n) => n.id === 'ref');
    expect((refNode?.data as Record<string, unknown>).assetId).toBeUndefined();
    expect((refNode?.data as Record<string, unknown>).sourcePath).toBeUndefined();
  });

  // `attach_unsplash_photo` names a photo; only the backend may turn that into a url and a
  // credit, so the pure applier refuses it and the resolved form is detach + update_node.
  it('refuses an unresolved Unsplash attach and swaps a resolved photo out cleanly', () => {
    const withImg = applyOps(seed(), [{ op: 'add_node', ref: 'ref', type: 'image' }]).graph;
    expect(
      applyOps(withImg, [{ op: 'attach_unsplash_photo', id: 'ref', photo_id: 'abc' }]).errors[0],
    ).toContain('must be resolved through the Unsplash boundary');

    const photo = applyOps(withImg, [
      { op: 'detach_media', id: 'ref' },
      {
        op: 'update_node',
        id: 'ref',
        data: {
          image: 'https://images.unsplash.com/photo-1?ixid=x',
          sourceUrl: 'https://images.unsplash.com/photo-1?ixid=x',
          attribution: { provider: 'unsplash' },
        },
      },
    ]);
    expect(photo.errors).toEqual([]);
    const data = (graph: typeof photo.graph) =>
      graph.nodes.find((n) => n.id === 'ref')?.data as Record<string, unknown>;
    expect(data(photo.graph).attribution).toEqual({ provider: 'unsplash' });

    const library = applyOps(photo.graph, [
      {
        op: 'attach_media',
        id: 'ref',
        media: { bucket: 'media-library', storagePath: 'b/a.png', mediaKind: 'image' },
      },
    ]).graph;
    expect(data(library).image).toBeUndefined();
    expect(data(library).attribution).toBeUndefined();

    const detached = applyOps(photo.graph, [{ op: 'detach_media', id: 'ref' }]).graph;
    expect('image' in data(detached)).toBe(false);
    expect('attribution' in data(detached)).toBe(false);
  });

  it('accepts an Unsplash photo id and refuses anything shaped like a url', () => {
    expect(
      workflowEditOpSchema.safeParse({ op: 'attach_unsplash_photo', id: 'n', photo_id: 'eOLp_J-1' })
        .success,
    ).toBe(true);
    expect(
      workflowEditOpSchema.safeParse({
        op: 'attach_unsplash_photo',
        id: 'n',
        photo_id: 'https://evil.example/x.jpg',
      }).success,
    ).toBe(false);
  });

  // The asset's real dimensions are known at attach time, so a 9:16 photo must not
  // land in the 1:1 box `image` nodes are born in — the browser only re-snaps when the
  // detected ratio DISAGREES with data.aspectRatio, so a wrong ratio there is permanent.
  it('sizes an image node to the aspect ratio of the asset it just attached', () => {
    const withImg = applyOps(seed(), [{ op: 'add_node', ref: 'ref', type: 'image' }]).graph;
    const { graph, errors } = applyOps(withImg, [
      {
        op: 'attach_media',
        id: 'ref',
        media: {
          bucket: 'media-library',
          storagePath: 'b/tall.png',
          fileName: 'tall.png',
          mediaKind: 'image',
          width: 1080,
          height: 1920,
        },
      },
    ]);

    expect(errors).toEqual([]);
    const refNode = graph.nodes.find((n) => n.id === 'ref');
    expect((refNode?.data as Record<string, unknown>).aspectRatio).toBe('9:16');
    expect(refNode?.style?.height).toBeGreaterThan(refNode?.style?.width ?? 0);
    expect(refNode?.height).toBe(refNode?.style?.height as number);
    expect(refNode?.width).toBe(refNode?.style?.width as number);
  });

  it('leaves the declared aspect ratio alone when the asset has no dimensions', () => {
    const withImg = applyOps(seed(), [{ op: 'add_node', ref: 'ref', type: 'image' }]).graph;
    const { graph } = applyOps(withImg, [
      {
        op: 'attach_media',
        id: 'ref',
        media: {
          bucket: 'media-library',
          storagePath: 'b/ref.png',
          fileName: 'ref.png',
          mediaKind: 'image',
        },
      },
    ]);
    const refNode = graph.nodes.find((n) => n.id === 'ref');
    expect((refNode?.data as Record<string, unknown>).aspectRatio).toBe('1:1');
  });

  // add_node ran its config through coerceNodeConfig and THREW THE CHANGES AWAY, so an
  // invalid key was stored as `{}` with nothing said — a lost placement nobody could see.
  it('rejects an invalid action config on add_node instead of storing {} in silence', () => {
    const { graph, errors } = applyOps(seed(), [
      {
        op: 'add_node',
        ref: 'burn',
        type: 'action',
        data: { actionId: 'image.text', config: { anchor: 'bottom' } },
      },
    ]);

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('burn');
    expect(errors[0]).toContain('anchor');
    const burn = graph.nodes.find((n) => n.id === 'burn');
    expect((burn?.data as { config: Record<string, unknown> }).config).toEqual({});
  });

  it('says nothing when the action config is valid', () => {
    const { errors } = applyOps(seed(), [
      {
        op: 'add_node',
        ref: 'burn',
        type: 'action',
        data: { actionId: 'image.text', config: { anchor: 'bottom-left' } },
      },
    ]);
    expect(errors).toEqual([]);
  });

  it('merges node data on update_node', () => {
    const { graph } = applyOps(seed(), [
      { op: 'update_node', id: 'img', data: { positivePrompt: 'studio light' } },
    ]);
    const img = graph.nodes.find((n) => n.id === 'img');
    expect((img?.data as Record<string, unknown>).positivePrompt).toBe('studio light');
  });
});

describe('validateWorkflowGraph', () => {
  it('flags a dangling edge', () => {
    const result = validateWorkflowGraph({
      nodes: [node('a', 'string')],
      edges: [
        { id: 'e1', source: 'a', target: 'ghost', sourceHandle: 'text', targetHandle: 'prompt' },
      ],
    });
    expect(result.ok).toBe(false);
    expect(result.issues.length).toBeGreaterThan(0);
  });

  it('flags a generator that carries no prompt and has none wired in', () => {
    const result = validateWorkflowGraph({
      nodes: [node('n', 'nanoGen')],
      edges: [],
    });
    expect(result.ok).toBe(false);
    expect(result.issues.map((issue) => issue.code)).toContain('missing_prompt');
    expect(result.issues[0]?.nodeId).toBe('n');
  });

  it('accepts a generator whose prompt arrives over an edge', () => {
    const result = validateWorkflowGraph({
      nodes: [node('t', 'string', { value: 'a red sneaker' }), node('n', 'nanoGen')],
      edges: [{ id: 'e1', source: 't', target: 'n', sourceHandle: 'text', targetHandle: 'prompt' }],
    });
    expect(result.ok).toBe(true);
  });

  it('flags an empty prompt node with nothing feeding it', () => {
    const result = validateWorkflowGraph({ nodes: [node('t', 'string')], edges: [] });
    expect(result.issues.map((issue) => issue.code)).toContain('missing_prompt');
  });

  it('flags an invalid handle pair', () => {
    const result = validateWorkflowGraph({
      nodes: [node('a', 'audio'), node('n', 'nanoGen')],
      edges: [
        { id: 'e1', source: 'a', target: 'n', sourceHandle: 'audio', targetHandle: 'prompt' },
      ],
    });
    expect(result.ok).toBe(false);
  });

  it('reports cycles as edit-time errors with user-facing copy', () => {
    const result = validateWorkflowGraph({
      nodes: [node('a', 'string', { value: 'a' }), node('b', 'string', { value: 'b' })],
      edges: [
        { id: 'a-b', source: 'a', target: 'b', sourceHandle: 'text', targetHandle: 'prompt' },
        { id: 'b-a', source: 'b', target: 'a', sourceHandle: 'text', targetHandle: 'prompt' },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.issues.some((issue) => issue.code === 'cycle')).toBe(true);
    expect(result.issues.every((issue) => issue.severity === 'error')).toBe(true);
  });
});

describe('mergeGraphs', () => {
  const positioned = (id: string, type: string, x: number, y: number) => ({
    id,
    type,
    position: { x, y },
    data: {},
  });

  it('keeps every base node when incoming work is added', () => {
    const base = {
      nodes: [
        positioned('user-brief', 'string', 0, 0),
        positioned('user-image', 'nanoGen', 360, 0),
      ],
      edges: [
        {
          id: 'ue',
          source: 'user-brief',
          target: 'user-image',
          sourceHandle: 'text',
          targetHandle: 'prompt',
        },
      ],
    };
    const incoming = buildWorkflowGraph(
      [
        { ref: 'agent-prompt', type: 'string' },
        { ref: 'agent-image', type: 'nanoGen' },
      ],
      [{ from_ref: 'agent-prompt', to_ref: 'agent-image' }],
    ).graph;

    const graph = mergeGraphs(base, incoming);

    expect(graph.nodes.map((n) => n.id).sort()).toEqual([
      'agent-image',
      'agent-prompt',
      'user-brief',
      'user-image',
    ]);
    expect(graph.edges.map((e) => e.id).sort()).toEqual(
      ['ue', ...incoming.edges.map((e) => e.id)].sort(),
    );
  });

  it('does not disturb the positions the user already arranged', () => {
    const base = { nodes: [positioned('user-brief', 'string', 40, 90)], edges: [] };
    const incoming = buildWorkflowGraph([{ ref: 'agent-prompt', type: 'string' }]).graph;

    const graph = mergeGraphs(base, incoming);

    expect(graph.nodes.find((n) => n.id === 'user-brief')?.position).toEqual({ x: 40, y: 90 });
  });

  it("drops incoming nodes clear of the base so nothing lands on top of the user's work", () => {
    const base = { nodes: [positioned('user-brief', 'string', 0, 500)], edges: [] };
    const incoming = buildWorkflowGraph([{ ref: 'agent-prompt', type: 'string' }]).graph;

    const graph = mergeGraphs(base, incoming);
    const agent = graph.nodes.find((n) => n.id === 'agent-prompt');

    expect(agent?.position.y).toBeGreaterThan(500);
  });

  it('drops new work clear of a base node the incoming graph makes taller', () => {
    const base = { nodes: [positioned('shared', 'nanoGen', 0, 0)], edges: [] };
    const incoming = {
      nodes: [
        { ...positioned('shared', 'nanoGen', 0, 0), style: { width: 320, height: 1200 } },
        positioned('new-work', 'string', 0, 0),
      ],
      edges: [],
    };

    const graph = mergeGraphs(base, incoming);

    expect(graph.nodes.find((n) => n.id === 'shared')?.position).toEqual({ x: 0, y: 0 });
    expect(graph.nodes.find((n) => n.id === 'new-work')?.position.y).toBeGreaterThanOrEqual(1200);
  });

  it('updates a colliding node in place rather than duplicating or dropping it', () => {
    const base = { nodes: [positioned('prompt', 'string', 12, 34)], edges: [] };
    const incoming = buildWorkflowGraph([
      { ref: 'prompt', type: 'string', data: { value: 'agent text' } },
    ]).graph;

    const graph = mergeGraphs(base, incoming);

    expect(graph.nodes).toHaveLength(1);
    expect((graph.nodes[0]?.data as Record<string, unknown>).value).toBe('agent text');
    // Overwriting the node's data must not yank it out from under the user's cursor.
    expect(graph.nodes[0]?.position).toEqual({ x: 12, y: 34 });
  });

  it('merging an empty incoming graph is a no-op', () => {
    const base = { nodes: [positioned('user-brief', 'string', 0, 0)], edges: [] };
    const graph = mergeGraphs(base, { nodes: [], edges: [] });
    expect(graph.nodes.map((n) => n.id)).toEqual(['user-brief']);
  });

  it('merging into an empty canvas keeps the incoming layout untouched', () => {
    const incoming = buildWorkflowGraph(
      [
        { ref: 'a', type: 'string' },
        { ref: 'b', type: 'nanoGen' },
      ],
      [{ from_ref: 'a', to_ref: 'b' }],
    ).graph;

    const graph = mergeGraphs({ nodes: [], edges: [] }, incoming);

    expect(graph.nodes.map((n) => n.position)).toEqual(incoming.nodes.map((n) => n.position));
  });
});

describe('handle resolution honours what the canvas actually renders', () => {
  // VideoGenBlock / VeoFastBlock / OmniGenBlock render `prompt-in`; there is no
  // `prompt` handle in their DOM even though the rules accept the name. A build
  // that resolved to `prompt` would produce an edge attached to nothing on screen.
  it.each([
    ['veoFast', 'veo-3.1-fast'],
    ['videoGen', undefined],
    ['omniGen', undefined],
  ])("routes role 'prompt' on %s to prompt-in", (type, model) => {
    const { graph, errors } = buildWorkflowGraph(
      [
        { ref: 'copy', type: 'string' },
        { ref: 'gen', type, ...(model ? { data: { model } } : {}) },
      ],
      [{ from_ref: 'copy', to_ref: 'gen', role: 'prompt' }],
    );

    expect(errors).toEqual([]);
    expect(graph.edges).toHaveLength(1);
    expect(graph.edges[0].targetHandle).toBe('prompt-in');
  });

  it("still routes role 'prompt' on nanoGen to prompt — that IS its rendered handle", () => {
    const { graph } = buildWorkflowGraph(
      [
        { ref: 'copy', type: 'string' },
        { ref: 'img', type: 'nanoGen' },
      ],
      [{ from_ref: 'copy', to_ref: 'img', role: 'prompt' }],
    );
    expect(graph.edges[0].targetHandle).toBe('prompt');
  });

  it("keeps role 'negative' on the negative handle", () => {
    const { graph } = buildWorkflowGraph(
      [
        { ref: 'avoid', type: 'string' },
        { ref: 'gen', type: 'videoGen' },
      ],
      [{ from_ref: 'avoid', to_ref: 'gen', role: 'negative' }],
    );
    expect(graph.edges[0].targetHandle).toBe('negative');
  });
});

describe('set_timeline', () => {
  const timelineGraph = () =>
    buildWorkflowGraph(
      [
        { ref: 'clip-a', type: 'video' },
        { ref: 'clip-b', type: 'video' },
        { ref: 'still', type: 'image' },
        { ref: 'cut', type: 'timelineEditor' },
      ],
      [
        { from_ref: 'clip-a', to_ref: 'cut' },
        { from_ref: 'clip-b', to_ref: 'cut' },
        { from_ref: 'still', to_ref: 'cut' },
      ],
    ).graph;

  it('seeds an ordered cut from the wired pool and re-arms the manual gate', () => {
    const { graph, errors } = applyOps(timelineGraph(), [
      {
        op: 'set_timeline',
        id: 'cut',
        items: [
          { sourceNodeId: 'clip-b', order: 1, trimStartSec: 2, trimEndSec: 7 },
          { sourceNodeId: 'clip-a', order: 0 },
          {
            sourceNodeId: 'still',
            order: 2,
            kind: 'image',
            durationSec: 3,
            transition: { type: 'crossDissolve', durationSec: 0.5 },
          },
        ],
      },
    ]);

    expect(errors).toEqual([]);
    const editor = graph.nodes.find((n) => n.id === 'cut');
    const items = editor?.data.items as Array<Record<string, unknown>>;
    expect(items.map((i) => i.sourceNodeId)).toEqual(['clip-a', 'clip-b', 'still']);
    expect(items.map((i) => i.order)).toEqual([0, 1, 2]);
    expect(items.every((i) => typeof i.id === 'string' && (i.id as string).length > 0)).toBe(true);
    // The human reviews the agent's cut before it renders.
    expect(editor?.data.committed).toBe(false);
  });

  it('refuses to place a clip that is not wired into media-in', () => {
    const base = timelineGraph();
    const withStranger = {
      ...base,
      nodes: [...base.nodes, { id: 'stranger', type: 'video', position: { x: 0, y: 0 }, data: {} }],
    };

    const { graph, errors } = applyOps(withStranger, [
      {
        op: 'set_timeline',
        id: 'cut',
        items: [
          { sourceNodeId: 'clip-a', order: 0 },
          { sourceNodeId: 'stranger', order: 1 },
        ],
      },
    ]);

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('stranger');
    expect(errors[0]).toContain('media-in');
    // The op is all-or-nothing: a half-applied cut is worse than no cut.
    expect(graph.nodes.find((n) => n.id === 'cut')?.data.items).toEqual([]);
  });

  // A clip from a generator that has not run yet carries no media. Placing it is a
  // legitimate order of work, so this is a WARNING — but silence made a timeline that
  // looked built and rendered empty.
  it('warns when a placed clip carries no media yet, and still lays the cut down', () => {
    const { graph, errors, warnings } = applyOps(timelineGraph(), [
      { op: 'set_timeline', id: 'cut', items: [{ sourceNodeId: 'clip-a', order: 0 }] },
    ]);

    expect(errors).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('clip-a');
    expect(graph.nodes.find((n) => n.id === 'cut')?.data.items).toHaveLength(1);
  });

  it('says nothing about a clip that already carries media', () => {
    const ready = applyOps(timelineGraph(), [
      {
        op: 'attach_media',
        id: 'clip-a',
        media: {
          bucket: 'media-library',
          storagePath: 'b/a.mp4',
          fileName: 'a.mp4',
          mediaKind: 'video',
        },
      },
    ]).graph;

    const { warnings } = applyOps(ready, [
      { op: 'set_timeline', id: 'cut', items: [{ sourceNodeId: 'clip-a', order: 0 }] },
    ]);
    expect(warnings).toEqual([]);
  });

  it('rejects the op on anything that is not a timelineEditor', () => {
    const { errors } = applyOps(timelineGraph(), [
      { op: 'set_timeline', id: 'clip-a', items: [{ sourceNodeId: 'clip-b', order: 0 }] },
    ]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('only timelineEditor');
  });
});

describe('update_node cannot smuggle timeline items', () => {
  it('rejects items via update_node and points at set_timeline', () => {
    const base = buildWorkflowGraph([{ ref: 'cut', type: 'timelineEditor' }]).graph;

    const { graph, errors } = applyOps(base, [
      { op: 'update_node', id: 'cut', data: { items: ['0:clip-a', '1:clip-b'] } },
    ]);

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('set_timeline');
    expect(graph.nodes[0]?.data.items).toEqual([]);
  });

  it('still allows harmless update_node config on a timelineEditor', () => {
    const base = buildWorkflowGraph([{ ref: 'cut', type: 'timelineEditor' }]).graph;
    const { errors, graph } = applyOps(base, [
      { op: 'update_node', id: 'cut', data: { label: 'Reel cut' } },
    ]);
    expect(errors).toEqual([]);
    expect(graph.nodes[0]?.data.label).toBe('Reel cut');
  });
});

describe('update_node coerces video reference modes', () => {
  it('accepts frames on the full Veo 3.1 and reports nothing', () => {
    const base = buildWorkflowGraph([{ ref: 'shot', type: 'veoDirector' }]).graph;

    const { graph, errors } = applyOps(base, [
      { op: 'update_node', id: 'shot', data: { referenceMode: 'frames' } },
    ]);

    expect(errors).toEqual([]);
    expect(graph.nodes[0]?.data.referenceMode).toBe('frames');
  });

  it('coerces a mode the model rejects and warns instead of failing', () => {
    const base = buildWorkflowGraph([{ ref: 'shot', type: 'videoGen' }]).graph;

    const { graph, errors } = applyOps(base, [
      { op: 'update_node', id: 'shot', data: { model: 'veo-3.1-lite', referenceMode: 'images' } },
    ]);

    expect(graph.nodes[0]?.data.referenceMode).toBe('frames');
    expect(errors.join(' ')).toContain('referenceMode');
  });
});

describe('resolveConnection honours the selected reference mode', () => {
  it('routes an image into first-frame on a frames-mode Veo 3.1 node', () => {
    const r = resolveConnection(
      node('img', 'image'),
      node('shot', 'veoDirector', { model: 'veo-3.1', referenceMode: 'frames' }),
      { roleHint: 'first-frame' },
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.targetHandle).toBe('first-frame');
  });

  it('never lands on a frame handle when the node is in images mode', () => {
    const r = resolveConnection(
      node('img', 'image'),
      node('shot', 'veoDirector', { model: 'veo-3.1', referenceMode: 'images' }),
      { roleHint: 'first-frame' },
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(['ref-image', 'ref-images']).toContain(r.targetHandle);
    }
  });
});

// The batch fan-out the toolloop scenario asks for, built in ONE call with no itemType.
// It used to fail on the second edge: a batch with nothing declared and nothing in
// `data.items` had no output modality, so `resolveConnection` found no compatible handle
// and the edge was never created. The lock now derives from what is wired in — the same
// rule the router has — and is stamped onto the node the builder returns.
describe('a batch locks itself to what is wired into it', () => {
  const fanout = (batchData: Record<string, unknown> = {}) =>
    buildWorkflowGraph(
      [
        { ref: 'prompts', type: 'string', data: { value: 'a red sneaker\na blue sneaker' } },
        { ref: 'batch', type: 'batch', data: batchData },
        { ref: 'gen', type: 'nanoGen' },
      ],
      [
        { from_ref: 'prompts', to_ref: 'batch' },
        { from_ref: 'batch', to_ref: 'gen' },
      ],
    );

  it('builds string → batch → nanoGen with no itemType at all', () => {
    const { graph, errors } = fanout();
    expect(errors).toEqual([]);
    expect(graph.edges.map((edge) => `${edge.source}→${edge.target}.${edge.targetHandle}`)).toEqual(
      ['prompts→batch.items', 'batch→gen.prompt'],
    );
    expect(validateWorkflowGraph(graph).ok).toBe(true);
  });

  it('stamps the derived lock onto the node, the way the canvas stamps a router', () => {
    // `materializeBatch` and the node body read `data`, not the edge list, so a graph that
    // only validated would still be a batch nobody downstream could interpret.
    expect(fanout().graph.nodes.find((n) => n.id === 'batch')?.data.itemType).toBe('text');
  });

  it('derives an image lock from an image producer', () => {
    const { graph, errors } = buildWorkflowGraph(
      [
        { ref: 'shot', type: 'image' },
        { ref: 'batch', type: 'batch' },
        { ref: 'gen', type: 'nanoGen' },
      ],
      [
        { from_ref: 'shot', to_ref: 'batch' },
        { from_ref: 'batch', to_ref: 'gen', role: 'ref-images' },
      ],
    );
    expect(errors).toEqual([]);
    expect(graph.nodes.find((n) => n.id === 'batch')?.data.itemType).toBe('image');
  });

  it('leaves an explicit itemType exactly as the caller set it', () => {
    expect(
      fanout({ itemType: 'text' }).graph.nodes.find((n) => n.id === 'batch')?.data.itemType,
    ).toBe('text');
    // Nothing wired, nothing declared: unchanged behaviour, no invented lock. The seeded
    // `null` from createNodeData is left exactly as it was.
    const bare = buildWorkflowGraph([{ ref: 'batch', type: 'batch' }], []);
    expect(bare.graph.nodes[0]?.data.itemType).toBeNull();
  });

  it('locks through an applyOps connect as well as a build', () => {
    const start = buildWorkflowGraph(
      [
        { ref: 'prompts', type: 'string', data: { value: 'one\ntwo' } },
        { ref: 'batch', type: 'batch' },
      ],
      [],
    ).graph;
    const { graph, errors } = applyOps(start, [{ op: 'connect', from: 'prompts', to: 'batch' }]);
    expect(errors).toEqual([]);
    expect(graph.nodes.find((n) => n.id === 'batch')?.data.itemType).toBe('text');
  });
});

// ---------------------------------------------------------------------------
// The 2026-09-15 AI Studio QA pass. Every case below is a bug a human hit on a
// real canvas; none of them had a test.
// ---------------------------------------------------------------------------

describe('a rejected rewire costs the graph nothing', () => {
  const wired = () =>
    applyOps(
      buildWorkflowGraph(
        [
          { ref: 'prompt', type: 'string', data: { value: 'hi' } },
          { ref: 'img', type: 'nanoGen' },
        ],
        [{ from_ref: 'prompt', to_ref: 'img' }],
      ).graph,
      [
        { op: 'add_node', ref: 'vid', type: 'veoFast' },
        { op: 'add_node', ref: 'gen2', type: 'nanoGen' },
        { op: 'add_node', ref: 'sticky', type: 'note' },
        { op: 'connect', from: 'img', to: 'vid' },
        { op: 'connect', from: 'img', to: 'gen2' },
      ],
    ).graph;

  // QA asked for ONE rewire, it was refused, and the node lost all 25 of its outgoing
  // edges (157 → 132) with `persisted: true` and no confirmation. The detach used to run
  // BEFORE the new connection was validated, and nothing rolled it back.
  it('leaves the graph byte-identical when the new connection is refused', () => {
    const base = wired();
    const before = JSON.stringify(base);

    // `note` renders no target handle at all, so this can only be refused.
    const { graph, errors } = applyOps(base, [{ op: 'rewire', from: 'img', to: 'sticky' }]);

    expect(errors).toHaveLength(1);
    expect(JSON.stringify(graph)).toBe(before);
    expect(graph.edges.filter((e) => e.source === 'img')).toHaveLength(2);
  });

  it('still detaches and relands when the new connection IS legal', () => {
    const { graph, errors } = applyOps(wired(), [
      { op: 'rewire', from: 'img', to: 'vid', role: 'last-frame' },
    ]);

    expect(errors).toEqual([]);
    const fromImg = graph.edges.filter((e) => e.source === 'img');
    expect(fromImg).toHaveLength(1);
    expect(fromImg[0]?.target).toBe('vid');
    expect(fromImg[0]?.targetHandle).toBe('last-frame');
  });
});

describe('a role hint the node HAS is binding', () => {
  // The silent fallthrough: `prompt` was occupied, `orderCandidates` only SORTED, so the
  // walk reached `negative` and returned ok. The agent asked for a prompt and got the
  // handle that means the opposite.
  it('refuses a second prompt rather than landing it on negative', () => {
    const { graph, errors } = buildWorkflowGraph(
      [
        { ref: 'a', type: 'string', data: { value: 'hero shot' } },
        { ref: 'b', type: 'string', data: { value: 'also this' } },
        { ref: 'gen', type: 'nanoGen' },
      ],
      [
        { from_ref: 'a', to_ref: 'gen', role: 'prompt' },
        { from_ref: 'b', to_ref: 'gen', role: 'prompt' },
      ],
    );

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('prompt');
    expect(graph.edges).toHaveLength(1);
    expect(graph.edges.every((e) => e.targetHandle !== 'negative')).toBe(true);
  });

  // The other half of the same bug: `hasWiredPrompt` counts only prompt/prompt-in, so the
  // substituted negative edge left the node reported missing_prompt while an edge sat on
  // it that had been ASKED to be its prompt.
  it('never reports missing_prompt on a node holding an edge it asked to be a prompt', () => {
    const { graph } = buildWorkflowGraph(
      [
        { ref: 'a', type: 'string', data: { value: 'hero shot' } },
        { ref: 'b', type: 'string', data: { value: 'also this' } },
        { ref: 'gen', type: 'nanoGen' },
      ],
      [
        { from_ref: 'a', to_ref: 'gen', role: 'prompt' },
        { from_ref: 'b', to_ref: 'gen', role: 'prompt' },
      ],
    );
    const gen = graph.nodes.find((n) => n.id === 'gen');

    expect(gen).toBeDefined();
    if (gen) expect(nodeIsMissingPrompt(gen, graph.edges)).toBe(false);
    expect(graph.edges.some((e) => e.source === 'b')).toBe(false);
  });

  // A role the node does not render stays advisory — see `candidatesForRole`.
  it('still substitutes when the hint names a handle the node does not have', () => {
    const r = resolveConnection(
      node('img', 'image'),
      node('shot', 'veoDirector', { model: 'veo-3.1', referenceMode: 'images' }),
      { roleHint: 'first-frame' },
    );
    expect(r.ok).toBe(true);
  });
});

describe('a headless router resolves its own modality', () => {
  // `sourceModality('router')` reads the STAMPED `data.lockedType`; only the canvas stamps
  // it. So an agent-built router had no modality, every candidate handle failed, and QA got
  // "no compatible handle from router to action" 26 times while build still said ok.
  const chain = (extra: Record<string, unknown> = {}) =>
    buildWorkflowGraph(
      [
        { ref: 'shot', type: 'image' },
        { ref: 'fan', type: 'router', data: extra },
        { ref: 'grade', type: 'action', data: { actionId: 'image.grade' } },
        { ref: 'out', type: 'export' },
      ],
      [
        { from_ref: 'shot', to_ref: 'fan' },
        { from_ref: 'fan', to_ref: 'grade' },
        { from_ref: 'fan', to_ref: 'out' },
      ],
    );

  it('connects router → action and router → export in one build', () => {
    const { graph, errors } = chain();

    expect(errors).toEqual([]);
    expect(graph.edges.map((e) => `${e.source}→${e.target}`).sort()).toEqual([
      'fan→grade',
      'fan→out',
      'shot→fan',
    ]);
  });

  it('stamps the derived lock onto the saved node, the way the canvas would', () => {
    expect(chain().graph.nodes.find((n) => n.id === 'fan')?.data.lockedType).toBe('image');
  });

  it('leaves an explicitly locked router exactly as the caller set it', () => {
    expect(
      chain({ lockedType: 'image' }).graph.nodes.find((n) => n.id === 'fan')?.data.lockedType,
    ).toBe('image');
  });
});

describe('namespaceGraphIds', () => {
  const template = () =>
    buildWorkflowGraph(
      [
        { ref: 'brief', type: 'string', data: { value: 'a sneaker' } },
        { ref: 'gen', type: 'nanoGen' },
      ],
      [{ from_ref: 'brief', to_ref: 'gen' }],
    ).graph;

  it('is a no-op when nothing collides, so ops in the same call can still name the ids', () => {
    const graph = template();
    expect(namespaceGraphIds(graph, new Set(['unrelated']), 'x1')).toBe(graph);
  });

  // QA seeded two library templates that both ship `brief` and `gen`. `mergeGraphs` keys on
  // id and .set() overwrites, so the canvas grew by 2 nodes instead of 4 and generated a
  // woman holding a tablet on a basketball court.
  it('seeding two templates that share ids produces four distinct nodes', () => {
    const first = template();
    const second = namespaceGraphIds(template(), new Set(first.nodes.map((n) => n.id)), 'x1');
    const merged = mergeGraphs(first, second);

    expect(merged.nodes).toHaveLength(4);
    expect(new Set(merged.nodes.map((n) => n.id)).size).toBe(4);
    expect(merged.edges).toHaveLength(2);
    // Each copy keeps its OWN wiring — a namespaced edge must not still point at the
    // original node.
    expect(merged.edges.map((e) => `${e.source}→${e.target}`).sort()).toEqual([
      'brief→gen',
      'x1:brief→x1:gen',
    ]);
  });
});

describe('pipeline port marks', () => {
  const draft = () =>
    buildWorkflowGraph(
      [
        { ref: 'brief', type: 'string', data: { value: 'a mug' } },
        { ref: 'gen', type: 'nanoGen' },
        { ref: 'persona', type: 'element', data: { elementId: 'e-1' } },
      ],
      [{ from_ref: 'brief', to_ref: 'gen' }],
    ).graph;
  const marksOn = (
    graph: { nodes: Array<{ id: string; data: Record<string, unknown> }> },
    id: string,
  ) => graph.nodes.find((n) => n.id === id)?.data.pipelinePorts;

  it('writes an input and an output mark onto node.data.pipelinePorts', () => {
    const { graph, errors } = applyOps(draft(), [
      {
        op: 'mark_port',
        id: 'gen',
        direction: 'input',
        port_id: 'product_photo',
        label: 'Product photo',
        kind: 'image',
        handle_id: 'ref-image',
      },
      { op: 'mark_port', id: 'gen', direction: 'output', port_id: 'ad', label: 'Ad' },
    ]);
    expect(errors).toEqual([]);
    expect(marksOn(graph, 'gen')).toEqual([
      {
        direction: 'input',
        id: 'product_photo',
        label: 'Product photo',
        kind: 'image',
        handleId: 'ref-image',
      },
      { direction: 'output', id: 'ad', label: 'Ad' },
    ]);
  });

  it('re-marking the same port replaces it, and unmark_port removes it', () => {
    const marked = applyOps(draft(), [
      { op: 'mark_port', id: 'gen', direction: 'output', port_id: 'ad', label: 'Ad' },
      { op: 'mark_port', id: 'gen', direction: 'output', port_id: 'ad', label: 'Hero ad' },
    ]).graph;
    expect(marksOn(marked, 'gen')).toEqual([{ direction: 'output', id: 'ad', label: 'Hero ad' }]);
    const cleared = applyOps(marked, [{ op: 'unmark_port', id: 'gen', port_id: 'ad' }]);
    expect(cleared.errors).toEqual([]);
    expect(marksOn(cleared.graph, 'gen')).toBeUndefined();
  });

  it('refuses a handle the node does not have, naming the port and the handles it has', () => {
    const { errors } = applyOps(draft(), [
      {
        op: 'mark_port',
        id: 'gen',
        direction: 'input',
        port_id: 'clip',
        label: 'Clip',
        kind: 'video',
        handle_id: 'ref-video',
      },
    ]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('"Clip" (clip)');
    expect(errors[0]).toContain('ref-video');
    expect(errors[0]).toContain('prompt');
  });

  it('refuses an element input with no categories', () => {
    const { errors } = applyOps(draft(), [
      {
        op: 'mark_port',
        id: 'gen',
        direction: 'input',
        port_id: 'persona',
        label: 'Persona',
        kind: 'element',
        handle_id: 'ref-image',
      },
    ]);
    expect(errors[0]).toContain('element_categories');
  });

  it('refuses a kind that does not match the handle data type', () => {
    const { errors } = applyOps(draft(), [
      {
        op: 'mark_port',
        id: 'gen',
        direction: 'input',
        port_id: 'brief',
        label: 'Brief',
        kind: 'image',
        handle_id: 'prompt',
      },
    ]);
    expect(errors[0]).toContain('"Brief" (brief)');
    expect(errors[0]).toContain('text');
  });

  it('lets a placeholder be the input without a handle, of its own kind only', () => {
    const ok = applyOps(draft(), [
      {
        op: 'mark_port',
        id: 'persona',
        direction: 'input',
        port_id: 'persona',
        label: 'Persona',
        kind: 'element',
        element_categories: ['character'],
      },
    ]);
    expect(ok.errors).toEqual([]);
    const wrong = applyOps(draft(), [
      { op: 'mark_port', id: 'gen', direction: 'input', port_id: 'x', label: 'X', kind: 'text' },
    ]);
    expect(wrong.errors[0]).toContain('handle_id');
  });

  it('refuses pipelinePorts written raw through node data', () => {
    const { errors } = applyOps(draft(), [
      { op: 'update_node', id: 'gen', data: { pipelinePorts: [] } },
    ]);
    expect(errors[0]).toContain('mark_port');
  });

  it('build nodes take the same marks, and refuse a bad one', () => {
    const built = buildWorkflowGraph(
      [
        {
          ref: 'gen',
          type: 'nanoGen',
          ports: [{ direction: 'output', port_id: 'ad', label: 'Ad' }],
        },
        {
          ref: 'bad',
          type: 'nanoGen',
          ports: [
            { direction: 'input', port_id: 'v', label: 'V', kind: 'video', handle_id: 'nope' },
          ],
        },
      ],
      [],
    );
    expect(marksOn(built.graph, 'gen')).toEqual([{ direction: 'output', id: 'ad', label: 'Ad' }]);
    expect(built.errors.some((e) => e.includes('"V" (v)'))).toBe(true);
  });
});

describe('applyOps names every failing op', () => {
  it('reports each refused op by its position and summary', () => {
    const base = buildWorkflowGraph([{ ref: 'gen', type: 'nanoGen' }], []).graph;
    const { failedOps } = applyOps(base, [
      { op: 'rename', id: 'gen', label: 'ok' },
      { op: 'rename', id: 'ghost', label: 'x' },
      { op: 'connect', from: 'gen', to: 'nowhere' },
    ]);
    expect(failedOps.map((f) => f.index)).toEqual([1, 2]);
    expect(failedOps[0]?.reason).toContain('ghost');
  });
});

describe('placing a node an edit wires in', () => {
  it('lands beside its upstream, not below the whole graph', () => {
    const base = buildWorkflowGraph(
      [
        { ref: 'brief', type: 'string', data: { value: 'a mug' } },
        { ref: 'gen', type: 'nanoGen' },
        { ref: 'far', type: 'string', data: { value: 'x' } },
        { ref: 'far2', type: 'nanoGen' },
        { ref: 'far3', type: 'nanoGen' },
      ],
      [{ from_ref: 'brief', to_ref: 'gen' }],
    ).graph;
    const gen = base.nodes.find((n) => n.id === 'gen');
    const { graph } = applyOps(base, [
      { op: 'add_node', ref: 'reel', type: 'veoFast', data: { prompt: 'move' } },
      { op: 'connect', from: 'gen', to: 'reel' },
    ]);
    const reel = graph.nodes.find((n) => n.id === 'reel');
    const lowest = Math.max(...base.nodes.map((n) => n.position.y));
    expect(reel?.position.x).toBeGreaterThan(gen?.position.x ?? 0);
    expect(reel?.position.y).toBeLessThanOrEqual(lowest);
    // Never on top of another node.
    for (const other of graph.nodes) {
      if (other.id === 'reel') continue;
      expect(`${other.position.x},${other.position.y}`).not.toBe(
        `${reel?.position.x},${reel?.position.y}`,
      );
    }
  });
});

describe('unrenderableEdges', () => {
  it('names an edge whose target handle the node does not render, and only the new ones', () => {
    const before = buildWorkflowGraph(
      [
        { ref: 'gen', type: 'nanoGen' },
        { ref: 'p', type: 'string', data: { value: 'x' } },
      ],
      [],
    ).graph;
    const after = {
      ...before,
      edges: [
        {
          id: 'bad',
          source: 'p',
          target: 'gen',
          sourceHandle: 'text',
          targetHandle: 'first-frame',
        },
      ],
    };
    const found = unrenderableEdges(before, after);
    expect(found).toHaveLength(1);
    expect(found[0]?.edgeId).toBe('bad');
    expect(found[0]?.reason).toContain('first-frame');
    expect(unrenderableEdges(after, after)).toEqual([]);
  });
});

describe('direction write-time refusals (plan 079)', () => {
  const ASSET = '11111111-1111-4111-8111-111111111111';
  const sequence = [
    { id: 'lib', durationSec: 1.5, assetId: ASSET },
    { id: 'gen', durationSec: 3, prompt: 'a red door' },
  ];
  const nodes = (shots: unknown[], model = 'veo-3.1-fast') => [
    { ref: 'dir', type: 'direction', data: { sequence: shots } },
    { ref: 'veo', type: 'videoGen', data: { model } },
    { ref: 'cut', type: 'sequence' },
  ];
  const wires = [
    { from_ref: 'dir', to_ref: 'veo' },
    { from_ref: 'dir', to_ref: 'cut' },
    { from_ref: 'veo', to_ref: 'cut' },
  ];

  it('builds the direction → generator → sequence graph with the sequence persisted exactly', () => {
    const built = buildWorkflowGraph(nodes(sequence) as never, wires);
    expect(built.errors).toEqual([]);
    expect(built.graph.nodes.find((node) => node.id === 'dir')?.data.sequence).toEqual(sequence);
    expect(
      built.graph.edges.map((edge) => `${edge.source}.${edge.sourceHandle}→${edge.target}.${edge.targetHandle}`),
    ).toEqual(['dir.shots→veo.prompt-in', 'dir.direction→cut.direction-in', 'veo.video→cut.clips-in']);
    // The wire's data type is what the canvas colours it by: the direction wire is a direction.
    expect(built.graph.edges.map((edge) => (edge.data as { dataType?: string })?.dataType)).toEqual([
      'text',
      'direction',
      'video',
    ]);
  });

  it('refuses a generated shot longer than the wired Veo renders, naming the shot', () => {
    const built = buildWorkflowGraph(
      nodes([...sequence, { id: 'long', durationSec: 9, prompt: 'x' }]) as never,
      wires,
    );
    expect(built.errors).toHaveLength(1);
    expect(built.errors[0]).toContain('shot "long"');
    expect(built.errors[0]).toContain('renders at most 8 s');
    // Omni reaches 30 s, so the same shot is fine on it.
    expect(
      buildWorkflowGraph(
        nodes([...sequence, { id: 'long', durationSec: 9, prompt: 'x' }], 'gemini-omni-flash') as never,
        wires,
      ).errors,
    ).toEqual([]);
  });

  it('refuses a duplicate id and a shot with both prompt and assetId', () => {
    const dup = buildWorkflowGraph(nodes([...sequence, { id: 'gen', durationSec: 1, prompt: 'y' }]) as never, wires);
    expect(dup.errors.join(' ')).toContain('shot #3 · id');
    const both = buildWorkflowGraph(
      nodes([{ id: 'x', durationSec: 1, prompt: 'p', assetId: ASSET }]) as never,
      [],
    );
    expect(both.errors.join(' ')).toContain('shot "x" · assetId');
  });

  it('edit: an update that breaks the length rule or the schema is refused, nothing written', () => {
    const graph = buildWorkflowGraph(nodes(sequence) as never, wires).graph;
    const longer = applyOps(graph, [
      { op: 'update_node', id: 'dir', data: { sequence: [{ id: 'gen', durationSec: 12, prompt: 'x' }] } },
    ]);
    expect(longer.errors.join(' ')).toContain('shot "gen"');
    const invalid = applyOps(graph, [
      { op: 'update_node', id: 'dir', data: { sequence: [{ id: 'a', durationSec: 0.1, prompt: 'x' }] } },
    ]);
    expect(invalid.errors.join(' ')).toContain('shot "a" · durationSec');
    expect(invalid.graph.nodes.find((node) => node.id === 'dir')?.data.sequence).toEqual(sequence);
  });

  it('a direction marks as a direction input with no handle', () => {
    const graph = buildWorkflowGraph(nodes(sequence) as never, wires).graph;
    const marked = applyOps(graph, [
      { op: 'mark_port', id: 'dir', direction: 'input', port_id: 'cut', label: 'Cut', kind: 'direction' },
    ]);
    expect(marked.errors).toEqual([]);
    const wrong = applyOps(graph, [
      { op: 'mark_port', id: 'dir', direction: 'input', port_id: 'cut', label: 'Cut', kind: 'text' },
    ]);
    expect(wrong.errors[0]).toContain('carries direction, not text');
  });
});

describe('autoLayout rows', () => {
  const node = (id: string, height: number): WorkflowNode => ({
    id,
    type: 'string',
    position: { x: 0, y: 0 },
    data: {},
    style: { width: 300, height },
    width: 300,
    height,
  });
  const wire = (source: string, target: string): WorkflowEdge => ({
    id: `${source}-${target}`,
    source,
    target,
  });

  it('sits a node level with the middle of what feeds it, not at the top of its column', () => {
    const laid = autoLayout(
      [node('brief', 100), node('ref', 100), node('element', 100), node('shot', 100)],
      [wire('ref', 'shot'), wire('element', 'shot')],
    );
    const y = Object.fromEntries(laid.map((n) => [n.id, n.position.y]));
    const middle = (id: string) => y[id] + 50;
    expect(middle('shot')).toBe((middle('ref') + middle('element')) / 2);
  });

  it('orders a column by what feeds it and never overlaps two nodes', () => {
    const laid = autoLayout(
      [node('a', 100), node('b', 100), node('fromB', 100), node('fromA', 100)],
      [wire('a', 'fromA'), wire('b', 'fromB')],
    );
    const y = Object.fromEntries(laid.map((n) => [n.id, n.position.y]));
    expect(y.fromA).toBeLessThan(y.fromB);
    expect(y.fromB - y.fromA).toBeGreaterThanOrEqual(100);
  });
});
