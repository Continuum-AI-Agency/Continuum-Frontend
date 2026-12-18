import { describe, expect, it } from 'bun:test';
import type { Edge } from '@xyflow/react';
import type { StudioNode } from '../types';
import type { NodeOutput } from '../types/execution';
import { buildNanoGenPayload, toBackendPayload } from './buildNodePayload';

const imageNode = (id: string): StudioNode =>
  ({
    id,
    type: 'image',
    position: { x: 0, y: 0 },
    data: { referenceType: 'default' },
  }) as unknown as StudioNode;

const nanoNode = (id: string): StudioNode =>
  ({
    id,
    type: 'nanoGen',
    position: { x: 0, y: 0 },
    data: { positivePrompt: 'a cat', model: 'nano-banana' },
  }) as unknown as StudioNode;

const refEdge = (source: string, target: string): Edge =>
  ({ id: `${source}->${target}`, source, target, targetHandle: 'ref-image' }) as Edge;

describe('buildNanoGenPayload reference handling (URL-first)', () => {
  it('sends image_url (not data) when the source output is a signed URL', () => {
    const img = imageNode('img1');
    const nano = nanoNode('nano1');
    const resolved = new Map<string, NodeOutput>([
      [
        'img1',
        {
          type: 'image',
          base64: '',
          mimeType: 'image/png',
          url: 'https://x.supabase.co/sign/a.png?token=t',
        },
      ],
    ]);

    const payload = buildNanoGenPayload(
      nano,
      resolved,
      [img, nano],
      [refEdge('img1', 'nano1')],
      'brand-1',
    );
    expect(payload).not.toBeNull();
    expect(payload!.referenceImages).toHaveLength(1);
    expect(payload!.referenceImages![0].imageUrl).toBe('https://x.supabase.co/sign/a.png?token=t');
    expect(payload!.referenceImages![0].data).toBeUndefined();

    const backend = toBackendPayload(payload!);
    expect(backend.reference_images![0].image_url).toBe('https://x.supabase.co/sign/a.png?token=t');
    expect(backend.reference_images![0].data).toBeUndefined();
  });

  it('forwards storage coords for a generated source so the Backend can download via service role', () => {
    const gen = {
      id: 'gen1',
      type: 'nanoGen',
      position: { x: 0, y: 0 },
      data: {},
    } as unknown as StudioNode;
    const nano = nanoNode('nano1');
    const resolved = new Map<string, NodeOutput>([
      [
        'gen1',
        {
          type: 'image',
          base64: '',
          mimeType: 'image/png',
          url: 'https://x.supabase.co/storage/v1/object/sign/brand-profile-assets/g.png?token=t',
          storageBucket: 'brand-profile-assets',
          storagePath: 'brand/canvas-creations/512px/g.png',
        },
      ],
    ]);

    const payload = buildNanoGenPayload(
      nano,
      resolved,
      [gen, nano],
      [refEdge('gen1', 'nano1')],
      'brand-1',
    );
    expect(payload!.referenceImages![0].storageBucket).toBe('brand-profile-assets');
    expect(payload!.referenceImages![0].storagePath).toBe('brand/canvas-creations/512px/g.png');

    const backend = toBackendPayload(payload!);
    expect(backend.reference_images![0].storage_bucket).toBe('brand-profile-assets');
    expect(backend.reference_images![0].storage_path).toBe('brand/canvas-creations/512px/g.png');
    expect(backend.reference_images![0].image_url).toBe(
      'https://x.supabase.co/storage/v1/object/sign/brand-profile-assets/g.png?token=t',
    );
  });

  it('sends base64 data when the source output is inline bytes (fallback)', () => {
    const img = imageNode('img1');
    const nano = nanoNode('nano1');
    const resolved = new Map<string, NodeOutput>([
      ['img1', { type: 'image', base64: 'AAEC', mimeType: 'image/jpeg' }],
    ]);

    const payload = buildNanoGenPayload(
      nano,
      resolved,
      [img, nano],
      [refEdge('img1', 'nano1')],
      'brand-1',
    );
    expect(payload!.referenceImages![0].data).toBe('AAEC');
    expect(payload!.referenceImages![0].imageUrl).toBeUndefined();

    const backend = toBackendPayload(payload!);
    expect(backend.reference_images![0].data).toBe('AAEC');
    expect(backend.reference_images![0].image_url).toBeUndefined();
  });
});

describe('buildNanoGenPayload for explicit Nano Banana 3 tasks', () => {
  const source = imageNode('source');
  const mask = imageNode('mask');
  const target: StudioNode = {
    ...nanoNode('generator'),
    data: {
      model: 'nano-banana-3',
      positivePrompt: 'Change the lamp to brass',
      task: 'mask_edit',
      imageSize: '2K',
    },
  };
  const nodes = [source, mask, target];
  const sourceWire = refEdge('source', 'generator');
  const maskWire = { ...refEdge('mask', 'generator'), targetHandle: 'mask-in' };
  const resolved = new Map<string, NodeOutput>([
    ['source', { type: 'image', base64: 'U09VUkNF', mimeType: 'image/jpeg' }],
    [
      'mask',
      {
        type: 'image',
        base64: '',
        url: 'https://store.example/mask.png',
        mimeType: 'image/png',
        storageBucket: 'media-library',
        storagePath: 'asset/mask.png',
      },
    ],
  ]);

  it('preserves a mask loaded from Library storage as its own input', () => {
    const payload = buildNanoGenPayload(target, resolved, nodes, [maskWire, sourceWire], 'b')!;
    const wire = toBackendPayload(payload);
    expect(wire.task).toBe('mask_edit');
    expect(wire.reference_images).toHaveLength(1);
    expect(wire.reference_images?.[0]).toMatchObject({ data: 'U09VUkNF', mime_type: 'image/jpeg' });
    expect(wire.mask_image).toMatchObject({
      image_url: 'https://store.example/mask.png',
      storage_bucket: 'media-library',
      storage_path: 'asset/mask.png',
      mime_type: 'image/png',
    });
  });

  it('refuses a missing source or mask and directs layer tasks to their action node', () => {
    expect(() => buildNanoGenPayload(target, resolved, nodes, [sourceWire], 'b')).toThrow(
      'needs a mask',
    );
    expect(() => buildNanoGenPayload(target, resolved, nodes, [maskWire], 'b')).toThrow(
      'needs a source',
    );
    const layers = { ...target, data: { ...target.data, task: 'layered_svg' } };
    expect(() => buildNanoGenPayload(layers, resolved, nodes, [sourceWire], 'b')).toThrow(
      'dedicated Canvas action',
    );
  });

  it('builds an upscale for a source without a positive prompt', () => {
    const upscale = { ...target, data: { ...target.data, task: 'upscale', positivePrompt: '' } };
    const payload = buildNanoGenPayload(upscale, resolved, nodes, [sourceWire], 'b')!;
    expect(toBackendPayload(payload)).toMatchObject({ task: 'upscale', image_size: '2K' });
  });
});
