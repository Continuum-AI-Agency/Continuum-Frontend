#!/usr/bin/env node
// The Live canvas backdrops "Grano fino" and "Estrellas" are small static tiles in
// public/live/backdrop/, drawn here once with a fixed seed so every build ships the same bytes and
// nothing is generated in the browser. All are alpha masks: the shapes are black at an opacity, and
// the page paints them through `mask-image` in a --live-* token colour, so one file serves light and
// dark. The stars keep the owner-approved preview's recipe (fondos-live.html, tex('stars')): its
// speck sizes, opacities, sparkles and constellation shapes at its light-theme strength. Where the
// preview repeated one 350px tile, the sky here is two tiles of different sizes (stardust 1180px,
// constellations 1630px) so the pattern only repeats every few thousand pixels and no grid shows.
//
// Run: node scripts/live/backdrop-assets.mjs   (writes the files)
//      node scripts/live/backdrop-assets.mjs --check   (exits 1 when the committed files drift)

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The preview's seeded generator (mulberry32). */
// biome-ignore-start lint/suspicious/noBitwiseOperators: mulberry32 is bitwise by definition.
function rng(seed) {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// biome-ignore-end lint/suspicious/noBitwiseOperators: mulberry32 is bitwise by definition.

const fixed = (n, digits = 1) => Number(n.toFixed(digits)).toString();

/** Tiles are drawn at twice their CSS size, as the preview did, so a 0.35 radius is a crisp speck. */
const SCALE = 2;
/** Shown sizes in CSS px; their least common multiple is far beyond any screen. */
export const STARDUST_TILE = 1180;
export const CONSTELLATIONS_TILE = 1630;
/** The preview's light-theme strength for stars. */
const STRENGTH = 1.7;
/**
 * The owner wants the sky to read in light theme, so the tiles carry a further boost: 1.7x on the
 * specks and sparkles, 2x on the constellations. Dark paints them through a thinner colour
 * (frame.ts) so it stays where the preview had it.
 */
export const LIGHT_BOOST = { stardust: 1.7, constellations: 2 };
const alpha = (a, boost) => fixed(Math.min(1, a * boost), 3);
/** The preview's density: 200 specks and 4 sparkles on a 350px tile. */
const PREVIEW_TILE = 350;

const svg = (size, body) =>
  [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`,
    ...body,
    '</svg>',
    '',
  ].join('\n');

/** A dot that straddles an edge is drawn again on the far side, so the tile repeats seamlessly. */
function wrapped(x, y, r, size) {
  const wraps = (v) => (v < r ? [0, size] : v > size - r ? [0, -size] : [0]);
  return wraps(x).flatMap((dx) => wraps(y).map((dy) => [x + dx, y + dy]));
}

/** Dots as relative moves, row by row: the shortest path text for many scattered specks. */
function relativeDots(points) {
  const sorted = [...points].sort(([ax, ay], [bx, by]) => ay - by || ax - bx);
  let [cx, cy] = [0, 0];
  return sorted
    .map(([x, y], i) => {
      const step = i === 0 ? `M${x} ${y}` : `m${x - cx} ${y - cy}`.replace(' -', '-');
      [cx, cy] = [x, y];
      return `${step}h0`;
    })
    .join('');
}

/**
 * Stardust: the preview's specks at its density, mostly 0.35-0.8 with one in sixteen a little
 * larger and brighter, plus a few thin 4-point sparkles. Each speck is a zero-length round-capped
 * stroke, and specks of like size and opacity share one path, which keeps ~2,300 of them small.
 */
export function renderStardustSvg() {
  const size = STARDUST_TILE * SCALE;
  const R = rng(4892);
  const density = (STARDUST_TILE / PREVIEW_TILE) ** 2;
  const buckets = new Map();
  for (let i = 0; i < Math.round(200 * density); i++) {
    const big = R() < 0.06;
    const x = R() * size;
    const y = R() * size;
    const r = big ? 0.9 + R() * 0.5 : 0.35 + R() * 0.45;
    const a = Math.min(1, ((big ? 0.22 : 0.08) + R() * 0.16 * STRENGTH) * LIGHT_BOOST.stardust);
    const key = `${fixed(Math.round(r * 10) / 5, 1)}|${fixed(Math.round(a * 16) / 16, 3)}`;
    const points = buckets.get(key) ?? [];
    for (const [wx, wy] of wrapped(x, y, r, size)) points.push([Math.round(wx), Math.round(wy)]);
    buckets.set(key, points);
  }
  const specks = [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, points]) => {
      const [width, opacity] = key.split('|');
      return `<path stroke-width="${width}" stroke-opacity="${opacity}" d="${relativeDots(points)}"/>`;
    });
  const sparkles = [];
  for (let i = 0; i < 10; i++) {
    const x = Math.round(R() * (size - 20) + 10);
    const y = Math.round(R() * (size - 20) + 10);
    sparkles.push(`M${x - 2.5} ${y}h5M${x} ${y - 2.5}v5`);
  }
  return svg(size, [
    `<g fill="none" stroke="black" stroke-linecap="round">${specks.join('')}</g>`,
    `<path fill="none" stroke="black" stroke-width="0.6" stroke-opacity="${alpha(0.18 * STRENGTH, LIGHT_BOOST.stardust)}" d="${sparkles.join('')}"/>`,
  ]);
}

/**
 * Constellations: six small figures of 5-6 stars joined by a hairline, one in each sixth of a tile
 * larger than the stardust's (two or three in a desktop view), jittered so they never line up.
 */
export function renderConstellationsSvg() {
  const size = CONSTELLATIONS_TILE * SCALE;
  const R = rng(1630);
  const lines = [];
  const stars = [];
  for (let g = 0; g < 6; g++) {
    let px = (((g % 3) + 0.15 + R() * 0.6) / 3) * size;
    let py = ((Math.floor(g / 3) + 0.15 + R() * 0.6) / 2) * size;
    const pts = [[px, py]];
    const count = 5 + Math.floor(R() * 2);
    for (let i = 1; i < count; i++) {
      px += (R() - 0.4) * 60;
      py += (R() - 0.5) * 50;
      pts.push([px, py]);
    }
    lines.push(pts.map(([x, y], i) => `${i ? 'L' : 'M'}${fixed(x)} ${fixed(y)}`).join(''));
    for (const [x, y] of pts) stars.push(`M${fixed(x)} ${fixed(y)}h0`);
  }
  return svg(size, [
    `<path fill="none" stroke="black" stroke-width="0.6" stroke-opacity="${alpha(0.1 * STRENGTH, LIGHT_BOOST.constellations)}" d="${lines.join('')}"/>`,
    `<path fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-opacity="${alpha(0.3 * STRENGTH, LIGHT_BOOST.constellations)}" d="${stars.join('')}"/>`,
  ]);
}

/** Grain tile: 220 drawn, 110px shown. Seeded, stitched fractal noise, all of it in alpha. */
export const GRAIN_TILE = 220;

export function renderGrainSvg() {
  const s = GRAIN_TILE;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">`,
    '<filter id="g" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">',
    '<feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="1077" stitchTiles="stitch"/>',
    '<feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 2.4 0 0 0 -0.7"/>',
    '</filter>',
    `<rect width="${s}" height="${s}" filter="url(#g)"/>`,
    '</svg>',
    '',
  ].join('\n');
}

export const BACKDROP_ASSETS = {
  'stardust.svg': renderStardustSvg,
  'constellations.svg': renderConstellationsSvg,
  'grain.svg': renderGrainSvg,
};

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../public/live/backdrop');

function main() {
  const check = process.argv.includes('--check');
  mkdirSync(OUT_DIR, { recursive: true });
  let drift = false;
  for (const [name, render] of Object.entries(BACKDROP_ASSETS)) {
    const path = join(OUT_DIR, name);
    const svg = render();
    if (check) {
      let current = '';
      try {
        current = readFileSync(path, 'utf8');
      } catch {}
      if (current !== svg) {
        drift = true;
        console.error(`${name} is stale: run node scripts/live/backdrop-assets.mjs`);
      }
    } else {
      writeFileSync(path, svg);
      console.log(`${name}: ${Buffer.byteLength(svg)} bytes`);
    }
  }
  if (drift) process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
