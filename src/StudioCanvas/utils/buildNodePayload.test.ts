import { describe, expect, it } from 'bun:test';
import type { Edge } from '@xyflow/react';
import type { StudioNode } from '../types';
import type { NodeOutput } from '../types/execution';
import { buildEnrichPayload, toBackendPayload } from './buildNodePayload';

describe('buildNodePayload', () => {
  describe('buildEnrichPayload', () => {
    it('skips a second model call for a Composer-authored literal prompt', async () => {
      const node: StudioNode = {
        id: 'string',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'Final generation-ready prompt', promptMode: 'literal' },
      };

      expect(await buildEnrichPayload(node, new Map(), [node], [], 'brand-1')).toBeNull();
    });

    // Bug #228: literal mode suppressed the pass-through call AND the node's own
    // Enrich Prompt button, which made every Composer-authored prompt permanently
    // un-enrichable — including the ones already persisted as literal.
    it('still enriches a literal prompt when the user asked for it explicitly', async () => {
      const node: StudioNode = {
        id: 'string',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'Final generation-ready prompt', promptMode: 'literal' },
      };

      const payload = await buildEnrichPayload(node, new Map(), [node], [], 'brand-1', {
        ignoreLiteralMode: true,
      });

      expect(payload).not.toBeNull();
      expect(payload?.prompt).toBe('Final generation-ready prompt');
      expect(payload?.brandId).toBe('brand-1');
    });

    it('should build payload with text, image, audio, and document inputs', async () => {
      const node: StudioNode = {
        id: 'string',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'Enrich this' },
      };

      const edges: Edge[] = [
        {
          id: 'e1',
          source: 'img1',
          target: 'string',
          sourceHandle: 'image',
          targetHandle: 'image',
        },
        {
          id: 'e2',
          source: 'aud1',
          target: 'string',
          sourceHandle: 'audio',
          targetHandle: 'audio',
        },
        {
          id: 'e3',
          source: 'doc1',
          target: 'string',
          sourceHandle: 'document',
          targetHandle: 'document',
        },
      ];

      const resolvedData = new Map<string, NodeOutput>();

      const allNodes: StudioNode[] = [
        node,
        {
          id: 'img1',
          type: 'image',
          position: { x: 0, y: 0 },
          data: {
            image: 'data:image/png;base64,img_base64',
            sourcePath: 'brand-assets/sample-image.png',
            sourceUrl: 'https://cdn.continuum.test/sample-image.png',
          },
        },
        {
          id: 'aud1',
          type: 'audio',
          position: { x: 0, y: 0 },
          data: { audio: 'data:audio/mp3;base64,aud_base64' },
        },
        {
          id: 'doc1',
          type: 'document',
          position: { x: 0, y: 0 },
          data: { documents: [{ content: 'doc content', name: 'doc.txt', type: 'txt' }] },
        },
      ];

      const payload = await buildEnrichPayload(node, resolvedData, allNodes, edges, 'brand-1');

      expect(payload).not.toBeNull();
      expect(payload?.prompt).toBe('Enrich this');
      expect(payload?.context?.images?.[0].data).toBe('img_base64');
      expect(payload?.context?.images?.[0].sourcePath).toBe('brand-assets/sample-image.png');
      expect(payload?.context?.images?.[0].sourceUrl).toBe(
        'https://cdn.continuum.test/sample-image.png',
      );
      expect(payload?.context?.audio?.data).toBe('aud_base64');
      expect(payload?.context?.documents?.[0].content).toBe('doc content');
    });

    it('should include source metadata for connected video inputs', async () => {
      const node: StudioNode = {
        id: 'string',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'Use this video context' },
      };

      const edges: Edge[] = [
        {
          id: 'e1',
          source: 'vid1',
          target: 'string',
          sourceHandle: 'video',
          targetHandle: 'video',
        },
      ];

      const allNodes: StudioNode[] = [
        node,
        {
          id: 'vid1',
          type: 'video',
          position: { x: 0, y: 0 },
          data: {
            video: 'data:video/mp4;base64,vid_base64',
            sourcePath: 'brand-assets/sample-video.mp4',
            sourceUrl: 'https://cdn.continuum.test/sample-video.mp4',
          },
        },
      ];

      const payload = await buildEnrichPayload(node, new Map(), allNodes, edges, 'brand-1');
      expect(payload?.context?.video?.data).toBe('vid_base64');
      expect(payload?.context?.video?.sourcePath).toBe('brand-assets/sample-video.mp4');
      expect(payload?.context?.video?.sourceUrl).toBe(
        'https://cdn.continuum.test/sample-video.mp4',
      );
    });

    it('should return an empty payload if no prompt and no inputs', async () => {
      const node: StudioNode = {
        id: 'string',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: '' },
      };
      const payload = await buildEnrichPayload(node, new Map(), [], [], 'brand-1');
      expect(payload).not.toBeNull();
      expect(payload?.prompt).toBe('');
    });

    it('inherits skills and brand-book pieces from the downstream image generator', async () => {
      const node: StudioNode = {
        id: 'string',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'a hero shot' },
      };
      const genNode: StudioNode = {
        id: 'nano',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: {
          model: 'nano-banana',
          positivePrompt: '',
          skillIds: ['skill-1'],
          brandBookPieces: ['voice', 'colors'],
        },
      };
      const edges: Edge[] = [
        {
          id: 'e1',
          source: 'string',
          target: 'nano',
          sourceHandle: 'output',
          targetHandle: 'prompt',
        },
      ];
      const payload = await buildEnrichPayload(node, new Map(), [node, genNode], edges, 'brand-1');
      expect(payload?.skillIds).toEqual(['skill-1']);
      expect(payload?.brandBookPieces).toEqual(['voice', 'colors']);
    });

    it('inherits the effective (default-light) brand book from an untagged video generator', async () => {
      const node: StudioNode = {
        id: 'string',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'a promo clip' },
      };
      const genNode: StudioNode = {
        id: 'veo',
        type: 'veoDirector',
        position: { x: 0, y: 0 },
        data: { model: 'veo-3.1', prompt: '', enhancePrompt: false },
      };
      const edges: Edge[] = [
        {
          id: 'e1',
          source: 'string',
          target: 'veo',
          sourceHandle: 'output',
          targetHandle: 'prompt-in',
        },
      ];
      const payload = await buildEnrichPayload(node, new Map(), [node, genNode], edges, 'brand-1');
      expect(payload?.brandBookPieces).toEqual(['colors', 'imagery']);
      expect(payload?.skillIds).toBeUndefined();
    });

    it('defaults to the light canvas book with no skills when unconnected to a generator', async () => {
      const node: StudioNode = {
        id: 'string',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'a hero shot' },
      };
      const payload = await buildEnrichPayload(node, new Map(), [node], [], 'brand-1');
      expect(payload?.brandBookPieces).toEqual(['colors', 'imagery']);
      expect(payload?.skillIds).toBeUndefined();
    });
  });
});

// Veo drops the 4s/6s ladder the moment a render carries a reference. The UI disables
// those options, but the UI is not the only writer — an agent, a loaded workflow, or a
// reference wired AFTER the duration was chosen all reach toBackendPayload with a stale
// value, and the request 400s. The clamp belongs here and this is the check that fails
// if it moves.
describe('toBackendPayload duration vs references', () => {
  const veoPayload = (extra: Record<string, unknown>) =>
    ({
      brandId: 'brand-1',
      model: 'veo-3.1',
      medium: 'video',
      prompt: 'a dog running',
      aspectRatio: '16:9',
      resolution: '720p',
      durationSeconds: 4,
      ...extra,
      // biome-ignore lint/suspicious/noExplicitAny: test fixture stands in for GenerationPayload
    }) as any;

  it('keeps 4s on a prompt-only render', () => {
    expect(toBackendPayload(veoPayload({})).duration_seconds).toBe('4');
  });

  it('clamps to 8s when a reference image is attached', () => {
    const payload = veoPayload({
      referenceImages: [{ data: 'abc', mimeType: 'image/png', filename: 'ref.png' }],
    });
    expect(toBackendPayload(payload).duration_seconds).toBe('8');
  });

  it('clamps to 8s when a first frame is attached', () => {
    const payload = veoPayload({
      firstFrame: { data: 'abc', mimeType: 'image/png', filename: 'first.png' },
    });
    expect(toBackendPayload(payload).duration_seconds).toBe('8');
  });

  it('clamps to 8s when a last frame is attached', () => {
    const payload = veoPayload({
      lastFrame: { data: 'abc', mimeType: 'image/png', filename: 'last.png' },
    });
    expect(toBackendPayload(payload).duration_seconds).toBe('8');
  });

  it('leaves a non-Veo model alone — fal takes 3-15s and has no ladder to clamp to', () => {
    const payload = veoPayload({
      model: 'not-a-veo-model',
      referenceImages: [{ data: 'abc', mimeType: 'image/png', filename: 'ref.png' }],
    });
    expect(toBackendPayload(payload).duration_seconds).toBe('4');
  });
});

// Veo's sound switch (main e1cd9856a) met Canvas V2's server runs in the 2026-12-21 merge: the
// browser builders are gone, so canvas runs carry the switch through the Backend's canvasRun.
// toBackendPayload survived for the remaining callers (the generate route, design refs, node
// assist), and the switch must still reach the wire there: off is an explicit false, on is
// absent so the provider default (sound) applies.
describe('toBackendPayload Veo sound switch', () => {
  const veoPayload = (extra: Record<string, unknown>) =>
    ({
      brandId: 'brand-1',
      model: 'veo-3.1-fast',
      medium: 'video',
      prompt: 'a dog running',
      aspectRatio: '16:9',
      resolution: '720p',
      durationSeconds: 8,
      ...extra,
      // biome-ignore lint/suspicious/noExplicitAny: test fixture stands in for GenerationPayload
    }) as any;

  it('sends generate_audio=false when sound is off', () => {
    expect(toBackendPayload(veoPayload({ generateAudio: false })).generate_audio).toBe(false);
  });

  it('leaves generate_audio absent when sound was never switched off', () => {
    const wire = toBackendPayload(veoPayload({}));
    expect(wire.generate_audio).toBeUndefined();
    expect(JSON.parse(JSON.stringify(wire))).not.toHaveProperty('generate_audio');
  });
});
