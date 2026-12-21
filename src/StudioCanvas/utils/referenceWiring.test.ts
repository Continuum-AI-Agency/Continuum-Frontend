import { describe, expect, it } from 'bun:test';
import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';
import { assetReferenceNode, elementReferenceNode } from './referenceNodes';
import { drawnPorts, mentionAt, referenceConnection, referencePosition } from './referenceWiring';

const position = { x: 0, y: 0 };
const node = (type: string): StudioNode => ({ id: type, type, data: {}, position });
describe('reference routing', () => {
  it('preserves the exact Library version and undoes a new node and edge together', () => {
    const source = assetReferenceNode(
      {
        status: 'success',
        nodeType: 'image',
        assetId: 'asset',
        assetVersionId: 'v3',
        dataUrl: 'data:image/png;base64,AA==',
        mimeType: 'image/png',
        sourcePath: 'preview.png',
        renditionRole: 'preview_image',
      },
      position,
    );
    const target = node('nanoGen');
    const wire = referenceConnection(source, target, [source, target], []);
    expect(wire?.targetHandle).toBe('ref-image');
    useStudioStore.setState({ nodes: [target], edges: [], history: { past: [], future: [] } });
    expect(useStudioStore.getState().connectBatch(wire ? [wire] : [], source)).toBe(true);
    expect(useStudioStore.getState().nodes[1]?.data).toMatchObject({
      assetId: 'asset',
      assetVersionId: 'v3',
      renditionRole: 'preview_image',
    });
    useStudioStore.getState().undo();
    expect(useStudioStore.getState().nodes).toEqual([target]);
    expect(useStudioStore.getState().edges).toHaveLength(0);
  });
  it('preserves Element identity and selects real image, text, and video sockets', () => {
    const element = elementReferenceNode(
      { elementId: 'e1', name: 'Shoe', category: 'product' },
      position,
    );
    expect(element.data.elementId).toBe('e1');
    for (const [source, target, id] of [
      [element, node('string'), 'image'],
      [element, node('omniGen'), 'ref-images'],
      [node('video'), node('hyperframesAgent'), 'video-in'],
      [node('string'), node('videoGen'), 'prompt-in'],
      [node('audio'), node('hyperframesAgent'), 'audio-in'],
    ] as const) {
      expect(referenceConnection(source, target, [source, target], [])?.targetHandle).toBe(id);
    }
  });
  it('never invents negative prompts, hidden variations, or cyclic edges', () => {
    const source = node('string');
    const target = node('nanoGen');
    expect(drawnPorts(target, 'output').map((p) => p.id)).toEqual(['image']);
    expect(
      referenceConnection(
        source,
        target,
        [source, target],
        [{ id: 'text', source: 'other', target: target.id, targetHandle: 'prompt' }],
      ),
    ).toBeNull();
    expect(
      referenceConnection(
        source,
        target,
        [source, target],
        [{ id: 'opposite', source: target.id, target: source.id }],
      ),
    ).toBeNull();
    expect(referenceConnection(node('audio'), target, [node('audio'), target], [])).toBeNull();
  });
  it('leaves ordinary email addresses alone and places successive sources clear of one another', () => {
    expect(mentionAt('email x@y', 8)).toBe(false);
    expect(mentionAt('use @ for', 5)).toBe(true);
    const target = node('string');
    const previous = { ...node('image'), position: referencePosition(target, [target]) };
    expect(referencePosition(target, [target, previous]).y).toBeGreaterThan(200);
  });
});
