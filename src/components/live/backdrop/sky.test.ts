import { describe, expect, it } from 'bun:test';
import {
  figureSize,
  placeConstellations,
  SKY_FIGURES,
  SKY_MARGIN,
  SKY_SCALES,
  type SkyPlacement,
  type SkyRect,
} from './sky';

const boxOf = (placement: SkyPlacement): SkyRect => {
  const figure = SKY_FIGURES.find((one) => one.id === placement.id);
  if (!figure) throw new Error(placement.id);
  return { x: placement.x, y: placement.y, ...figureSize(figure, placement.scale) };
};

const gap = (a: SkyRect, b: SkyRect) =>
  Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width), b.y - (a.y + a.height), a.y - (b.y + b.height));

/** A canvas 1200 wide: a headline, a band of figures, two sections side by side, a long section. */
const CANVAS = { width: 1200, height: 1700 };
const MODULES: SkyRect[] = [
  { x: 0, y: 0, width: 1200, height: 180 },
  { x: 0, y: 240, width: 1200, height: 220 },
  { x: 0, y: 560, width: 560, height: 300 },
  { x: 640, y: 560, width: 560, height: 300 },
  { x: 0, y: 980, width: 1200, height: 480 },
];
const TITLES: SkyRect[] = [
  { x: 14, y: 520, width: 120, height: 24 },
  { x: 654, y: 520, width: 160, height: 24 },
  { x: 14, y: 940, width: 140, height: 24 },
];

describe('the real constellations', () => {
  it('are the four the owner picked, each a connected figure', () => {
    expect(SKY_FIGURES.map((figure) => figure.id)).toEqual([
      'cassiopeia',
      'ursa-major',
      'orion',
      'crux',
    ]);
    for (const figure of SKY_FIGURES) {
      for (const [from, to] of figure.lines) {
        expect(figure.stars[from], figure.id).toBeDefined();
        expect(figure.stars[to], figure.id).toBeDefined();
      }
      expect(figure.stars.some((star) => star.bright)).toBe(true);
    }
  });

  it('measures a figure with its glow, smaller at a smaller scale', () => {
    const cassiopeia = SKY_FIGURES[0];
    if (!cassiopeia) throw new Error('no figures');
    const whole = figureSize(cassiopeia, 1);
    // Its stars span 118 x 42, plus 8 px of glow on every side.
    expect(whole).toEqual({ width: 134, height: 58 });
    const small = figureSize(cassiopeia, 0.8);
    expect(small.width).toBeLessThan(whole.width);
    expect(small.height).toBeLessThan(whole.height);
  });
});

describe('placing the constellations', () => {
  const obstacles = [...MODULES, ...TITLES];

  it('puts every figure inside the canvas, clear of every module and title', () => {
    const placements = placeConstellations({ ...CANVAS, obstacles });
    expect(placements.length).toBeGreaterThan(0);
    for (const placement of placements) {
      const box = boxOf(placement);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(CANVAS.width);
      expect(box.y + box.height).toBeLessThanOrEqual(CANVAS.height);
      for (const obstacle of obstacles) {
        expect(gap(box, obstacle), `${placement.id} near a module`).toBeGreaterThanOrEqual(SKY_MARGIN);
      }
      expect(SKY_SCALES).toContain(placement.scale);
    }
  });

  it('keeps the figures apart from each other', () => {
    const placements = placeConstellations({ ...CANVAS, obstacles });
    const boxes = placements.map(boxOf);
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) expect(gap(a, b)).toBeGreaterThanOrEqual(SKY_MARGIN);
    }
  });

  it('uses the empty bands: beside a title and at the foot', () => {
    const placements = placeConstellations({ ...CANVAS, obstacles });
    const ids = placements.map((placement) => placement.id);
    expect(ids.length).toBe(4);
    // One lands in the band beside the section titles (y 460-560), one at the foot (past 1460).
    const ys = placements.map((placement) => placement.y);
    expect(ys.some((y) => y >= 460 && y < 560)).toBe(true);
    expect(ys.some((y) => y >= 1460)).toBe(true);
  });

  it('leaves a figure out when there is no room for it, and none on a full canvas', () => {
    expect(
      placeConstellations({
        ...CANVAS,
        obstacles: [{ x: 0, y: 0, width: CANVAS.width, height: CANVAS.height }],
      }),
    ).toEqual([]);
    // A canvas with room for only one figure draws one.
    const one = placeConstellations({ width: 150, height: 140, obstacles: [] });
    expect(one.length).toBe(1);
  });

  it('keeps a figure where it was while that place stays free', () => {
    const first = placeConstellations({ ...CANVAS, obstacles });
    // A module grows at the foot: figures elsewhere do not move.
    const grown = MODULES.map((module, i) =>
      i === MODULES.length - 1 ? { ...module, height: module.height + 40 } : module,
    );
    const second = placeConstellations({
      ...CANVAS,
      obstacles: [...grown, ...TITLES],
      previous: first,
    });
    const footY = 980 + 520 + SKY_MARGIN;
    for (const before of first) {
      const after = second.find((placement) => placement.id === before.id);
      if (boxOf(before).y + boxOf(before).height < 980) expect(after).toEqual(before);
    }
    for (const placement of second) {
      const box = boxOf(placement);
      if (box.y > 980) expect(box.y).toBeGreaterThanOrEqual(footY);
    }
  });

  it('moves a figure a module now covers', () => {
    const first = placeConstellations({ ...CANVAS, obstacles });
    const moved = first[0];
    if (!moved) throw new Error('nothing placed');
    const cover = boxOf(moved);
    const second = placeConstellations({
      ...CANVAS,
      obstacles: [...obstacles, cover],
      previous: first,
    });
    const again = second.find((placement) => placement.id === moved.id);
    if (again) expect(gap(boxOf(again), cover)).toBeGreaterThanOrEqual(SKY_MARGIN);
  });
});
