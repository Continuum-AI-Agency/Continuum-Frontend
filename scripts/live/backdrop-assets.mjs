#!/usr/bin/env node
// The Live canvas backdrops "Grano fino" and "Estrellas" are small static tiles in
// public/live/backdrop/, drawn here once with a fixed seed so every build ships the same bytes and
// nothing is generated in the browser. All are alpha masks: the shapes are black at an opacity, and
// the page paints them through `mask-image` in a --live-* token colour (shell/frame.ts), so one file
// serves light and dark.
//
// "Estrellas" follows the sky the owner picked on 2026-12-28 (option 2B, with 2C's constellations):
// stars you can see, 1 to 5 px in three brightnesses, a few of the brightest with a four-point
// glint. Two tiles of different sizes (stardust 1180px: the dim and middle stars; starlight 1630px:
// the bright ones and their glints) so the sky only repeats every few thousand pixels and no grid
// shows. The constellations are not in a tile: they are real figures placed in the canvas's empty
// bands (backdrop/LiveSky.tsx), so none ever crosses a chart.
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

/** Tiles are drawn at twice their CSS size, so a 1px star is a crisp dot. */
const SCALE = 2;
/** Shown sizes in CSS px; their least common multiple is far beyond any screen. */
export const STARDUST_TILE = 1180;
export const STARLIGHT_TILE = 1630;

/**
 * The three brightnesses (the picked mockup's recipe): a star's diameter in CSS px and its
 * opacity, each drawn from a range. Most stars are dim; one in four is a middle star; the bright
 * ones are few and carry the glints.
 */
export const STAR_CLASSES = {
  dim: { diameter: [1, 2], opacity: [0.35, 0.55] },
  mid: { diameter: [2, 3.2], opacity: [0.6, 0.8] },
  bright: { diameter: [3.4, 5], opacity: [0.95, 0.95] },
};
/** Stars per tile: about 2 per 10,000 px² over both tiles, as in the picked mockup. */
const STARDUST_STARS = 230;
const STARDUST_MID_SHARE = 0.25;
const STARLIGHT_BRIGHT = 40;
const STARLIGHT_MID = 30;
/** Half the bright stars carry a glint: a thin cross 10px wide. */
const GLINT_SHARE = 0.5;
const GLINT_LENGTH = 10;
const GLINT_WIDTH = 0.7;
const GLINT_OPACITY = 0.5;

const svg = (size, body) =>
  [
    // A mask tile, never shown as an image: nothing in it for a screen reader.
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">`,
    ...body,
    '</svg>',
    '',
  ].join('\n');

/** A dot that straddles an edge is drawn again on the far side, so the tile repeats seamlessly. */
function wrapped(x, y, r, size) {
  const wraps = (v) => (v < r ? [0, size] : v > size - r ? [0, -size] : [0]);
  return wraps(x).flatMap((dx) => wraps(y).map((dy) => [x + dx, y + dy]));
}

/** Dots as relative moves, row by row: the shortest path text for many scattered stars. */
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

const between = (R, [low, high]) => low + R() * (high - low);

/**
 * Stars of one tile: each a zero-length round-capped stroke as wide as the star, stars of like size
 * and opacity sharing one path (sizes in steps of 0.5px, opacities in sixteenths), which keeps a few
 * hundred of them small.
 */
function starPaths(stars, size) {
  const buckets = new Map();
  for (const { x, y, diameter, opacity } of stars) {
    const width = Math.round(diameter * SCALE * 2) / 2;
    const key = `${fixed(width, 1)}|${fixed(Math.round(opacity * 16) / 16, 3)}`;
    const points = buckets.get(key) ?? [];
    for (const [wx, wy] of wrapped(x, y, width / 2, size)) points.push([Math.round(wx), Math.round(wy)]);
    buckets.set(key, points);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, points]) => {
      const [width, opacity] = key.split('|');
      return `<path stroke-width="${width}" stroke-opacity="${opacity}" d="${relativeDots(points)}"/>`;
    });
}

function scatter(R, size, count, kind) {
  const stars = [];
  for (let i = 0; i < count; i++) {
    const star = STAR_CLASSES[kind];
    stars.push({
      x: R() * size,
      y: R() * size,
      diameter: between(R, star.diameter),
      opacity: between(R, star.opacity),
      kind,
    });
  }
  return stars;
}

/** Stardust: the dim and middle stars, the bulk of the sky. */
export function renderStardustSvg() {
  const size = STARDUST_TILE * SCALE;
  const R = rng(4892);
  const mid = Math.round(STARDUST_STARS * STARDUST_MID_SHARE);
  const stars = [
    ...scatter(R, size, STARDUST_STARS - mid, 'dim'),
    ...scatter(R, size, mid, 'mid'),
  ];
  return svg(size, [
    `<g fill="none" stroke="black" stroke-linecap="round">${starPaths(stars, size).join('')}</g>`,
  ]);
}

/** Starlight: the bright stars, half of them with a glint, and a few more middle ones. */
export function renderStarlightSvg() {
  const size = STARLIGHT_TILE * SCALE;
  const R = rng(1630);
  const margin = GLINT_LENGTH * SCALE;
  const bright = scatter(R, size - 2 * margin, STARLIGHT_BRIGHT, 'bright').map((star) => ({
    ...star,
    x: star.x + margin,
    y: star.y + margin,
  }));
  const stars = [...bright, ...scatter(R, size, STARLIGHT_MID, 'mid')];
  const half = (GLINT_LENGTH * SCALE) / 2;
  const glints = bright
    .filter(() => R() < GLINT_SHARE)
    .map(({ x, y }) => {
      const [cx, cy] = [Math.round(x), Math.round(y)];
      return `M${cx - half} ${cy}h${2 * half}M${cx} ${cy - half}v${2 * half}`;
    });
  return svg(size, [
    `<g fill="none" stroke="black" stroke-linecap="round">${starPaths(stars, size).join('')}</g>`,
    `<path fill="none" stroke="black" stroke-linecap="round" stroke-width="${fixed(GLINT_WIDTH * SCALE, 2)}" stroke-opacity="${GLINT_OPACITY}" d="${glints.join('')}"/>`,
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
  'starlight.svg': renderStarlightSvg,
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
