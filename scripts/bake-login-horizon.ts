// Bakes the login stage's first paint: bun scripts/bake-login-horizon.ts
// Needs a WebGPU adapter; a software one is enough. Run it after any change to the horizon.
import sharp from 'sharp';
import { effect, frame, init, target } from 'vgpu/node';
import { layoutHorizon, NO_RECT } from '../src/app/[locale]/(auth)/login/horizon/horizonModel';
import {
  createHorizonRenderer,
  SETTLED,
} from '../src/app/[locale]/(auth)/login/horizon/horizonRenderer';

// quiet: where the logo sits, kept clear of dots as the live view keeps it.
const STILLS = [
  { name: 'horizon-wide', width: 1600, height: 1000, stage: 1160, quiet: [14, 8, 262, 84] },
  { name: 'horizon-tablet', width: 860, height: 520, stage: 860, quiet: [8, 4, 186, 58] },
  { name: 'horizon-phone', width: 430, height: 400, stage: 430, quiet: [8, 4, 186, 58] },
] as const;
const DENSITY = 1.5;

const gpu = await init();
for (const { name, width, height, stage, quiet } of STILLS) {
  const size = [width * DENSITY, height * DENSITY] as const;
  const output = target(gpu, { size, format: 'rgba8unorm' });
  const renderer = createHorizonRenderer({ effect, frame, target }, gpu, output);
  // Drawn to the full width; the page clips it at the panel.
  renderer.resize({ ...layoutHorizon(width, height, stage, [quiet, NO_RECT]), edge: width });
  renderer.draw(SETTLED);
  const file = `public/assets/login/${name}.avif`;
  const { size: bytes } = await sharp(await output.read(), {
    raw: { width: size[0], height: size[1], channels: 4 },
  })
    .removeAlpha()
    .avif({ quality: 30, effort: 3 })
    .toFile(file);
  console.log(file, bytes);
}
gpu.dispose();
