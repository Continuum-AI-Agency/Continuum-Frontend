import { describe, expect, it } from 'bun:test';
import type { Edge } from '@xyflow/react';
import type { StudioNode } from '@/StudioCanvas/types';
import { mergeEdges, mergeNodes } from '../merge-strategy';

describe('mergeNodes', () => {
  it('returns empty array when both local and remote are empty', () => {
    const result = mergeNodes([], [], []);
    expect(result).toEqual([]);
  });

  it('adds remote node to empty local array', () => {
    const remote: StudioNode[] = [
      {
        id: 'node1',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'test' },
      } as StudioNode,
    ];

    const result = mergeNodes([], remote, []);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('node1');
  });

  it('preserves local node not in remote (not yet saved)', () => {
    const local: StudioNode[] = [
      {
        id: 'node-local',
        type: 'string',
        position: { x: 100, y: 100 },
        data: { value: 'local only' },
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'node-remote',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'remote' },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, []);
    expect(result).toHaveLength(2);
    expect(result.find((n) => n.id === 'node-local')).toBeDefined();
    expect(result.find((n) => n.id === 'node-remote')).toBeDefined();
  });

  it('removes node from local via deletedIds', () => {
    const local: StudioNode[] = [
      {
        id: 'node1',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'test' },
      } as StudioNode,
      {
        id: 'node2',
        type: 'string',
        position: { x: 100, y: 100 },
        data: { value: 'test2' },
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'node1',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'test' },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, ['node2']);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('node1');
    expect(result.find((n) => n.id === 'node2')).toBeUndefined();
  });

  it('preserves selected state from local node during merge', () => {
    const local: StudioNode[] = [
      {
        id: 'node1',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'old value' },
        selected: true,
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'node1',
        type: 'string',
        position: { x: 50, y: 50 },
        data: { value: 'new value' },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, []);
    expect(result).toHaveLength(1);
    expect(result[0].position).toEqual({ x: 50, y: 50 });
    expect(result[0].data).toEqual({ value: 'new value' });
    expect(result[0].selected).toBe(true);
  });

  it('preserves dragging state from local node during merge', () => {
    const local: StudioNode[] = [
      {
        id: 'node1',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'test' },
        dragging: true,
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'node1',
        type: 'string',
        position: { x: 100, y: 100 },
        data: { value: 'test' },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, []);
    expect(result[0].dragging).toBe(true);
  });

  it('preserves isExecuting state from local node during merge', () => {
    const local: StudioNode[] = [
      {
        id: 'node1',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'old', isExecuting: true },
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'node1',
        type: 'string',
        position: { x: 50, y: 50 },
        data: { value: 'new' },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, []);
    expect(result[0].data.value).toBe('new');
    expect((result[0].data as any).isExecuting).toBe(true);
  });

  it('keeps local isExecuting when remote sends stale false flags', () => {
    const local: StudioNode[] = [
      {
        id: 'node1',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'local', isExecuting: true, isComplete: false },
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'node1',
        type: 'string',
        position: { x: 10, y: 10 },
        data: { value: 'remote', isExecuting: false, isComplete: false },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, []);
    expect((result[0].data as any).isExecuting).toBe(true);
    expect((result[0].data as any).isComplete).toBe(false);
  });

  it('keeps local isComplete when remote sends stale false and is not executing', () => {
    const local: StudioNode[] = [
      {
        id: 'node1',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'local', isExecuting: false, isComplete: true },
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'node1',
        type: 'string',
        position: { x: 10, y: 10 },
        data: { value: 'remote', isExecuting: false, isComplete: false },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, []);
    expect((result[0].data as any).isComplete).toBe(true);
  });

  it('lets remote completion win over local executing state', () => {
    const local: StudioNode[] = [
      {
        id: 'node1',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'local', isExecuting: true, isComplete: false },
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'node1',
        type: 'string',
        position: { x: 10, y: 10 },
        data: { value: 'remote', isExecuting: false, isComplete: true },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, []);
    expect((result[0].data as any).isComplete).toBe(true);
    expect((result[0].data as any).isExecuting).toBe(false);
  });

  it('updates existing node from remote (LWW)', () => {
    const local: StudioNode[] = [
      {
        id: 'node1',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'old' },
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'node1',
        type: 'string',
        position: { x: 200, y: 200 },
        data: { value: 'new' },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, []);
    expect(result).toHaveLength(1);
    expect(result[0].position).toEqual({ x: 200, y: 200 });
    expect(result[0].data).toEqual({ value: 'new' });
  });

  it('preserves local media payload when remote snapshot strips encoded data', () => {
    const local: StudioNode[] = [
      {
        id: 'image-1',
        type: 'image',
        position: { x: 0, y: 0 },
        data: {
          image: 'data:image/png;base64,abc123',
          fileName: 'ref.png',
          referenceType: 'product',
        },
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'image-1',
        type: 'image',
        position: { x: 10, y: 10 },
        data: {
          fileName: 'ref.png',
          referenceType: 'product',
        },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, []);
    expect((result[0].data as any).image).toBe('data:image/png;base64,abc123');
    expect(result[0].position).toEqual({ x: 10, y: 10 });
  });

  it('preserves local document contents when remote snapshot contains metadata only', () => {
    const local: StudioNode[] = [
      {
        id: 'doc-1',
        type: 'document',
        position: { x: 0, y: 0 },
        data: {
          documents: [{ name: 'brief.txt', content: 'important context', type: 'txt' }],
        },
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'doc-1',
        type: 'document',
        position: { x: 5, y: 5 },
        data: {
          documents: [{ name: 'brief.txt', content: '', type: 'txt' }],
        },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, []);
    expect((result[0].data as any).documents?.[0]?.content).toBe('important context');
    expect(result[0].position).toEqual({ x: 5, y: 5 });
  });

  it('applies remote generated output when remote provides a new value', () => {
    const local: StudioNode[] = [
      {
        id: 'gen-1',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: {
          generatedImage: 'data:image/png;base64,old',
          isComplete: true,
        },
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'gen-1',
        type: 'nanoGen',
        position: { x: 1, y: 1 },
        data: {
          generatedImage: 'data:image/png;base64,new',
          isComplete: true,
        },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, []);
    expect((result[0].data as any).generatedImage).toBe('data:image/png;base64,new');
  });

  it('preserves local generated output when remote omits it', () => {
    const local: StudioNode[] = [
      {
        id: 'gen-2',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: {
          generatedImage: 'data:image/png;base64,keep',
          isComplete: true,
        },
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'gen-2',
        type: 'nanoGen',
        position: { x: 2, y: 2 },
        data: {
          isComplete: true,
        },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, []);
    expect((result[0].data as any).generatedImage).toBe('data:image/png;base64,keep');
  });

  it('preserves local generated video when remote omits output payload', () => {
    const local: StudioNode[] = [
      {
        id: 'gen-video-1',
        type: 'veoDirector',
        position: { x: 0, y: 0 },
        data: {
          generatedVideo: 'data:video/mp4;base64,keep-video',
          isComplete: true,
        },
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'gen-video-1',
        type: 'veoDirector',
        position: { x: 3, y: 3 },
        data: {
          isComplete: true,
        },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, []);
    expect((result[0].data as any).generatedVideo).toBe('data:video/mp4;base64,keep-video');
  });

  it('preserves local reference video when remote snapshot contains metadata only', () => {
    const local: StudioNode[] = [
      {
        id: 'video-ref-1',
        type: 'video',
        position: { x: 0, y: 0 },
        data: {
          video: 'data:video/mp4;base64,reference-video',
          fileName: 'reference.mp4',
        },
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'video-ref-1',
        type: 'video',
        position: { x: 4, y: 4 },
        data: {
          fileName: 'reference.mp4',
        },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, []);
    expect((result[0].data as any).video).toBe('data:video/mp4;base64,reference-video');
    expect((result[0].data as any).fileName).toBe('reference.mp4');
  });

  it('preserves local frame media when remote frameList strips src values', () => {
    const local: StudioNode[] = [
      {
        id: 'veo-frames-1',
        type: 'veoFast',
        position: { x: 0, y: 0 },
        data: {
          frameList: [
            { id: 'f1', src: 'data:image/png;base64,frame1', type: 'image' },
            { id: 'f2', src: 'data:image/png;base64,frame2', type: 'image' },
          ],
        },
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'veo-frames-1',
        type: 'veoFast',
        position: { x: 6, y: 6 },
        data: {
          frameList: [
            { id: 'f1', type: 'image' },
            { id: 'f2', type: 'image' },
          ],
        },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, []);
    expect((result[0].data as any).frameList?.[0]?.src).toBe('data:image/png;base64,frame1');
    expect((result[0].data as any).frameList?.[1]?.src).toBe('data:image/png;base64,frame2');
  });

  it('preserves local generator prompt when remote payload sends prompt as empty', () => {
    const local: StudioNode[] = [
      {
        id: 'gen-prompt-1',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: {
          positivePrompt: 'cinematic product shot with shallow depth of field',
        },
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'gen-prompt-1',
        type: 'nanoGen',
        position: { x: 10, y: 10 },
        data: {
          positivePrompt: '',
        },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, []);
    expect((result[0].data as any).positivePrompt).toBe(
      'cinematic product shot with shallow depth of field',
    );
    expect(result[0].position).toEqual({ x: 10, y: 10 });
  });

  it('applies remote generator prompt when remote payload has a non-empty update', () => {
    const local: StudioNode[] = [
      {
        id: 'gen-prompt-2',
        type: 'veoDirector',
        position: { x: 0, y: 0 },
        data: {
          prompt: 'old storyboard prompt',
        },
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'gen-prompt-2',
        type: 'veoDirector',
        position: { x: 20, y: 20 },
        data: {
          prompt: 'new storyboard prompt with camera movement',
        },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, []);
    expect((result[0].data as any).prompt).toBe('new storyboard prompt with camera movement');
    expect(result[0].position).toEqual({ x: 20, y: 20 });
  });

  // The Text Block writes its prompt to `value`, which was missing from the
  // rich-text key list — so a snapshot that arrived without it emptied the box
  // the user was writing in.
  it('preserves the local text block prompt when remote sends value as empty', () => {
    const local: StudioNode[] = [
      {
        id: 'string-1',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'a long prompt the user is halfway through writing' },
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'string-1',
        type: 'string',
        position: { x: 30, y: 30 },
        data: { value: '' },
      } as StudioNode,
    ];

    const result = mergeNodes(local, remote, []);
    expect((result[0].data as any).value).toBe('a long prompt the user is halfway through writing');
    expect(result[0].position).toEqual({ x: 30, y: 30 });
  });

  it('still applies a remote text block prompt when the peer actually wrote one', () => {
    const local: StudioNode[] = [
      {
        id: 'string-2',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'old text' },
      } as StudioNode,
    ];

    const remote: StudioNode[] = [
      {
        id: 'string-2',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'text a collaborator typed' },
      } as StudioNode,
    ];

    expect((mergeNodes(local, remote, [])[0].data as any).value).toBe('text a collaborator typed');
  });
});

describe('mergeEdges', () => {
  it('returns empty array when both local and remote are empty', () => {
    const result = mergeEdges([], [], []);
    expect(result).toEqual([]);
  });

  it('adds remote edge to empty local array', () => {
    const remote: Edge[] = [
      {
        id: 'edge1',
        source: 'node1',
        target: 'node2',
      },
    ];

    const result = mergeEdges([], remote, []);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('edge1');
  });

  it('preserves local edge not in remote', () => {
    const local: Edge[] = [
      {
        id: 'edge-local',
        source: 'node1',
        target: 'node2',
      },
    ];

    const remote: Edge[] = [
      {
        id: 'edge-remote',
        source: 'node3',
        target: 'node4',
      },
    ];

    const result = mergeEdges(local, remote, []);
    expect(result).toHaveLength(2);
    expect(result.find((e) => e.id === 'edge-local')).toBeDefined();
    expect(result.find((e) => e.id === 'edge-remote')).toBeDefined();
  });

  it('removes edge from local via deletedIds', () => {
    const local: Edge[] = [
      { id: 'edge1', source: 'node1', target: 'node2' },
      { id: 'edge2', source: 'node3', target: 'node4' },
    ];

    const remote: Edge[] = [{ id: 'edge1', source: 'node1', target: 'node2' }];

    const result = mergeEdges(local, remote, ['edge2']);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('edge1');
  });

  it('preserves selected state from local edge during merge', () => {
    const local: Edge[] = [
      {
        id: 'edge1',
        source: 'node1',
        target: 'node2',
        selected: true,
      },
    ];

    const remote: Edge[] = [
      {
        id: 'edge1',
        source: 'node1',
        target: 'node3',
      },
    ];

    const result = mergeEdges(local, remote, []);
    expect(result[0].target).toBe('node3');
    expect(result[0].selected).toBe(true);
  });
});

describe('identity across an unchanged remote write', () => {
  const local = {
    id: 'n1',
    type: 'nanoGen',
    position: { x: 10, y: 20 },
    measured: { width: 300, height: 200 },
    selected: true,
    data: { positivePrompt: 'a cat', inputs: [{ src: 'https://x/y.png' }] },
  } as unknown as StudioNode;
  const remoteCopy = () =>
    JSON.parse(
      JSON.stringify({ id: 'n1', type: 'nanoGen', position: { x: 10, y: 20 }, data: local.data }),
    ) as StudioNode;

  it('keeps the canvas own node object when the row says the same thing', () => {
    const [merged] = mergeNodes([local], [remoteCopy()], []);
    expect(merged).toBe(local);
  });

  it('hands over a new object when the row changed the node', () => {
    const moved = { ...remoteCopy(), position: { x: 99, y: 20 } } as StudioNode;
    const [merged] = mergeNodes([local], [moved], []);
    expect(merged).not.toBe(local);
    expect(merged.position).toEqual({ x: 99, y: 20 });
    expect(merged.selected).toBe(true);
  });

  it('keeps an unchanged edge and replaces a changed one', () => {
    const edge = { id: 'e1', source: 'a', target: 'b', targetHandle: 'prompt' } as Edge;
    expect(mergeEdges([edge], [JSON.parse(JSON.stringify(edge))], [])[0]).toBe(edge);
    expect(mergeEdges([edge], [{ ...edge, targetHandle: 'negative' }], [])[0]).not.toBe(edge);
  });
});

describe('mergeNodes identity', () => {
  const node = (data: Record<string, unknown>) =>
    ({ id: 'n1', type: 'string', position: { x: 0, y: 0 }, data }) as StudioNode;

  it('keeps the local object when a remote key is undefined and the local one is missing', () => {
    const local = [node({ value: 'a', tags: ['x'] })];
    const result = mergeNodes(local, [node({ value: 'a', tags: ['x'], extra: undefined })], []);
    expect(result[0]).toBe(local[0]);
  });

  it('takes the remote node when it adds a key with a value', () => {
    const local = [node({ value: 'a' })];
    const result = mergeNodes(local, [node({ value: 'a', extra: 1 })], []);
    expect(result[0]).not.toBe(local[0]);
    expect(result[0].data).toEqual({ value: 'a', extra: 1 });
  });

  it('takes the remote node when an array grows', () => {
    const local = [node({ tags: ['x'] })];
    const result = mergeNodes(local, [node({ tags: ['x', 'y'] })], []);
    expect(result[0]).not.toBe(local[0]);
  });
});

describe('a remote write during a local drag', () => {
  const node = (position: { x: number; y: number }, data: Record<string, unknown>) =>
    ({ id: 'n1', type: 'string', position, data }) as StudioNode;

  it('keeps the dragged node under the pointer and still merges the remote data', () => {
    const local = [{ ...node({ x: 400, y: 300 }, { value: 'mine' }), dragging: true }];
    const [merged] = mergeNodes(local, [node({ x: 0, y: 0 }, { value: 'theirs' })], []);
    expect(merged.position).toEqual({ x: 400, y: 300 });
    expect(merged.data.value).toBe('theirs');
  });

  it('takes the remote position once the node is no longer being dragged', () => {
    const local = [{ ...node({ x: 400, y: 300 }, { value: 'mine' }), dragging: false }];
    const [merged] = mergeNodes(local, [node({ x: 0, y: 0 }, { value: 'mine' })], []);
    expect(merged.position).toEqual({ x: 0, y: 0 });
  });
});

describe('Library stamps the row does not carry yet', () => {
  // LibraryContextSync stamps these locally and lets them ride the next save, so a remote
  // row (an agent, a peer) arrives without them. Dropping them made every such node a new
  // object on every merge, and the sync then re-stamped it: two re-renders per node.
  const stamped = {
    id: 'n1',
    type: 'image',
    position: { x: 0, y: 0 },
    data: {
      assetId: 'a1',
      libraryAckReviewStatus: 'approved',
      libraryLineagePinnedFor: 'v1',
    },
  } as StudioNode;

  it('keeps the local object when the row is the same node without the stamps', () => {
    const remote = { ...stamped, data: { assetId: 'a1' } } as StudioNode;
    expect(mergeNodes([stamped], [remote], [])[0]).toBe(stamped);
  });

  it('takes a stamp the row does carry', () => {
    const remote = {
      ...stamped,
      data: { ...stamped.data, libraryAckReviewStatus: 'changes_requested' },
    } as StudioNode;
    expect(mergeNodes([stamped], [remote], [])[0].data.libraryAckReviewStatus).toBe(
      'changes_requested',
    );
  });
});
