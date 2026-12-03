// Live — the zone layout solver. Pure: modules in, non-overlapping grid placements out.
//
// The canvas is a 12-column grid with four zones:
//   headline — one full-width module at the top that does not move as others arrive: the first
//              module in the canvas order (the Backend keeps it first and never ages it). With no
//              order to go by, the oldest XL module, else the oldest narrative (the brief).
//   focus    — 8 columns when the rail holds anything, 12 otherwise. Modules are packed first-fit
//              into explicit cells, so two modules can never claim the same cell.
//   rail     — 4 columns on the right, the modules the Backend zoned `rail`, at most
//              LIVE_RAIL_MAX; any beyond that join the focus.
//   shelf    — a compact row for aged modules, full width, 3 columns each.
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
  LIVE_GRID_COLUMNS,
  LIVE_RAIL_COLUMNS,
  LIVE_RAIL_MAX,
  LIVE_SHELF_TURNS,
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
  const visible = modules.filter((module) => module.state !== 'removed');
  const states = new Map(visible.map((module) => [module.id, effectiveState(module, options)]));
  // The headline never ages, as on the Backend; with a canvas order it is chosen before ageing.
  const ordered = visible.slice().sort(compare);
  const orderedHead =
    order.length > 0 ? ordered.find((module) => order.includes(module.id)) : undefined;
  if (orderedHead) states.set(orderedHead.id, 'active');
  const stateOf = (module: LiveModule) => states.get(module.id) ?? 'active';

  const shelved = visible.filter((module) => stateOf(module) === 'shelved').sort(compare);
  const live = visible.filter((module) => stateOf(module) !== 'shelved');

  const headlineModule = pickHeadline(live, order);
  const rest = live.filter((module) => module !== headlineModule).sort(compare);
  const railModules = rest.filter((module) => module.zone === 'rail').slice(0, LIVE_RAIL_MAX);
  const railIds = new Set(railModules.map((module) => module.id));
  const focusModules = rest.filter((module) => !railIds.has(module.id));

  const focusColumns = railModules.length > 0 ? LIVE_FOCUS_COLUMNS : LIVE_GRID_COLUMNS;
  const focus = pack(
    focusModules,
    focusColumns,
    'focus',
    (m) => focusSpan(m.size, focusColumns),
    stateOf,
  );
  const focusPlacements = fillRowEnds(focus.placements, focusColumns);
  const rail = railModules.map(
    (module, index): LivePlacement => ({
      id: module.id,
      zone: 'rail',
      state: stateOf(module),
      col: 1,
      colSpan: LIVE_RAIL_COLUMNS,
      row: index + 1,
      rowSpan: 1,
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
