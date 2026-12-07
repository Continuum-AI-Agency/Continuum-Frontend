// Live — the zone layout solver. Pure: modules in, non-overlapping grid placements out.
//
// The canvas is a 12-column grid with four zones:
//   headline — one full-width module at the top that does not move as others arrive: the first
//              module in the canvas order (the Backend keeps it first and never ages it). With no
//              order to go by, the oldest XL module, else the oldest narrative (the brief).
//   focus    — 8 columns when the rail holds anything, 12 otherwise. Modules are packed first-fit
//              into explicit cells, so two modules can never claim the same cell.
//   rail     — 4 columns on the right: the live S and M modules besides the headline, in canvas
//              order, at most LIVE_RAIL_MAX; any beyond that join the focus.
//   shelf    — a strip of chips for aged modules and for whatever the caps leave out.
// The rail and the focus cap are the Backend's rules (Continuum-Backend/App/live/layout.ts,
// `solveLayout` and `holdFocusCap`), applied to the same modules in the same order, so the canvas
// never shelves a module the Backend stored as active: past LIVE_FOCUS_MAX focus modules besides
// the headline (pinned and locked ones count), the unpinned, unlocked ones touched on the oldest
// turn go to the shelf, the lower on the canvas first among a turn. A locked canvas is not capped
// by recency (it is the board as agreed). `solveAndFit` then fits module heights to the stage,
// shelving the last unheld focus module while a row would fall under its minimum height.
// Order inside a zone is the canvas order (`canvas.moduleIds`, which the Backend keeps: a new
// module goes just under the headline), unknown ids last and newest first. An update or refresh
// keeps a module's place in that order, so it keeps its cell and transforms in place.
//
// Ageing is computed here too, from the canvas turn, so a canvas renders honestly even before
// the Backend has rewritten a module's state: pinned, locked and the headline never age, a locked
// canvas ages nothing, and a module LIVE_SHELF_TURNS turns old goes to the shelf.

import {
  LIVE_AGING_TURNS,
  LIVE_FOCUS_COLUMNS,
  LIVE_FOCUS_MAX,
  LIVE_GRID_COLUMNS,
  LIVE_RAIL_COLUMNS,
  LIVE_RAIL_MAX,
  LIVE_SHELF_TURNS,
  type LiveArchetype,
  type LiveModule,
  type LiveSize,
} from '@continuum/contracts';

export type LiveLayoutZone = 'headline' | 'focus' | 'rail' | 'shelf';
export type LiveEffectiveState = 'active' | 'aging' | 'shelved';

export type LivePlacement = {
  id: string;
  zone: LiveLayoutZone;
  state: LiveEffectiveState;
  /** 1-based column inside the zone's own grid. */
  col: number;
  colSpan: number;
  /** 1-based row inside the zone's own grid. */
  row: number;
  rowSpan: number;
  /** Pinned or locked: no cap moves it to the shelf. */
  held?: boolean;
};

export type LiveLayout = {
  headline: LivePlacement | null;
  focus: LivePlacement[];
  rail: LivePlacement[];
  shelf: LivePlacement[];
  /** Width of the focus grid: 8 beside a rail, 12 without one. */
  focusColumns: number;
  focusRows: number;
  shelfColumns: number;
};

export type LiveLayoutOptions = {
  /** The canvas turn modules age against; absent = trust each module's own state. */
  canvasTurn?: number;
  /** The canvas order (`canvas.moduleIds`); its first live module is the headline. */
  order?: readonly string[];
  /** A locked canvas does not change with context: nothing ages on it. */
  canvasLocked?: boolean;
  /** Modules to draw on the shelf whatever their state (the height fit's overflow). */
  shelveIds?: ReadonlySet<string>;
};

export const LIVE_SHELF_SPAN = 3;

/** Columns a module takes in a focus grid of `columns` width. */
export function focusSpan(size: LiveSize, columns: number): number {
  if (columns <= LIVE_FOCUS_COLUMNS) {
    return size === 'S' || size === 'M' ? LIVE_FOCUS_COLUMNS / 2 : LIVE_FOCUS_COLUMNS;
  }
  if (size === 'S') return 3;
  if (size === 'M') return 4;
  if (size === 'L') return 8;
  return columns;
}

/** An aging focus module steps down to half the focus width, as the demo's previous-turn pieces do. */
export function agingSize(size: LiveSize): LiveSize {
  return size === 'L' || size === 'XL' ? 'M' : size;
}

const isHeld = (module: LiveModule) => module.pinned || module.locked;

/** The sizes the rail takes, as on the Backend. */
const RAIL_SIZES: ReadonlySet<LiveSize> = new Set(['S', 'M']);

/**
 * The Backend's `holdFocusCap`: the ids to shelve so that at most LIVE_FOCUS_MAX focus modules
 * stay besides the headline. Held modules count toward the cap but are never shelved; among the
 * rest the oldest turn goes first, and within a turn the one lower on the canvas. `focus` is in
 * canvas order.
 */
function holdFocusCap(focus: readonly LiveModule[]): Set<string> {
  const excess = focus.length - LIVE_FOCUS_MAX;
  if (excess <= 0) return new Set();
  return new Set(
    focus
      .map((module, index) => ({ module, index }))
      .filter(({ module }) => !isHeld(module))
      .sort((a, b) => a.module.turn - b.module.turn || b.index - a.index)
      .slice(0, excess)
      .map(({ module }) => module.id),
  );
}

export function effectiveState(
  module: LiveModule,
  options: LiveLayoutOptions = {},
): LiveEffectiveState {
  if (module.pinned || module.locked) return 'active';
  if (module.state === 'shelved' || module.zone === 'shelf') return 'shelved';
  if (options.canvasLocked || options.canvasTurn === undefined) {
    return module.state === 'aging' ? 'aging' : 'active';
  }
  const age = options.canvasTurn - module.turn;
  if (age >= LIVE_SHELF_TURNS) return 'shelved';
  if (module.state === 'aging' || age >= LIVE_AGING_TURNS) return 'aging';
  return 'active';
}

/** Newest placement first; id breaks ties so the order is total. */
function newestFirst(a: LiveModule, b: LiveModule): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Canvas order first (ids it lists, in its order), then the rest newest first. */
export function moduleComparator(order: readonly string[] = []) {
  const position = new Map(order.map((id, index) => [id, index]));
  return (a: LiveModule, b: LiveModule): number => {
    const pa = position.get(a.id);
    const pb = position.get(b.id);
    if (pa !== undefined && pb !== undefined) return pa - pb;
    if (pa !== undefined) return -1;
    if (pb !== undefined) return 1;
    return newestFirst(a, b);
  };
}

const byOldest = (a: LiveModule, b: LiveModule) =>
  a.createdAt !== b.createdAt ? (a.createdAt < b.createdAt ? -1 : 1) : a.id < b.id ? -1 : 1;

function pickHeadline(
  candidates: readonly LiveModule[],
  order: readonly string[],
): LiveModule | null {
  const listed = new Set(order);
  const first = candidates
    .filter((module) => listed.has(module.id))
    .sort(moduleComparator(order))[0];
  if (first) return first;
  const xl = candidates.filter((module) => module.size === 'XL');
  const pinnedXl = xl.filter((module) => module.pinned).sort(byOldest);
  if (pinnedXl[0]) return pinnedXl[0];
  const oldestXl = xl.slice().sort(byOldest)[0];
  if (oldestXl) return oldestXl;
  const narrative = candidates.filter((module) => module.archetype === 'narrative').sort(byOldest);
  return narrative[0] ?? null;
}

/** First-fit packing into a `columns`-wide grid of single-row cells. Never overlaps. */
function pack(
  modules: readonly LiveModule[],
  columns: number,
  zone: LiveLayoutZone,
  spanOf: (module: LiveModule) => number,
  stateOf: (module: LiveModule) => LiveEffectiveState,
): { placements: LivePlacement[]; rows: number } {
  const occupied: boolean[][] = [];
  const free = (row: number, col: number, span: number) => {
    const cells = occupied[row] ?? [];
    for (let c = col; c < col + span; c += 1) if (cells[c]) return false;
    return true;
  };
  const placements: LivePlacement[] = [];
  for (const module of modules) {
    const span = Math.max(1, Math.min(columns, spanOf(module)));
    let placed = false;
    for (let row = 0; !placed; row += 1) {
      for (let col = 0; col + span <= columns; col += 1) {
        if (!free(row, col, span)) continue;
        const cells = occupied[row] ?? [];
        for (let c = col; c < col + span; c += 1) cells[c] = true;
        occupied[row] = cells;
        placements.push({
          id: module.id,
          zone,
          state: stateOf(module),
          col: col + 1,
          colSpan: span,
          row: row + 1,
          rowSpan: 1,
        });
        placed = true;
        break;
      }
    }
  }
  return { placements, rows: occupied.length };
}

/**
 * The last module of a focus row takes the columns left empty after it, so a row never ends in a
 * hole beside the rail (a lone M metric next to an 8-wide row above it). Placements only grow to
 * the right into free cells, so packing order and the no-overlap guarantee hold.
 */
export function fillRowEnds(
  placements: readonly LivePlacement[],
  columns: number,
): LivePlacement[] {
  const lastInRow = new Map<number, LivePlacement>();
  for (const placement of placements) {
    const current = lastInRow.get(placement.row);
    if (!current || placement.col > current.col) lastInRow.set(placement.row, placement);
  }
  return placements.map((placement) => {
    if (lastInRow.get(placement.row) !== placement) return placement;
    const end = placement.col - 1 + placement.colSpan;
    return end < columns ? { ...placement, colSpan: columns - placement.col + 1 } : placement;
  });
}

export function solveLiveLayout(
  modules: readonly LiveModule[],
  options: LiveLayoutOptions = {},
): LiveLayout {
  const order = options.order ?? [];
  const compare = moduleComparator(order);
  const forced = options.shelveIds ?? new Set<string>();
  const visible = modules.filter((module) => module.state !== 'removed');
  const states = new Map(visible.map((module) => [module.id, effectiveState(module, options)]));
  // The headline never ages, as on the Backend; with a canvas order it is chosen before ageing.
  const ordered = visible.slice().sort(compare);
  const orderedHead =
    order.length > 0 ? ordered.find((module) => order.includes(module.id)) : undefined;
  if (orderedHead) states.set(orderedHead.id, 'active');
  for (const id of forced) if (states.has(id) && id !== orderedHead?.id) states.set(id, 'shelved');
  const stateOf = (module: LiveModule) => states.get(module.id) ?? 'active';

  const live = visible.filter((module) => stateOf(module) !== 'shelved');
  const headlineModule = pickHeadline(live, order);
  const rest = live.filter((module) => module !== headlineModule).sort(compare);
  // The Backend's rail rule: S and M modules take the rail in canvas order; past LIVE_RAIL_MAX
  // they join the focus, never the shelf directly, so only the focus cap below can shelve them.
  const railModules = rest.filter((module) => RAIL_SIZES.has(module.size)).slice(0, LIVE_RAIL_MAX);
  const railIds = new Set(railModules.map((module) => module.id));
  const focusCandidates = rest.filter((module) => !railIds.has(module.id));
  // A locked canvas is the board as agreed: nothing on it moves by recency; only the height fit
  // may shelve, so it still fits one screen.
  const capped = options.canvasLocked ? new Set<string>() : holdFocusCap(focusCandidates);
  const focusModules = focusCandidates.filter((module) => !capped.has(module.id));
  for (const id of capped) states.set(id, 'shelved');
  const shelved = visible.filter((module) => stateOf(module) === 'shelved').sort(compare);
  const held = (module: LiveModule) => isHeld(module) || undefined;

  const focusColumns = railModules.length > 0 ? LIVE_FOCUS_COLUMNS : LIVE_GRID_COLUMNS;
  const focus = pack(
    focusModules,
    focusColumns,
    'focus',
    (m) => focusSpan(stateOf(m) === 'aging' ? agingSize(m.size) : m.size, focusColumns),
    stateOf,
  );
  const focusPlacements = fillRowEnds(focus.placements, focusColumns).map((placement) => {
    const module = focusModules.find((m) => m.id === placement.id);
    return module && held(module) ? { ...placement, held: true } : placement;
  });
  const rail = railModules.map(
    (module, index): LivePlacement => ({
      id: module.id,
      zone: 'rail',
      state: stateOf(module),
      col: 1,
      colSpan: LIVE_RAIL_COLUMNS,
      row: index + 1,
      rowSpan: 1,
      ...(held(module) ? { held: true } : {}),
    }),
  );
  const shelf = pack(shelved, LIVE_GRID_COLUMNS, 'shelf', () => LIVE_SHELF_SPAN, stateOf);

  return {
    headline: headlineModule
      ? {
          id: headlineModule.id,
          zone: 'headline',
          state: stateOf(headlineModule),
          col: 1,
          colSpan: LIVE_GRID_COLUMNS,
          row: 1,
          rowSpan: 1,
        }
      : null,
    focus: focusPlacements,
    rail,
    shelf: shelf.placements,
    focusColumns,
    focusRows: focus.rows,
    shelfColumns: LIVE_GRID_COLUMNS,
  };
}

// ---------------------------------------------------------------------------------------------
// Fitting the layout to the stage (the demo's `solve(items, W, H)`): every piece gets a pixel
// rectangle, heights split by weight so the canvas never scrolls; a focus row that would fall under
// its minimum height shelves the last unheld focus module and the fit runs again.

/** Height of the shelf strip along the bottom of the stage. */
export const LIVE_SHELF_STRIP_PX = 46;
/** Below this stage width the canvas stacks and scrolls instead of fitting (phones). */
export const LIVE_FIT_MIN_WIDTH = 768;

const WEIGHT: Record<LiveSize, number> = { S: 1.4, M: 2.4, L: 3, XL: 4 };
const MIN_HEIGHT: Record<LiveSize, number> = { S: 120, M: 150, L: 180, XL: 220 };
/** An aging piece weighs less and may be shorter, as in the demo. */
const AGING_WEIGHT = 0.62;
const AGING_MIN = 130;

/**
 * Archetypes whose content is naturally short: a strip of figures, one big number, a dial, an
 * alert, a few slices. Their figures grow with the piece (container units), but past a point the
 * extra height is empty card, so they weigh less and the height goes to the pieces that fill it
 * (a list, a table, a chart). Everything not named here weighs its full size.
 */
const SHORT_CONTENT: Partial<Record<LiveArchetype, number>> = {
  kpi_strip: 0.6,
  alert: 0.7,
  metric_hero: 0.75,
  breakdown: 0.75,
  gauge: 0.8,
};
/** A module with nothing to draw yet (missing data, a source that is not answering): one line. */
const NOTHING_TO_DRAW = 0.55;

/** How much of its size's weight a module's content can use (1 = all of it). */
export function contentWeight(module: Pick<LiveModule, 'archetype' | 'envelope'>): number {
  const status = module.envelope.status;
  if (status === 'missing' || status === 'unavailable') return NOTHING_TO_DRAW;
  return SHORT_CONTENT[module.archetype] ?? 1;
}

export type LiveStageSize = { width: number; height: number };

export type LivePixelRect = {
  id: string;
  zone: Exclude<LiveLayoutZone, 'shelf'>;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type LiveFit = {
  layout: LiveLayout;
  rects: LivePixelRect[];
  /** Gutter around and between pieces, in px. */
  pad: number;
  gap: number;
  /** Height the pieces were fitted into (the stage minus the shelf strip). */
  height: number;
};

export function headlineHeight(innerHeight: number): number {
  return Math.round(Math.min(112, Math.max(64, innerHeight * 0.14)));
}

type FitRow = { ids: string[]; weight: number; min: number };

/** What the fit needs to know of a placed module: its size and how much of it its content fills. */
export type LiveFitPiece = { size: LiveSize; content: number };

function rowsOf(
  placements: readonly LivePlacement[],
  pieceOf: (id: string) => LiveFitPiece,
): FitRow[] {
  const byRow = new Map<number, LivePlacement[]>();
  for (const placement of placements) {
    byRow.set(placement.row, [...(byRow.get(placement.row) ?? []), placement]);
  }
  return [...byRow.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, cells]) => {
      const sorted = cells.sort((a, b) => a.col - b.col);
      const weights = sorted.map((p) => {
        const { size, content } = pieceOf(p.id);
        return WEIGHT[size] * content * (p.state === 'aging' ? AGING_WEIGHT : 1);
      });
      const mins = sorted.map((p) => {
        const { size } = pieceOf(p.id);
        return p.state === 'aging' ? Math.min(MIN_HEIGHT[size], AGING_MIN) : MIN_HEIGHT[size];
      });
      return { ids: sorted.map((p) => p.id), weight: Math.max(...weights), min: Math.max(...mins) };
    });
}

/** Splits `height` across rows by weight; `fits` is false when a row falls under its minimum. */
function splitHeights(
  rows: readonly FitRow[],
  height: number,
  gap: number,
): { heights: number[]; fits: boolean } {
  if (rows.length === 0) return { heights: [], fits: true };
  const avail = Math.max(0, height - gap * (rows.length - 1));
  const total = rows.reduce((sum, row) => sum + row.weight, 0);
  const heights = rows.map((row) => Math.floor((avail * row.weight) / total));
  return { heights, fits: heights.every((h, index) => h >= (rows[index]?.min ?? 0)) };
}

/** The last unheld placement in reading order: what the fit shelves when a column is too full. */
function victimOf(placements: readonly LivePlacement[]): string | null {
  const candidates = placements
    .filter((p) => !p.held)
    .sort((a, b) => a.row - b.row || a.col - b.col);
  return candidates.at(-1)?.id ?? null;
}

export function fitLiveLayout(
  layout: LiveLayout,
  pieceOf: (id: string) => LiveFitPiece,
  stage: LiveStageSize,
): { rects: LivePixelRect[]; victim: string | null; pad: number; gap: number } {
  const pad = 16;
  const gap = 12;
  const innerW = Math.max(0, stage.width - 2 * pad);
  const innerH = Math.max(0, stage.height - 2 * pad);
  const colW = (innerW - (LIVE_GRID_COLUMNS - 1) * gap) / LIVE_GRID_COLUMNS;
  const xOf = (col: number) => pad + (col - 1) * (colW + gap);
  const wOf = (span: number) => span * colW + (span - 1) * gap;
  const rects: LivePixelRect[] = [];

  let top = pad;
  let below = innerH;
  if (layout.headline) {
    const h = headlineHeight(innerH);
    rects.push({ id: layout.headline.id, zone: 'headline', x: pad, y: pad, w: innerW, h });
    top += h + gap;
    below -= h + gap;
  }

  const focusRows = rowsOf(layout.focus, pieceOf);
  const focusHeights = splitHeights(focusRows, below, gap);
  if (!focusHeights.fits && layout.focus.length > 1) {
    const victim = victimOf(layout.focus);
    if (victim) return { rects, victim, pad, gap };
  }
  const railRows = rowsOf(layout.rail, pieceOf);
  const railHeights = splitHeights(railRows, below, gap);
  if (!railHeights.fits && layout.rail.length > 1) {
    const victim = victimOf(layout.rail);
    if (victim) return { rects, victim, pad, gap };
  }

  const place = (
    placements: readonly LivePlacement[],
    rows: readonly FitRow[],
    heights: readonly number[],
    xFor: (p: LivePlacement) => number,
    zone: 'focus' | 'rail',
  ) => {
    // Rows that cannot all reach their minimum (a lone piece, or only held ones left) still share
    // the column by weight: the body scrolls inside its frame, the canvas never does.
    const fitted = heights;
    let y = top;
    rows.forEach((row, index) => {
      const h = fitted[index] ?? 0;
      for (const id of row.ids) {
        const p = placements.find((placement) => placement.id === id);
        if (p) rects.push({ id, zone, x: xFor(p), y, w: wOf(p.colSpan), h });
      }
      y += h + gap;
    });
  };
  place(layout.focus, focusRows, focusHeights.heights, (p) => xOf(p.col), 'focus');
  place(layout.rail, railRows, railHeights.heights, () => xOf(layout.focusColumns + 1), 'rail');
  return { rects, victim: null, pad, gap };
}

/** Solves the zones, then fits them to the stage, shelving until every row reaches its minimum. */
export function solveAndFit(
  modules: readonly LiveModule[],
  options: LiveLayoutOptions,
  stage: LiveStageSize,
): LiveFit {
  const pieces = new Map<string, LiveFitPiece>(
    modules.map((module) => [module.id, { size: module.size, content: contentWeight(module) }]),
  );
  const pieceOf = (id: string): LiveFitPiece => pieces.get(id) ?? { size: 'M', content: 1 };
  const shelveIds = new Set(options.shelveIds ?? []);
  for (;;) {
    const layout = solveLiveLayout(modules, { ...options, shelveIds });
    const height = stage.height - (layout.shelf.length > 0 ? LIVE_SHELF_STRIP_PX : 0);
    const fit = fitLiveLayout(layout, pieceOf, { width: stage.width, height });
    if (!fit.victim || shelveIds.has(fit.victim)) {
      return { layout, rects: fit.rects, pad: fit.pad, gap: fit.gap, height };
    }
    shelveIds.add(fit.victim);
  }
}

/** Pairs of pixel rectangles that overlap or leave the stage. Empty = sound. */
export function fitProblems(fit: LiveFit, stage: LiveStageSize): string[] {
  const problems: string[] = [];
  for (const r of fit.rects) {
    if (r.x < 0 || r.y < 0 || r.x + r.w > stage.width + 0.5 || r.y + r.h > fit.height + 0.5) {
      problems.push(`${r.id} leaves the stage`);
    }
  }
  for (let i = 0; i < fit.rects.length; i += 1) {
    for (let j = i + 1; j < fit.rects.length; j += 1) {
      const a = fit.rects[i];
      const b = fit.rects[j];
      if (!a || !b) continue;
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) {
        problems.push(`${a.id} overlaps ${b.id}`);
      }
    }
  }
  return problems;
}

export type LiveRect = {
  id: string;
  zone: LiveLayoutZone;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
};

/**
 * Every placement as a rectangle in ONE 12-column coordinate system (headline on top, focus and
 * rail side by side under it, shelf below both), so overlap can be checked across zones.
 */
export function layoutRects(layout: LiveLayout): LiveRect[] {
  const rects: LiveRect[] = [];
  const top = layout.headline ? 1 : 0;
  if (layout.headline) {
    rects.push({
      id: layout.headline.id,
      zone: 'headline',
      x0: 0,
      x1: LIVE_GRID_COLUMNS,
      y0: 0,
      y1: 1,
    });
  }
  for (const p of layout.focus) {
    rects.push({
      id: p.id,
      zone: 'focus',
      x0: p.col - 1,
      x1: p.col - 1 + p.colSpan,
      y0: top + p.row - 1,
      y1: top + p.row - 1 + p.rowSpan,
    });
  }
  for (const p of layout.rail) {
    const x0 = layout.focusColumns + p.col - 1;
    rects.push({
      id: p.id,
      zone: 'rail',
      x0,
      x1: x0 + p.colSpan,
      y0: top + p.row - 1,
      y1: top + p.row,
    });
  }
  const shelfTop = top + Math.max(layout.focusRows, layout.rail.length);
  for (const p of layout.shelf) {
    rects.push({
      id: p.id,
      zone: 'shelf',
      x0: p.col - 1,
      x1: p.col - 1 + p.colSpan,
      y0: shelfTop + p.row - 1,
      y1: shelfTop + p.row - 1 + p.rowSpan,
    });
  }
  return rects;
}

/** Pairs of placements that share a cell, plus any that fall outside the 12 columns. Empty = sound. */
export function layoutProblems(layout: LiveLayout): string[] {
  const rects = layoutRects(layout);
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const rect of rects) {
    if (seen.has(rect.id)) problems.push(`${rect.id} placed twice`);
    seen.add(rect.id);
    if (rect.x0 < 0 || rect.x1 > LIVE_GRID_COLUMNS || rect.x1 <= rect.x0 || rect.y1 <= rect.y0) {
      problems.push(`${rect.id} (${rect.zone}) out of bounds x${rect.x0}-${rect.x1}`);
    }
  }
  for (let i = 0; i < rects.length; i += 1) {
    for (let j = i + 1; j < rects.length; j += 1) {
      const a = rects[i];
      const b = rects[j];
      if (!a || !b) continue;
      if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) {
        problems.push(`${a.id} (${a.zone}) overlaps ${b.id} (${b.zone})`);
      }
    }
  }
  if (layout.rail.length > LIVE_RAIL_MAX) problems.push(`rail holds ${layout.rail.length}`);
  return problems;
}

/**
 * The focus cap (V3.1), as the Backend holds it: more than LIVE_FOCUS_MAX focus modules besides
 * the headline is a problem unless every one past the cap is pinned or locked.
 */
export function focusCapProblems(layout: LiveLayout): string[] {
  const unheld = layout.focus.filter((p) => !p.held).length;
  return layout.focus.length > LIVE_FOCUS_MAX && unheld > 0
    ? [`focus holds ${layout.focus.length} modules, ${unheld} unpinned`]
    : [];
}
