// Draws one frame of the horizon. Takes the vgpu entry point it is given, so the browser, the
// tests and the still-image script all run the same code.
import type { Gpu, Surface, Target } from 'vgpu';
import { type HorizonLayout, STRIKE_LIFE, type Strike, strikeAge } from './horizonModel';
import { DOTS_WGSL, LIGHT_WGSL } from './horizonShaders';

type VgpuApi = Pick<typeof import('vgpu'), 'effect' | 'frame' | 'target'>;

export type HorizonFrame = {
  /** Seconds on the storm's own clock, which slows while someone types. */
  storm: number;
  /** 0 at rest, 1 while work is running. */
  pull: number;
  pointer: { x: number; y: number; strength: number };
  strike?: Strike;
};

/** The moment the baked still shows; the live view carries on from it. */
export const SETTLED: HorizonFrame = {
  storm: 43,
  pull: 0,
  pointer: { x: 0, y: 0, strength: 0 },
};

export function createHorizonRenderer(api: VgpuApi, gpu: Gpu, output: Surface | Target) {
  const lightShader = api.effect(gpu, LIGHT_WGSL, { label: 'horizon.light' });
  const dotsShader = api.effect(gpu, DOTS_WGSL, { label: 'horizon.dots' });
  let layout: HorizonLayout | undefined;
  let lights: Target | undefined;
  let grid: readonly [number, number] = [0, 0];

  return {
    resize(next: HorizonLayout) {
      layout = next;
      const gap = next.pitch * Math.SQRT2;
      // The 45 degree screen: two interleaved grids, one dot past each edge.
      const size = [Math.ceil(next.width / gap) + 1, 2 * Math.ceil(next.height / gap) + 1] as const;
      // A panel that changes width moves the edge, not the screen: keep the texture.
      if (size[0] === grid[0] && size[1] === grid[1]) return;
      grid = size;
      lights = api.target(gpu, { size, format: 'rgba8unorm' });
      dotsShader.set({ lights });
    },
    draw({ storm, pull, pointer, strike }: HorizonFrame) {
      if (!layout || !lights) return;
      const scene = {
        view: [layout.width, layout.height, layout.pitch, storm],
        hole: [layout.centerX, layout.centerY, layout.rim, layout.unit],
        state: [pull, layout.edge, layout.stage, 0],
        pointer: [pointer.x, pointer.y, pointer.strength, 0],
        quietA: [...layout.quiet[0]],
        quietB: [...layout.quiet[1]],
        strike: [strike?.arc ?? 0, strikeAge(storm, strike), STRIKE_LIFE, 0],
      };
      lightShader.set({ scene });
      dotsShader.set({ scene });
      const into = lights;
      api.frame(gpu, (current) => {
        current.pass(into, lightShader);
        current.pass(output, dotsShader);
      });
    },
  };
}
