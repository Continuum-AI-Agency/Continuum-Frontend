import { describe, expect, it } from 'bun:test';

import {
  ACTION_DEFS,
  NANO_BANANA_3_ACTION_IDS,
  nanoBanana3ActionCall,
  nanoBanana3ActionRequestSchema,
} from './action-registry';
import { isServerNativeCreativeOp } from '../media/creative-ops';
import { coerceNodeConfig } from './workflow-graph';
import {
  coerceImageSize,
  DEFAULT_IMAGE_GENERATOR_MODEL,
  IMAGE_MODEL_ASPECT_RATIOS,
  imageModelOptions,
  imageResolutionFor,
} from './image-size';
import {
  imageOutputRoleFor,
  nanoBanana3OptionIssues,
  nanoBanana3OptionsSchema,
  usesNanoBanana3Options,
} from './nano-banana-3';

describe('Nano Banana 3 on the canvas vocabulary', () => {
  it('is the default model and the first picker entry', () => {
    expect(DEFAULT_IMAGE_GENERATOR_MODEL).toBe('nano-banana-3');
    expect(imageModelOptions()[0]).toMatchObject({ model: 'nano-banana-3', label: 'Nano Banana 3' });
  });

  it('offers 8K and corrects an unsupported size to 1K', () => {
    expect(coerceImageSize('nano-banana-3', '8k')).toBe('8K');
    expect(coerceImageSize('nano-banana-3', '8192px')).toBe('8K');
    expect(coerceImageSize('nano-banana-3', '512px')).toBe('1K');
    expect(imageResolutionFor('nano-banana-3', '8K')).toBe('8192x8192');
  });

  it('owns all 14 preset aspect ratios', () => {
    expect(IMAGE_MODEL_ASPECT_RATIOS['nano-banana-3']).toHaveLength(14);
  });
});

describe('nanoBanana3OptionIssues', () => {
  const ok = { hasSourceImage: true, hasMask: false };

  it('accepts a plain generation and every option being absent', () => {
    expect(nanoBanana3OptionIssues({}, { hasSourceImage: false, hasMask: false })).toEqual([]);
    expect(usesNanoBanana3Options({})).toBe(false);
  });

  it('refuses source-image tasks without a source', () => {
    expect(
      nanoBanana3OptionIssues({ task: 'upscale' }, { hasSourceImage: false, hasMask: false }),
    ).toEqual(['task "upscale" needs a source image as the first reference image']);
  });

  it('pins mask edits to a mask and to 2K', () => {
    expect(nanoBanana3OptionIssues({ task: 'mask_edit' }, ok)).toContain(
      'task "mask_edit" needs a mask_image (white = editable)',
    );
    expect(
      nanoBanana3OptionIssues({ task: 'mask_edit' }, { ...ok, hasMask: true, imageSize: '4K' }),
    ).toEqual(['mask_edit renders at most 2K, not 4K']);
  });

  it('keeps upscale targets above 1K', () => {
    expect(nanoBanana3OptionIssues({ task: 'upscale' }, { ...ok, imageSize: '1K' })).toEqual([
      'upscale targets 2K, 4K or 8K, not 1K',
    ]);
  });

  it('requires targets for cutouts and a map for perception', () => {
    expect(nanoBanana3OptionIssues({ task: 'cutout' }, ok)).toHaveLength(1);
    expect(nanoBanana3OptionIssues({ task: 'perception' }, ok)).toHaveLength(1);
    expect(nanoBanana3OptionIssues({ task: 'perception', perception: 'depth' }, ok)).toEqual([]);
  });

  it('refuses a forced-transparent layer split', () => {
    expect(
      nanoBanana3OptionIssues({ task: 'split_layers', background: 'transparent' }, ok),
    ).toHaveLength(1);
  });

  it('bounds the layer count to 3..6', () => {
    expect(nanoBanana3OptionsSchema.safeParse({ layer_count: 2 }).success).toBe(false);
    expect(nanoBanana3OptionsSchema.safeParse({ layer_count: 6 }).success).toBe(true);
  });
});

describe('coerceNodeConfig for Nano Banana 3 controls', () => {
  it('keeps valid controls on nano-banana-3 and drops them elsewhere', () => {
    const kept = coerceNodeConfig('nanoGen', {
      model: 'nano-banana-3',
      background: 'transparent',
      thinkingLevel: 'high',
      grounding: true,
    });
    expect(kept.data).toMatchObject({ background: 'transparent', thinkingLevel: 'high', grounding: true });
    expect(kept.changes).toEqual([]);

    const dropped = coerceNodeConfig('nanoGen', { model: 'nano-banana-2', background: 'transparent' });
    expect(dropped.data.background).toBeUndefined();
    expect(dropped.changes).toHaveLength(1);

    const invalid = coerceNodeConfig('nanoGen', { model: 'nano-banana-3', thinkingLevel: 'max' });
    expect(invalid.data.thinkingLevel).toBeUndefined();
  });
});

describe('imageOutputRoleFor', () => {
  it('names each returned file', () => {
    expect(imageOutputRoleFor('split_layers', 'image/png')).toBe('layer');
    expect(imageOutputRoleFor('cutout', 'image/png')).toBe('cutout');
    expect(imageOutputRoleFor('layered_svg', 'image/svg+xml')).toBe('svg');
    expect(imageOutputRoleFor('layered_svg', 'image/png')).toBe('preview');
    expect(imageOutputRoleFor('perception', 'image/png')).toBe('map');
    expect(imageOutputRoleFor(undefined, 'image/jpeg')).toBe('image');
  });
});

describe('Nano Banana 3 actions', () => {
  it('parse their defaults from {}', () => {
    for (const id of [
      'image.upscale',
      'image.splitLayers',
      'image.cutout',
      'image.maskEdit',
      'image.layeredSvg',
      'image.perceptionMap',
    ] as const) {
      expect(ACTION_DEFS[id].config.safeParse({}).success).toBe(true);
    }
    expect(ACTION_DEFS['image.removeBackground'].config.parse({})).toMatchObject({
      engine: 'nano-banana-3',
    });
  });
});

describe('nanoBanana3ActionCall', () => {
  it('maps each action to its task, every one valid for the request schema', () => {
    for (const id of NANO_BANANA_3_ACTION_IDS) {
      const call = nanoBanana3ActionCall(id, {}, 'make the lamp brass');
      expect(call).not.toBeNull();
      expect(nanoBanana3OptionsSchema.safeParse(call?.options).success).toBe(true);
      expect(isServerNativeCreativeOp(id)).toBe(true);
    }
  });

  it('splits comma-separated cutout targets and layer names', () => {
    expect(nanoBanana3ActionCall('image.cutout', { targets: 'the lamp, the armchair' })?.options)
      .toMatchObject({ task: 'cutout', cutout_targets: ['the lamp', 'the armchair'] });
    expect(
      nanoBanana3ActionCall('image.splitLayers', { layerCount: 3, layerNames: 'gate\nbird' })?.options,
    ).toMatchObject({ task: 'split_layers', layer_count: 3, layer_names: ['gate', 'bird'] });
  });

  it('lets wired prompt text win over the config prompt', () => {
    expect(nanoBanana3ActionCall('image.maskEdit', { prompt: 'typed' }, 'wired')?.prompt).toBe('wired');
    expect(nanoBanana3ActionCall('image.maskEdit', { prompt: 'typed' })?.prompt).toBe('typed');
  });

  it('runs Remove Background on Nano Banana 3 by default, and not on the matte engine', () => {
    expect(nanoBanana3ActionCall('image.removeBackground', {})?.options.task).toBe('cutout');
    expect(nanoBanana3ActionCall('image.removeBackground', { engine: 'matte' })).toBeNull();
    expect(nanoBanana3ActionCall('image.removeBackground', { mode: 'replace' })).toBeNull();
    expect(nanoBanana3ActionCall('image.blur', {})).toBeNull();
  });

  it('refuses an action request for an op that is not Nano Banana 3', () => {
    const base = { brandId: crypto.randomUUID(), sourceAssetId: crypto.randomUUID() };
    expect(nanoBanana3ActionRequestSchema.safeParse({ ...base, actionId: 'image.upscale' }).success).toBe(true);
    expect(nanoBanana3ActionRequestSchema.safeParse({ ...base, actionId: 'image.blur' }).success).toBe(false);
  });
});
