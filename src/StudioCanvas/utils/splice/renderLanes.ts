import type { ClipEffectSpec } from '../render/effectSpec';
import { shaderStackFromClipEffects } from '../render/shaderStack';

// What a render can only draw on WebGPU, found before any media is opened. An ordered stack of
// two or more shader effects has no CPU path that keeps its look, so without an adapter the
// render stops here and says which clip needs it, instead of failing at that clip's first frame.

type Layer = { itemId: string; effects?: ClipEffectSpec };
export type GpuLayer = { itemId: string; effectIds: string[] };

/** Mirrors the branch in `frameDraw`'s prepareSource that hands a frame to the shader stack. */
export function layersNeedingWebGpu(input: {
  items: Layer[];
  overlays?: Layer[];
  groups?: (Layer & { overlays: Layer[] })[];
}): GpuLayer[] {
  const layers = [
    ...input.items,
    ...(input.overlays ?? []),
    ...(input.groups ?? []).flatMap((group) => [group, ...group.overlays]),
  ];
  return layers.flatMap(({ itemId, effects }) => {
    if (!effects?.shaderStack) return [];
    const effectIds = shaderStackFromClipEffects(effects)
      .effects.filter((effect) => effect.enabled)
      .map((effect) => effect.effectId);
    return effectIds.length > 1 ? [{ itemId, effectIds }] : [];
  });
}

type GpuNavigator = { gpu?: { requestAdapter: () => Promise<unknown> } };

export const hasWebGpuAdapter = async (): Promise<boolean> => {
  const { gpu } = (globalThis.navigator ?? {}) as GpuNavigator;
  return Boolean(await gpu?.requestAdapter().catch(() => null));
};

export async function assertGpuLayersCanRender(
  layers: GpuLayer[],
  available: () => Promise<boolean> = hasWebGpuAdapter,
): Promise<void> {
  if (layers.length === 0 || (await available())) return;
  const named = layers.map((layer) => `"${layer.itemId}" (${layer.effectIds.join(', ')})`);
  throw new Error(
    `This browser has no WebGPU, which these layers need for their stacked effects: ${named.join('; ')}.`,
  );
}
