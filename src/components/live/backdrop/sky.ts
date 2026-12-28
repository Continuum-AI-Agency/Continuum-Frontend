// The constellations of the "Estrellas" backdrop (owner pick 2B with 2C's real figures,
// 2026-12-28): Casiopea, the Osa Mayor, Orión and the Cruz del Sur, placed only in the canvas's
// empty bands (between sections, beside a section's title, at the foot), never across a module.
// Pure: the canvas measures its modules and titles (LiveSky.tsx); this finds where each figure
// fits. A figure keeps its place while that place stays free, so nothing jumps as the canvas
// changes; one that no longer fits moves, and one with no room anywhere is left out.

export type SkyRect = { x: number; y: number; width: number; height: number };

export type SkyFigure = {
  id: 'cassiopeia' | 'ursa-major' | 'orion' | 'crux';
  /** Its stars in CSS px at scale 1 (y down); `bright` ones are drawn larger, with a glow. */
  stars: ReadonlyArray<{ x: number; y: number; bright?: boolean }>;
  /** The lines between its stars, by index. */
  lines: ReadonlyArray<readonly [number, number]>;
};

export type SkyPlacement = { id: SkyFigure['id']; x: number; y: number; scale: number };

/** Each figure, drawn from its brightest stars as seen from the ground. */
export const SKY_FIGURES: readonly SkyFigure[] = [
  {
    // The W.
    id: 'cassiopeia',
    stars: [
      { x: 0, y: 4 },
      { x: 28, y: 38 },
      { x: 58, y: 12, bright: true },
      { x: 88, y: 46 },
      { x: 118, y: 14 },
    ],
    lines: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
  },
  {
    // The handle (0-3) and the bowl (3-6).
    id: 'ursa-major',
    stars: [
      { x: 0, y: 0 },
      { x: 31, y: 5 },
      { x: 54, y: 19 },
      { x: 78, y: 29, bright: true },
      { x: 85, y: 54 },
      { x: 119, y: 56 },
      { x: 117, y: 29 },
    ],
    lines: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 3],
    ],
  },
  {
    // Betelgeuse and Bellatrix (shoulders), Meissa (head), the belt, Saiph and Rigel.
    id: 'orion',
    stars: [
      { x: 4, y: 14, bright: true },
      { x: 40, y: 18 },
      { x: 22, y: 2 },
      { x: 14, y: 48 },
      { x: 21, y: 51 },
      { x: 28, y: 54 },
      { x: 8, y: 88 },
      { x: 44, y: 82, bright: true },
    ],
    lines: [
      [2, 0],
      [2, 1],
      [0, 3],
      [1, 5],
      [3, 4],
      [4, 5],
      [3, 6],
      [5, 7],
    ],
  },
  {
    // Gacrux to Acrux, Mimosa to Delta Crucis; Epsilon on its own.
    id: 'crux',
    stars: [
      { x: 24, y: 0 },
      { x: 26, y: 64, bright: true },
      { x: 0, y: 28 },
      { x: 46, y: 24 },
      { x: 36, y: 42 },
    ],
    lines: [
      [0, 1],
      [2, 3],
    ],
  },
];

/** Room a star's glow takes past its centre, so a figure's box holds all of it. */
export const SKY_STAR_PAD = 8;
/** Air between a figure and a module, a title or another figure. */
export const SKY_MARGIN = 20;
/** The sizes a figure may be drawn at: whole, or a little smaller where the band is tight. */
export const SKY_SCALES = [1, 0.8] as const;
/** The search walks the canvas in steps this size (px). */
const STEP = 16;

/** A figure's box at a scale, its glow included. */
export function figureSize(figure: SkyFigure, scale: number): { width: number; height: number } {
  const xs = figure.stars.map((star) => star.x);
  const ys = figure.stars.map((star) => star.y);
  return {
    width: Math.ceil((Math.max(...xs) - Math.min(...xs)) * scale + 2 * SKY_STAR_PAD),
    height: Math.ceil((Math.max(...ys) - Math.min(...ys)) * scale + 2 * SKY_STAR_PAD),
  };
}

const overlaps = (a: SkyRect, b: SkyRect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const grow = (rect: SkyRect, by: number): SkyRect => ({
  x: rect.x - by,
  y: rect.y - by,
  width: rect.width + 2 * by,
  height: rect.height + 2 * by,
});

const centre = (rect: SkyRect) => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });

/**
 * Where each figure goes on a canvas `width` × `height` (px) whose modules and titles are
 * `obstacles`. `previous` placements are kept while they still fit. A new place is the free spot
 * farthest from the figures already placed (the first one: the free spot nearest the top), so the
 * figures spread over the canvas instead of bunching.
 */
export function placeConstellations({
  width,
  height,
  obstacles,
  previous = [],
  figures = SKY_FIGURES,
}: {
  width: number;
  height: number;
  obstacles: readonly SkyRect[];
  previous?: readonly SkyPlacement[];
  figures?: readonly SkyFigure[];
}): SkyPlacement[] {
  const blocked = obstacles.map((rect) => grow(rect, SKY_MARGIN));
  const placed: Array<SkyPlacement & { box: SkyRect }> = [];
  const free = (box: SkyRect) =>
    box.x >= 0 &&
    box.y >= 0 &&
    box.x + box.width <= width &&
    box.y + box.height <= height &&
    !blocked.some((rect) => overlaps(rect, box)) &&
    !placed.some((other) => overlaps(grow(other.box, SKY_MARGIN), box));
  const boxOf = (figure: SkyFigure, x: number, y: number, scale: number): SkyRect => ({
    x,
    y,
    ...figureSize(figure, scale),
  });

  type Candidate = SkyPlacement & { box: SkyRect };
  /** The free spot for `figure` at `scale` that spreads the figures most, or null. */
  const bestSpot = (figure: SkyFigure, scale: number): Candidate | null => {
    const size = figureSize(figure, scale);
    let best: Candidate | null = null;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (let y = 0; y + size.height <= height; y += STEP) {
      for (let x = 0; x + size.width <= width; x += STEP) {
        const box = { x, y, ...size };
        if (!free(box)) continue;
        const here = centre(box);
        // The first figure takes the topmost free spot; the next ones, the farthest from the rest.
        const score =
          placed.length === 0
            ? -y
            : Math.min(
                ...placed.map((other) => {
                  const there = centre(other.box);
                  return Math.hypot(here.x - there.x, here.y - there.y);
                }),
              );
        if (score > bestScore) {
          bestScore = score;
          best = { id: figure.id, x, y, scale, box };
        }
      }
    }
    return best;
  };

  for (const figure of figures) {
    const held = previous.find((placement) => placement.id === figure.id);
    if (held) {
      const box = boxOf(figure, held.x, held.y, held.scale);
      if (free(box)) {
        placed.push({ ...held, box });
        continue;
      }
    }
    // The whole figure where it fits; a little smaller only where nothing whole does.
    const spot = SKY_SCALES.reduce<Candidate | null>(
      (found, scale) => found ?? bestSpot(figure, scale),
      null,
    );
    if (spot) placed.push(spot);
  }
  return placed.map(({ id, x, y, scale }) => ({ id, x, y, scale }));
}
