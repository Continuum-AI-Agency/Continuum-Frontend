import { describe, expect, it } from 'bun:test';
import type { ClipEffectSpec } from '../render/effectSpec';
import { assertGpuLayersCanRender, layersNeedingWebGpu } from './renderLanes';

const stack = (...effects: [effectId: 'vhs' | 'vignette', enabled: boolean][]): ClipEffectSpec => ({
  shaderStack: {
    version: 1,
    effects: effects.map(([effectId, enabled]) => ({
      effectId,
      enabled,
      parameters: { amount: 0.5 },
      keyframes: [],
    })),
  },
});
const both = stack(['vhs', true], ['vignette', true]);

describe('layersNeedingWebGpu', () => {
  it('names every item, overlay, group and group child with an ordered stack', () => {
    expect(
      layersNeedingWebGpu({
        items: [{ itemId: 'a', effects: both }, { itemId: 'plain' }],
        overlays: [{ itemId: 'b', effects: both }],
        groups: [{ itemId: 'c', effects: both, overlays: [{ itemId: 'd', effects: both }] }],
      }),
    ).toEqual(['a', 'b', 'c', 'd'].map((itemId) => ({ itemId, effectIds: ['vhs', 'vignette'] })));
  });

  it('leaves looks the CPU pass draws alone', () => {
    expect(
      layersNeedingWebGpu({
        items: [
          { itemId: 'one', effects: stack(['vhs', true]) },
          { itemId: 'one-on', effects: stack(['vhs', true], ['vignette', false]) },
          // Several looks without an explicit stack: the CPU pass has a fixed order for them.
          { itemId: 'looks', effects: { vhs: { amount: 1 }, vignette: { amount: 1 } } },
        ],
      }),
    ).toEqual([]);
  });
});

describe('assertGpuLayersCanRender', () => {
  const layers = [{ itemId: 'a', effectIds: ['vhs', 'vignette'] }];

  it('names the clip and its effects when there is no adapter', async () => {
    await expect(assertGpuLayersCanRender(layers, async () => false)).rejects.toThrow(
      'no WebGPU, which these layers need for their stacked effects: "a" (vhs, vignette)',
    );
  });

  it('passes with an adapter, and never asks for one when nothing needs it', async () => {
    await assertGpuLayersCanRender(layers, async () => true);
    await assertGpuLayersCanRender([], async () => {
      throw new Error('asked');
    });
  });
});
