import { describe, expect, it } from 'bun:test';
import type { Edge } from '@xyflow/react';
import type { StudioNode } from '../types';
import type { NodeOutput } from '../types/execution';
import {
  buildEnrichPayload,
  buildExtendVideoPayload,
  buildNanoGenPayload,
  buildVeoPayload,
  toBackendPayload,
} from './buildNodePayload';
import { getVideoGeneratorTargetHandles } from './videoModel';

describe('buildNodePayload', () => {
  describe('buildNanoGenPayload', () => {
    it('should build payload from internal data', () => {
      const node: StudioNode = {
        id: 'nano',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: {
          model: 'nano-banana',
          positivePrompt: 'A cat',
          negativePrompt: 'blurry',
          aspectRatio: '1:1',
        },
      };

      const payload = buildNanoGenPayload(node, new Map(), [], []);
      expect(payload).not.toBeNull();
      expect(payload?.prompt).toBe('A cat');
      expect(payload?.negativePrompt).toBe('blurry');
      expect(payload?.model).toBe('gemini-2.5-flash-image');
    });

    it('should map nano-banana-pro to the stable gemini-3-pro-image model', () => {
      const node: StudioNode = {
        id: 'nano',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: {
          model: 'nano-banana-pro',
          positivePrompt: 'A cat',
        },
      };

      const payload = buildNanoGenPayload(node, new Map(), [], []);
      expect(payload?.model).toBe('gemini-3-pro-image');
    });

    it('should send the canonical Azure GPT Image 2 model id', () => {
      const node: StudioNode = {
        id: 'nano',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: { model: 'gpt-image-2', positivePrompt: 'A cat', aspectRatio: '16:9' },
      };

      const payload = buildNanoGenPayload(node, new Map(), [], []);
      expect(payload?.model).toBe('gpt-image-2');
      expect(payload?.resolution).toBe('1344x768');
    });

    it('should map nano-banana-2 to stable gemini-3.1-flash-image with selectable size options', () => {
      const node: StudioNode = {
        id: 'nano',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: {
          model: 'nano-banana-2',
          positivePrompt: 'A cat',
          imageSize: '2K',
        },
      };

      const payload = buildNanoGenPayload(node, new Map(), [], []);
      expect(payload?.model).toBe('gemini-3.1-flash-image');
      expect(payload?.resolution).toBe('2048x2048');
      expect(payload?.imageSize).toBe('2K');
    });

    it('keeps the connected prompt and selected 4K-capable model on an explicit 4K run', () => {
      const node: StudioNode = {
        id: 'nano',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: {
          model: 'nano-banana-2',
          positivePrompt: 'stale local prompt',
          imageSize: '4K',
          aspectRatio: '1:1',
        },
      };
      const prompt: StudioNode = {
        id: 'prompt',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'connected prompt must survive reruns' },
      };
      const edges: Edge[] = [
        {
          id: 'prompt-edge',
          source: 'prompt',
          target: 'nano',
          sourceHandle: 'text',
          targetHandle: 'prompt',
        },
      ];
      const resolved = new Map<string, NodeOutput>([
        ['prompt', { type: 'text', value: 'connected prompt must survive reruns' }],
      ]);

      const payload = buildNanoGenPayload(node, resolved, [prompt, node], edges);

      expect(payload).toMatchObject({
        prompt: 'connected prompt must survive reruns',
        model: 'gemini-3.1-flash-image',
        imageSize: '4K',
        resolution: '4096x4096',
      });
    });

    it('should default nano-banana-2 to 512px size', () => {
      const node: StudioNode = {
        id: 'nano',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: {
          model: 'nano-banana-2',
          positivePrompt: 'A cat',
        },
      };

      const payload = buildNanoGenPayload(node, new Map(), [], []);
      expect(payload?.imageSize).toBe('512px');
      expect(payload?.resolution).toBe('512x512');
    });

    // The canvas agent writes node data directly and nothing used to check it. A node
    // stamped `imageSize: "1024px"` — a value that exists nowhere in the system — was
    // passed through RAW for nano-banana-2, and the Backend 400d every single run.
    // nano-banana-pro was already clamped; nano-banana-2 was not.
    it('should clamp an illegal imageSize on nano-banana-2 instead of passing it through', () => {
      const node: StudioNode = {
        id: 'gen_running',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: {
          model: 'nano-banana-2',
          positivePrompt: 'A cat',
          imageSize: '1024px' as never,
        },
      };

      const payload = buildNanoGenPayload(node, new Map(), [], []);
      expect(payload?.imageSize).toBe('1K');
      expect(payload?.resolution).toBe('1024x1024');
      expect(toBackendPayload(payload!).image_size).toBe('1K');
    });

    it('should clamp an illegal imageSize on nano-banana-pro too', () => {
      const node: StudioNode = {
        id: 'nano',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: { model: 'nano-banana-pro', positivePrompt: 'A cat', imageSize: '512px' },
      };

      expect(buildNanoGenPayload(node, new Map(), [], [])?.imageSize).toBe('1K');
    });

    // gemini-2.5-flash-image has no imageConfig.imageSize at all — it always renders
    // 1024px. Sending a size would be a lie; claiming one on the node would be worse.
    it('should send no imageSize for a model that takes none', () => {
      const node: StudioNode = {
        id: 'nano',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: { model: 'nano-banana', positivePrompt: 'A cat', imageSize: '2K' as never },
      };

      const payload = buildNanoGenPayload(node, new Map(), [], []);
      expect(payload?.imageSize).toBeUndefined();
      expect(payload?.resolution).toBe('1024x1024');
    });

    it('should read the negative prompt from a text node wired into the negative handle', () => {
      const node: StudioNode = {
        id: 'nano',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: { model: 'nano-banana-2', positivePrompt: 'A cat', negativePrompt: 'typed on node' },
      };
      const avoid: StudioNode = {
        id: 'avoid',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'no watermarks, no text' },
      };
      const edges: Edge[] = [
        {
          id: 'e-neg',
          source: 'avoid',
          target: 'nano',
          sourceHandle: 'text',
          targetHandle: 'negative',
        },
      ];

      const payload = buildNanoGenPayload(node, new Map(), [node, avoid], edges);
      expect(payload?.negativePrompt).toBe('no watermarks, no text');
      expect(toBackendPayload(payload!).negative_prompt).toBe('no watermarks, no text');
    });

    it('should prioritize edge inputs', () => {
      const node: StudioNode = {
        id: 'nano',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: {
          model: 'nano-banana',
          positivePrompt: 'Old prompt',
        },
      };

      const edges: Edge[] = [
        {
          id: 'e1',
          source: 'text1',
          target: 'nano',
          sourceHandle: 'text',
          targetHandle: 'prompt',
        },
      ];

      const resolvedData = new Map<string, NodeOutput>();
      resolvedData.set('text1', { type: 'text', value: 'New prompt from edge' });

      const payload = buildNanoGenPayload(node, resolvedData, [], edges);
      expect(payload?.prompt).toBe('New prompt from edge');
    });

    it('should collect reference images', () => {
      const node: StudioNode = {
        id: 'nano',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: { positivePrompt: 'test' },
      };

      const edges: Edge[] = [
        {
          id: 'e1',
          source: 'img1',
          target: 'nano',
          sourceHandle: 'image',
          targetHandle: 'ref-images',
        },
        {
          id: 'e2',
          source: 'img2',
          target: 'nano',
          sourceHandle: 'image',
          targetHandle: 'ref-images',
        },
      ];

      const resolvedData = new Map<string, NodeOutput>();
      resolvedData.set('img1', { type: 'image', base64: 'base64_1', mimeType: 'image/png' });
      resolvedData.set('img2', { type: 'image', base64: 'base64_2', mimeType: 'image/jpeg' });

      const payload = buildNanoGenPayload(node, resolvedData, [], edges);
      expect(payload?.referenceImages).toHaveLength(2);
      expect(payload?.referenceImages?.[0].data).toBe('base64_1');
      expect(payload?.referenceImages?.[1].data).toBe('base64_2');
    });
  });

  describe('buildVeoPayload', () => {
    // Veo's sound switch: off sends generate_audio=false; on (or never touched) sends nothing,
    // which is the provider default and every clip's sound until now.
    it('sends generate_audio=false only when a Veo node has sound off', () => {
      const wire = (data: Record<string, unknown>) => {
        const node = {
          id: 'veo-sound',
          type: 'veoFast',
          position: { x: 0, y: 0 },
          data: { prompt: 'A video', enhancePrompt: false, ...data },
        } as StudioNode;
        const payload = buildVeoPayload(node, new Map(), [], []);
        return payload ? toBackendPayload(payload) : null;
      };

      expect(wire({ model: 'veo-3.1-fast', generateAudio: false })?.generate_audio).toBe(false);
      expect(wire({ model: 'veo-3.1', generateAudio: false })?.generate_audio).toBe(false);
      expect(wire({ model: 'veo-3.1-fast' })?.generate_audio).toBeUndefined();
      // A non-Veo model has no switch; a stale choice never reaches its request.
      expect(wire({ model: 'gemini-omni-flash', generateAudio: false })?.generate_audio).toBeUndefined();
    });

    it('should build basic payload', () => {
      const node: StudioNode = {
        id: 'veo',
        type: 'veoDirector',
        position: { x: 0, y: 0 },
        data: {
          model: 'veo-3.1',
          prompt: 'A video',
          enhancePrompt: false,
        },
      };

      const payload = buildVeoPayload(node, new Map(), [], []);
      expect(payload).not.toBeNull();
      expect(payload?.prompt).toBe('A video');
      expect(payload?.model).toBe('veo-3.1-generate-preview');
    });

    it('should map Veo 3.1 Lite to the Gemini API model code', () => {
      const node: StudioNode = {
        id: 'veo-lite',
        type: 'videoGen',
        position: { x: 0, y: 0 },
        data: {
          model: 'veo-3.1-lite',
          prompt: 'A fast concept video',
          enhancePrompt: false,
          resolution: '1080p',
        },
      };

      const edges: Edge[] = [
        {
          id: 'e1',
          source: 'f1',
          target: 'veo-lite',
          sourceHandle: 'image',
          targetHandle: 'first-frame',
        },
        {
          id: 'e2',
          source: 'f2',
          target: 'veo-lite',
          sourceHandle: 'image',
          targetHandle: 'last-frame',
        },
        {
          id: 'e3',
          source: 'ref',
          target: 'veo-lite',
          sourceHandle: 'image',
          targetHandle: 'ref-images',
        },
      ];

      const resolvedData = new Map<string, NodeOutput>();
      resolvedData.set('f1', { type: 'image', base64: 'first_base64', mimeType: 'image/png' });
      resolvedData.set('f2', { type: 'image', base64: 'last_base64', mimeType: 'image/png' });
      resolvedData.set('ref', {
        type: 'image',
        base64: 'ignored_ref_base64',
        mimeType: 'image/png',
      });

      const payload = buildVeoPayload(node, resolvedData, [], edges);
      expect(payload).not.toBeNull();
      expect(payload?.model).toBe('veo-3.1-lite-generate-preview');
      expect(payload?.resolution).toBe('1080p');
      expect(payload?.firstFrame?.data).toBe('first_base64');
      expect(payload?.lastFrame?.data).toBe('last_base64');
      expect(payload?.referenceImages).toBeUndefined();
      expect(getVideoGeneratorTargetHandles('veo-3.1-lite')).toContain('first-frame');
      expect(getVideoGeneratorTargetHandles('veo-3.1-lite')).not.toContain('ref-images');
    });

    it('should canonicalize saved uppercase 4K Veo resolution to Gemini API 4k spelling', () => {
      const node: StudioNode = {
        id: 'veo',
        type: 'veoFast',
        position: { x: 0, y: 0 },
        data: {
          model: 'veo-3.1-fast',
          prompt: 'A sharp product reveal',
          enhancePrompt: false,
          resolution: '4K',
        },
      };

      const payload = buildVeoPayload(node, new Map(), [], []);
      expect(payload).not.toBeNull();
      expect(payload?.model).toBe('veo-3.1-fast-generate-preview');
      expect(payload?.resolution).toBe('4k');
    });

    it('should prioritize negative prompt from edge input', () => {
      const node: StudioNode = {
        id: 'veo',
        type: 'veoDirector',
        position: { x: 0, y: 0 },
        data: { prompt: 'video', negativePrompt: 'old negative' },
      };

      const edges: Edge[] = [
        {
          id: 'e1',
          source: 'text1',
          target: 'veo',
          sourceHandle: 'text',
          targetHandle: 'negative',
        },
      ];

      const resolvedData = new Map<string, NodeOutput>();
      resolvedData.set('text1', { type: 'text', value: 'new negative' });

      const payload = buildVeoPayload(node, resolvedData, [], edges);
      expect(payload?.negativePrompt).toBe('new negative');
    });

    it('should handle first and last frames', () => {
      const node: StudioNode = {
        id: 'veo',
        type: 'veoDirector',
        position: { x: 0, y: 0 },
        data: { model: 'veo-3.1-fast', prompt: 'video', referenceMode: 'frames' },
      };

      const edges: Edge[] = [
        {
          id: 'e1',
          source: 'f1',
          target: 'veo',
          sourceHandle: 'image',
          targetHandle: 'first-frame',
        },
        {
          id: 'e2',
          source: 'f2',
          target: 'veo',
          sourceHandle: 'image',
          targetHandle: 'last-frame',
        },
      ];

      const resolvedData = new Map<string, NodeOutput>();
      resolvedData.set('f1', { type: 'image', base64: 'first_base64', mimeType: 'image/png' });
      resolvedData.set('f2', { type: 'image', base64: 'last_base64', mimeType: 'image/png' });

      const payload = buildVeoPayload(node, resolvedData, [], edges);
      expect(payload?.firstFrame).toBeDefined();
      expect(payload?.lastFrame).toBeDefined();
      expect(payload?.firstFrame?.data).toBe('first_base64');
      expect(payload?.lastFrame?.data).toBe('last_base64');
    });

    it('builds a full Veo 3.1 first-frame → last-frame payload', () => {
      const node: StudioNode = {
        id: 'veo',
        type: 'veoDirector',
        position: { x: 0, y: 0 },
        data: { model: 'veo-3.1', prompt: 'a slow push in', referenceMode: 'frames' },
      };

      const edges: Edge[] = [
        {
          id: 'e1',
          source: 'f1',
          target: 'veo',
          sourceHandle: 'image',
          targetHandle: 'first-frame',
        },
        {
          id: 'e2',
          source: 'f2',
          target: 'veo',
          sourceHandle: 'image',
          targetHandle: 'last-frame',
        },
      ];

      const resolvedData = new Map<string, NodeOutput>();
      resolvedData.set('f1', { type: 'image', base64: 'open_frame', mimeType: 'image/png' });
      resolvedData.set('f2', { type: 'image', base64: 'close_frame', mimeType: 'image/png' });

      const payload = buildVeoPayload(node, resolvedData, [], edges);
      expect(payload?.model).toBe('veo-3.1-generate-preview');
      expect(payload?.firstFrame?.data).toBe('open_frame');
      expect(payload?.lastFrame?.data).toBe('close_frame');
      expect(payload?.referenceImages).toBeUndefined();
    });

    it('builds a veo-3.1-fast reference-image payload — the mirror mode', () => {
      const node: StudioNode = {
        id: 'veo',
        type: 'veoFast',
        position: { x: 0, y: 0 },
        data: { model: 'veo-3.1-fast', prompt: 'moodboard shot', referenceMode: 'images' },
      };

      const edges: Edge[] = [
        {
          id: 'e1',
          source: 'r1',
          target: 'veo',
          sourceHandle: 'image',
          targetHandle: 'ref-images',
        },
        {
          id: 'e2',
          source: 'r2',
          target: 'veo',
          sourceHandle: 'image',
          targetHandle: 'ref-images',
        },
      ];

      const resolvedData = new Map<string, NodeOutput>();
      resolvedData.set('r1', { type: 'image', base64: 'ref_one', mimeType: 'image/png' });
      resolvedData.set('r2', { type: 'image', base64: 'ref_two', mimeType: 'image/png' });

      const payload = buildVeoPayload(node, resolvedData, [], edges);
      expect(payload?.model).toBe('veo-3.1-fast-generate-preview');
      expect(payload?.referenceImages).toHaveLength(2);
      expect(payload?.firstFrame).toBeUndefined();
      expect(payload?.lastFrame).toBeUndefined();
    });

    it('never leaks the other mode when the node mode contradicts its edges', () => {
      // A frames edge on an images-mode node must not become a firstFrame — Veo would
      // reject the combination and the Backend now 400s on it.
      const node: StudioNode = {
        id: 'veo',
        type: 'veoDirector',
        position: { x: 0, y: 0 },
        data: { model: 'veo-3.1', prompt: 'contradiction', referenceMode: 'images' },
      };

      const edges: Edge[] = [
        {
          id: 'e1',
          source: 'f1',
          target: 'veo',
          sourceHandle: 'image',
          targetHandle: 'first-frame',
        },
        {
          id: 'e2',
          source: 'r1',
          target: 'veo',
          sourceHandle: 'image',
          targetHandle: 'ref-images',
        },
      ];

      const resolvedData = new Map<string, NodeOutput>();
      resolvedData.set('f1', { type: 'image', base64: 'frame', mimeType: 'image/png' });
      resolvedData.set('r1', { type: 'image', base64: 'ref', mimeType: 'image/png' });

      const payload = buildVeoPayload(node, resolvedData, [], edges);
      expect(payload?.firstFrame).toBeUndefined();
      expect(payload?.referenceImages).toHaveLength(1);
    });

    it('should include Kling Omni reference video with image references', () => {
      const node: StudioNode = {
        id: 'kling',
        type: 'videoGen',
        position: { x: 0, y: 0 },
        data: {
          model: 'kling-omni',
          prompt: 'Stylized product reveal',
          enhancePrompt: false,
        } as any,
      };

      const edges: Edge[] = [
        {
          id: 'v1',
          source: 'video-ref',
          target: 'kling',
          sourceHandle: 'video',
          targetHandle: 'ref-video',
        },
        {
          id: 'i1',
          source: 'img-ref',
          target: 'kling',
          sourceHandle: 'image',
          targetHandle: 'ref-images',
        },
      ];

      const resolvedData = new Map<string, NodeOutput>();
      resolvedData.set('video-ref', { type: 'video', url: 'data:video/mp4;base64,video_ref_data' });
      resolvedData.set('img-ref', { type: 'image', base64: 'img_ref_data', mimeType: 'image/png' });

      const payload = buildVeoPayload(node, resolvedData, [], edges);

      expect(payload?.model).toBe('kling-omni');
      expect(payload?.referenceVideo?.data).toBe('video_ref_data');
      expect(payload?.referenceImages?.[0]?.data).toBe('img_ref_data');
    });

    it('should expose Pixverse v6 as a Fal-backed model with a single reference image handle set', () => {
      const node: StudioNode = {
        id: 'pixverse',
        type: 'videoGen',
        position: { x: 0, y: 0 },
        data: {
          model: 'pixverse-v6',
          prompt: 'A polished product reveal',
          enhancePrompt: false,
        } as any,
      };

      const edges: Edge[] = [
        {
          id: 'i1',
          source: 'img-ref',
          target: 'pixverse',
          sourceHandle: 'image',
          targetHandle: 'ref-image',
        },
      ];

      const resolvedData = new Map<string, NodeOutput>();
      resolvedData.set('img-ref', {
        type: 'image',
        base64: 'pixverse_image',
        mimeType: 'image/png',
      });

      const payload = buildVeoPayload(node, resolvedData, [], edges);
      expect(payload?.model).toBe('pixverse-v6');
      expect(payload?.referenceImages?.[0]?.data).toBe('pixverse_image');
    });

    it('passes a durable generated video URL through the reference-video handle', () => {
      const node: StudioNode = {
        id: 'kling',
        type: 'videoGen',
        position: { x: 0, y: 0 },
        data: {
          model: 'kling-omni',
          prompt: 'Restyle this clip',
          referenceMode: 'video',
          enhancePrompt: false,
        } as any,
      };
      const durableUrl = 'https://storage.example.com/generated.mp4?token=fresh';
      const resolvedData = new Map<string, NodeOutput>([
        ['video-ref', { type: 'video', url: durableUrl }],
      ]);
      const edges: Edge[] = [
        {
          id: 'v1',
          source: 'video-ref',
          target: 'kling',
          sourceHandle: 'video',
          targetHandle: 'ref-video',
        },
      ];

      const payload = buildVeoPayload(node, resolvedData, [], edges);
      expect(payload?.referenceVideo?.data).toBeUndefined();
      expect(payload?.referenceVideo?.videoUrl).toBe(durableUrl);
      expect(toBackendPayload(payload!).reference_video?.video_url).toBe(durableUrl);
    });

    it('should expose a single Pixverse ref-image target handle', () => {
      expect(getVideoGeneratorTargetHandles('pixverse-v6')).toEqual([
        'prompt-in',
        'prompt',
        'negative',
        'ref-image',
      ]);
    });

    it('should include Seedance image references when present', () => {
      const node: StudioNode = {
        id: 'seedance',
        type: 'videoGen',
        position: { x: 0, y: 0 },
        data: {
          model: 'seedance-2.0',
          prompt: 'Motion prompt',
          enhancePrompt: false,
        } as any,
      };

      const edges: Edge[] = [
        {
          id: 'i1',
          source: 'img1',
          target: 'seedance',
          sourceHandle: 'image',
          targetHandle: 'ref-images',
        },
      ];
      const resolvedData = new Map<string, NodeOutput>();
      resolvedData.set('img1', { type: 'image', base64: 'seedance_image', mimeType: 'image/png' });

      const payload = buildVeoPayload(node, resolvedData, [], edges);
      expect(payload?.imageReferences?.[0].data).toBe('seedance_image');
      expect(payload?.referenceImages).toBeUndefined();
    });
  });

  describe('buildExtendVideoPayload', () => {
    it('should build payload with base64 video input', () => {
      const node: StudioNode = {
        id: 'extend',
        type: 'extendVideo',
        position: { x: 0, y: 0 },
        data: {},
      };

      const edges: Edge[] = [
        {
          id: 'e1',
          source: 'vid1',
          target: 'extend',
          sourceHandle: 'video',
          targetHandle: 'video',
        },
        {
          id: 'e2',
          source: 'txt1',
          target: 'extend',
          sourceHandle: 'text',
          targetHandle: 'prompt',
        },
      ];

      const resolvedData = new Map<string, NodeOutput>();
      resolvedData.set('vid1', { type: 'video', url: 'data:video/mp4;base64,video_base64' });
      resolvedData.set('txt1', { type: 'text', value: 'Extend prompt' });

      const payload = buildExtendVideoPayload(node, resolvedData, [], edges);
      expect(payload).not.toBeNull();
      expect(payload?.prompt).toBe('Extend prompt');
      expect('data' in (payload?.video ?? {})).toBe(true);
      expect((payload?.video as any).data).toBe('video_base64');
    });

    it('should return null when video input is missing', () => {
      const node: StudioNode = {
        id: 'extend',
        type: 'extendVideo',
        position: { x: 0, y: 0 },
        data: {},
      };

      const payload = buildExtendVideoPayload(node, new Map(), [], []);
      expect(payload).toBeNull();
    });

    it('should build payload with video uri input from upstream output', () => {
      const node: StudioNode = {
        id: 'extend',
        type: 'extendVideo',
        position: { x: 0, y: 0 },
        data: {},
      };

      const edges: Edge[] = [
        {
          id: 'e1',
          source: 'veo1',
          target: 'extend',
          sourceHandle: 'video',
          targetHandle: 'video',
        },
      ];

      const resolvedData = new Map<string, NodeOutput>();
      resolvedData.set('veo1', {
        type: 'video',
        url: 'https://cdn.continuum.test/videos/upstream.mp4',
      });

      const payload = buildExtendVideoPayload(node, resolvedData, [], edges);

      expect(payload).not.toBeNull();
      expect('uri' in (payload?.video ?? {})).toBe(true);
      expect((payload?.video as any).uri).toBe('https://cdn.continuum.test/videos/upstream.mp4');
    });
  });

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

    it('keeps legacy document text and ignores unreadable saved entries', async () => {
      const prompt = {
        id: 'prompt',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'Summarize' },
      };
      const file = {
        id: 'file',
        type: 'document',
        position: { x: 0, y: 0 },
        data: {
          value: '',
          documents: [
            null,
            { content: 42 },
            { name: ' ', extractedText: ' first page ' },
            { sourceDocumentId: 'reference', type: 'pdf' },
          ],
        },
      };
      const payload = await buildEnrichPayload(
        prompt,
        new Map(),
        [prompt, file],
        [{ id: 'e', source: 'file', target: 'prompt', targetHandle: 'document' }],
        'brand-1',
      );
      expect(payload?.context?.documents).toMatchObject([
        { name: 'document', type: 'txt', extractedText: ' first page ' },
        { name: 'document', type: 'pdf', sourceDocumentId: 'reference' },
      ]);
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
      expect(payload?.brandBookPieces).toEqual(['colors', 'typography', 'logo']);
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
      expect(payload?.brandBookPieces).toEqual(['colors', 'typography', 'logo']);
      expect(payload?.skillIds).toBeUndefined();
    });
  });

  describe('creative skills', () => {
    it('passes nanoGen skillIds through to the backend payload as skill_ids', () => {
      const node: StudioNode = {
        id: 'nano',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: { model: 'nano-banana', positivePrompt: 'A cat', skillIds: ['sk_1', 'sk_2'] },
      };
      const payload = buildNanoGenPayload(node, new Map(), [], [], 'brand-1');
      expect(payload?.skillIds).toEqual(['sk_1', 'sk_2']);
      expect(toBackendPayload(payload!).skill_ids).toEqual(['sk_1', 'sk_2']);
    });

    it('omits skillIds when none are selected', () => {
      const node: StudioNode = {
        id: 'nano',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: { model: 'nano-banana', positivePrompt: 'A cat' },
      };
      const payload = buildNanoGenPayload(node, new Map(), [], [], 'brand-1');
      expect(payload?.skillIds).toBeUndefined();
      expect(toBackendPayload(payload!).skill_ids).toBeUndefined();
    });

    it('passes video skillIds through to the backend payload', () => {
      const node: StudioNode = {
        id: 'veo',
        type: 'veoDirector',
        position: { x: 0, y: 0 },
        data: { model: 'veo-3.1', prompt: 'A video', enhancePrompt: false, skillIds: ['sk_9'] },
      };
      const payload = buildVeoPayload(node, new Map(), [], [], 'brand-1');
      expect(payload?.skillIds).toEqual(['sk_9']);
      expect(toBackendPayload(payload!).skill_ids).toEqual(['sk_9']);
    });
  });

  describe('brand-book enforcement', () => {
    it('defaults an untagged image node to the light canvas book', () => {
      const node: StudioNode = {
        id: 'nano',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: { model: 'nano-banana', positivePrompt: 'A cat' },
      };
      const payload = buildNanoGenPayload(node, new Map(), [], [], 'brand-1');
      expect(payload?.brandBookPieces).toEqual(['colors', 'typography', 'logo']);
      expect(toBackendPayload(payload!).brand_book_pieces).toEqual([
        'colors',
        'typography',
        'logo',
      ]);
    });

    it('passes an explicit piece selection through to the backend payload', () => {
      const node: StudioNode = {
        id: 'nano',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: {
          model: 'nano-banana',
          positivePrompt: 'A cat',
          brandBookPieces: ['colors', 'voice'],
        },
      };
      const payload = buildNanoGenPayload(node, new Map(), [], [], 'brand-1');
      expect(toBackendPayload(payload!).brand_book_pieces).toEqual(['colors', 'voice']);
    });

    it('sends an empty array when enforcement is explicitly turned off', () => {
      const node: StudioNode = {
        id: 'nano',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: { model: 'nano-banana', positivePrompt: 'A cat', brandBookPieces: [] },
      };
      const payload = buildNanoGenPayload(node, new Map(), [], [], 'brand-1');
      expect(toBackendPayload(payload!).brand_book_pieces).toEqual([]);
    });

    describe('image variations', () => {
      const nanoNode = (variationCount?: 1 | 4): StudioNode => ({
        id: 'nano',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: {
          model: 'nano-banana',
          positivePrompt: 'A cat',
          aspectRatio: '1:1',
          variationCount,
        },
      });

      it('omits numImages unless more than one variation was asked for', () => {
        expect(buildNanoGenPayload(nanoNode(), new Map(), [], [])?.numImages).toBeUndefined();
        expect(buildNanoGenPayload(nanoNode(1), new Map(), [], [])?.numImages).toBeUndefined();
      });

      it('sends numImages on the wire as num_images when four are asked for', () => {
        const payload = buildNanoGenPayload(nanoNode(4), new Map(), [], []);
        expect(payload?.numImages).toBe(4);
        expect(toBackendPayload(payload!).num_images).toBe(4);
      });

      it('leaves num_images off the wire for a single-image generation', () => {
        const payload = buildNanoGenPayload(nanoNode(1), new Map(), [], []);
        expect(toBackendPayload(payload!).num_images).toBeUndefined();
      });

      const fourVariations = (): NodeOutput => ({
        type: 'images',
        items: [0, 1, 2, 3].map((index) => ({
          base64: `IMG${index}`,
          mimeType: 'image/png',
          url: `https://signed/v${index}.png`,
          storagePath: `brand/v${index}.png`,
          storageBucket: 'brand-profile-assets',
        })),
      });

      const consumerFedBy = (sourceHandle: string | undefined) => {
        const producer = nanoNode(4);
        const consumer: StudioNode = {
          id: 'consumer',
          type: 'nanoGen',
          position: { x: 200, y: 0 },
          data: { model: 'nano-banana', positivePrompt: 'use it', aspectRatio: '1:1' },
        };
        const edges: Edge[] = [
          {
            id: 'e1',
            source: 'nano',
            target: 'consumer',
            sourceHandle,
            targetHandle: 'ref-image',
          } as Edge,
        ];
        const resolved = new Map<string, NodeOutput>([['nano', fourVariations()]]);
        return buildNanoGenPayload(consumer, resolved, [producer, consumer], edges, 'brand-1');
      };

      it('routes the variation the edge actually points at into the reference images', () => {
        const backend = toBackendPayload(consumerFedBy('image-2')!);
        expect(backend.reference_images).toHaveLength(1);
        expect(backend.reference_images?.[0]).toMatchObject({ data: 'IMG2' });
      });

      it('treats the legacy unnumbered handle as the first variation', () => {
        expect(toBackendPayload(consumerFedBy('image')!).reference_images?.[0]).toMatchObject({
          data: 'IMG0',
        });
      });

      it('falls back to the first variation for a missing or out-of-range handle', () => {
        expect(toBackendPayload(consumerFedBy(undefined)!).reference_images?.[0]).toMatchObject({
          data: 'IMG0',
        });
        expect(toBackendPayload(consumerFedBy('image-9')!).reference_images?.[0]).toMatchObject({
          data: 'IMG0',
        });
      });

      it('prefers a variation durable URL over its base64, like a single image does', () => {
        const producer = nanoNode(4);
        const consumer: StudioNode = {
          id: 'consumer',
          type: 'nanoGen',
          position: { x: 200, y: 0 },
          data: { model: 'nano-banana', positivePrompt: 'use it', aspectRatio: '1:1' },
        };
        const urlOnly: NodeOutput = {
          type: 'images',
          items: [0, 1].map((index) => ({
            mimeType: 'image/png',
            url: `https://signed/v${index}.png`,
            storagePath: `brand/v${index}.png`,
            storageBucket: 'brand-profile-assets',
          })),
        };
        const edges: Edge[] = [
          {
            id: 'e1',
            source: 'nano',
            target: 'consumer',
            sourceHandle: 'image-1',
            targetHandle: 'ref-image',
          } as Edge,
        ];
        const backend = toBackendPayload(
          buildNanoGenPayload(
            consumer,
            new Map<string, NodeOutput>([['nano', urlOnly]]),
            [producer, consumer],
            edges,
            'brand-1',
          )!,
        );
        expect(backend.reference_images?.[0]).toMatchObject({
          image_url: 'https://signed/v1.png',
          storage_path: 'brand/v1.png',
          storage_bucket: 'brand-profile-assets',
        });
        expect(backend.reference_images?.[0]?.data).toBeUndefined();
      });
    });

    it('defaults an untagged video node to the light canvas book', () => {
      const node: StudioNode = {
        id: 'veo',
        type: 'veoDirector',
        position: { x: 0, y: 0 },
        data: { model: 'veo-3.1', prompt: 'A video', enhancePrompt: false },
      };
      const payload = buildVeoPayload(node, new Map(), [], [], 'brand-1');
      expect(toBackendPayload(payload!).brand_book_pieces).toEqual([
        'colors',
        'typography',
        'logo',
      ]);
    });
  });
});

// Veo drops the 4s/6s ladder the moment a render carries a reference. The UI disables
// those options, but the UI is not the only writer — an agent, a loaded workflow, or a
// reference wired AFTER the duration was chosen all reach toBackendPayload with a stale
// value, and the request 400s at Run. This is the one funnel every canvas run passes
// through, so the clamp belongs here and this is the check that fails if it moves.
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
