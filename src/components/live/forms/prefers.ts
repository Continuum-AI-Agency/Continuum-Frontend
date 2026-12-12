// What a form needs from the canvas, in the canvas's own terms: grid columns of the 12-column
// section (S = 3, M = 4, shared L = 6, L = 8, XL = 12) and a row class (short or tall), never
// pixels. A form declares it from the shape it draws (`FormSpec.prefers`), so the layout can give
// a module the room its content uses: a donut is not stretched across the canvas, a 90-day line is
// not squeezed into a metric's cell. Pure: no React.

/** Which way a drawing gets better with more room. `x`: more points or bars across (a line, a
 *  strip of columns); `y`: more rows (a ranked list); `both`: an area (a treemap, a scatter);
 *  `none`: a fixed figure (a donut, a ring, a set of figures). */
export type FormGrowth = 'x' | 'y' | 'both' | 'none';

export type FormPrefers = {
  /** Fewest columns the drawing reads in. */
  minCols: number;
  /** Columns past which the drawing gains nothing (when it does not grow in x). */
  idealCols: number;
  grows: FormGrowth;
  /** Needs a tall row (22rem) rather than a short one (18rem). */
  tall: boolean;
};

/** The column spans the canvas draws with, narrowest first. */
export const FORM_SPANS = [3, 4, 6, 8, 12] as const;

/** Rough width of one of the 12 columns at the canvas breakpoint, in px: turns a drawing's own
 *  per-point need into columns. Only ratios matter; the result snaps to FORM_SPANS. */
const COLUMN_PX = 90;

/** The narrowest canvas span that holds `cols` columns. */
export function snapCols(cols: number): number {
  for (const span of FORM_SPANS) if (cols <= span) return span;
  return 12;
}

/** A well-formed preference: both spans snapped, the ideal never under the minimum. */
export function prefer(
  minCols: number,
  idealCols: number,
  grows: FormGrowth,
  tall = false,
): FormPrefers {
  const min = snapCols(Math.max(1, minCols));
  return { minCols: min, idealCols: Math.max(min, snapCols(idealCols)), grows, tall };
}

/** Rows a list draws before it needs a tall row (header, hero and the take share the card). */
const SHORT_ROWS = 6;
/** Names longer than this want the wider list (the name column caps at 38% of the width). */
const LONG_NAME = 22;

/**
 * A list of rows (bars, lollipops, a status list): one row per item, up to `cap`. More items want
 * height, not width; long names want the wider list.
 */
export function listPrefers(labels: readonly string[], cap: number): FormPrefers {
  const rows = Math.min(labels.length, cap);
  const longest = Math.max(0, ...labels.slice(0, cap).map((label) => label.length));
  return prefer(4, longest > LONG_NAME ? 6 : 4, 'y', rows > SHORT_ROWS);
}

/**
 * A drawing across time: each point wants `pointPx` of width (a line packs tighter than columns),
 * several series want room for their legend, and more series than three want a tall row.
 */
export function seriesPrefers(points: number, series: number, pointPx: number): FormPrefers {
  const across = Math.ceil((points * pointPx) / COLUMN_PX);
  const ideal = Math.max(series >= 3 ? 6 : 4, across);
  return prefer(4, ideal, 'x', series >= 4);
}

/** A set of figures side by side (a KPI strip): a figure tile is about a column and a half wide
 *  (7.5rem), and three of them still read wrapped in a metric's four columns. */
export function figuresPrefers(count: number): FormPrefers {
  const figures = Math.max(count, 1);
  return prefer(Math.min(figures, 3) + 1, Math.ceil(figures * 1.5), 'none');
}

/** A table: about two columns per column of data; more than six rows want a tall row. */
export function tablePrefers(columns: number, rows: number): FormPrefers {
  return prefer(4, Math.min(12, Math.max(4, columns * 2)), 'x', rows > SHORT_ROWS);
}
