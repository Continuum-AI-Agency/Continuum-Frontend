// Live — the canvas stream. Pure: modules in, non-overlapping placements out.
//
// The canvas is a page that scrolls down and grows as answers arrive:
//   headline — one full-width module at the top that does not move as others arrive: the first
//              module in the canvas order (the Backend keeps it first). With no order to go by,
//              the oldest XL module, else the oldest narrative (the brief).
//   sections — every other module, grouped by the turn it was last touched (`module.turn`),
//              newest turn first, so the latest answer is what the page opens on. The modules the
//              canvas was seeded with (origin system, or turn 0) form one "on open" section at the
//              bottom. Inside a section the order is the canvas order (`canvas.moduleIds`), unknown
//              ids last and newest first.
// Each section is a 12-column grid packed first-fit into explicit cells (S = 3 columns, M = 4,
// L = 8, XL = 12; two L modules that have no small module to sit beside share a row at 6 each),
// and the last module of a row takes the columns left empty after it, so no row ends in a hole.
// Nothing ages off the canvas: every module that is not `removed` is drawn, whatever state the
// Backend gave it; only "Empezar de cero" or a person's own remove takes a module out.

import { LIVE_GRID_COLUMNS, type LiveModule, type LiveSize } from '@continuum/contracts';

/** The state a frame draws with. On the stream every drawn module is active. */
export type LiveEffectiveState = 'active' | 'aging' | 'shelved';

export type LivePlacement = {
  id: string;
  /** 1-based column inside the section's 12-column grid. */
  col: number;
  colSpan: number;
  /** 1-based row inside the section's grid. */
  row: number;
  rowSpan: number;
};

/** A row's height class: `tall` holds an L or XL drawing, `short` everything else. */
export type LiveRowHeight = 'short' | 'tall';

/** Figures in a row (a KPI strip, one hero number) read in a short row even when wide. */
const COMPACT_ARCHETYPES = new Set(['kpi_strip', 'metric_hero']);

function needsTallRow(module: LiveModule | undefined): boolean {
  if (!module || (module.size !== 'L' && module.size !== 'XL')) return false;
  return !COMPACT_ARCHETYPES.has(module.archetype);
}

export type LiveStreamSection = {
  /** `turn:<n>`, or `open` for the modules the canvas was seeded with. */
  key: string;
  /** The turn the section's modules were touched on; null for the "on open" section. */
  turn: number | null;
  placements: LivePlacement[];
  /** One entry per grid row, top to bottom. */
  rows: LiveRowHeight[];
  /** The section's most recently updated module: it names where the section came from. */
  leadId: string;
  /** ISO time of the most recent update in the section. */
  updatedAt: string;
};

export type LiveStream = {
  headline: string | null;
  sections: LiveStreamSection[];
};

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

/** A module the canvas was seeded with (the Home it opened on), not one a turn placed. */
export const isSeeded = (module: Pick<LiveModule, 'origin' | 'turn'>) =>
  module.origin === 'system' || module.turn === 0;

/** Columns a module takes in a section; `sharedL` packs two L modules side by side. */
export function sectionSpan(size: LiveSize, sharedL = false): number {
  if (size === 'S') return 3;
  if (size === 'M') return 4;
  if (size === 'L') return sharedL ? 6 : 8;
  return LIVE_GRID_COLUMNS;
}

/** First-fit packing into a 12-wide grid of single-row cells. Never overlaps. */
function pack(
  modules: readonly LiveModule[],
  spanOf: (module: LiveModule) => number,
): { placements: LivePlacement[]; rows: number } {
  const columns = LIVE_GRID_COLUMNS;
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
        placements.push({ id: module.id, col: col + 1, colSpan: span, row: row + 1, rowSpan: 1 });
        placed = true;
        break;
      }
    }
  }
  return { placements, rows: occupied.length };
}

/**
 * The last module of a row takes the columns left empty after it, so a row never ends in a hole
 * (a lone M metric beside an 8-wide row above it). Placements only grow to the right into free
 * cells, so packing order and the no-overlap guarantee hold.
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

function sectionOf(
  key: string,
  turn: number | null,
  modules: readonly LiveModule[],
): LiveStreamSection {
  const large = modules.filter((module) => module.size === 'L').length;
  const small = modules.filter((module) => module.size === 'S' || module.size === 'M').length;
  const sharedL = large >= 2 && small < large;
  const packed = pack(modules, (module) => sectionSpan(module.size, sharedL));
  const placements = fillRowEnds(packed.placements, LIVE_GRID_COLUMNS);
  const byId = new Map(modules.map((module) => [module.id, module]));
  const rows: LiveRowHeight[] = Array.from({ length: packed.rows }, (_, index) =>
    placements.some((p) => p.row === index + 1 && needsTallRow(byId.get(p.id))) ? 'tall' : 'short',
  );
  const lead = modules
    .slice()
    .sort((a, b) => (a.updatedAt !== b.updatedAt ? (a.updatedAt < b.updatedAt ? 1 : -1) : 0))[0];
  return {
    key,
    turn,
    placements,
    rows,
    leadId: lead?.id ?? '',
    updatedAt: lead?.updatedAt ?? '',
  };
}

export function solveLiveStream(
  modules: readonly LiveModule[],
  order: readonly string[] = [],
): LiveStream {
  const visible = modules.filter((module) => module.state !== 'removed');
  const headline = pickHeadline(visible, order);
  const rest = visible.filter((module) => module !== headline).sort(moduleComparator(order));
  const byTurn = new Map<number, LiveModule[]>();
  const seeded: LiveModule[] = [];
  for (const module of rest) {
    if (isSeeded(module)) {
      seeded.push(module);
      continue;
    }
    byTurn.set(module.turn, [...(byTurn.get(module.turn) ?? []), module]);
  }
  const sections = [...byTurn.entries()]
    .sort(([a], [b]) => b - a)
    .map(([turn, list]) => sectionOf(`turn:${turn}`, turn, list));
  if (seeded.length > 0) sections.push(sectionOf('open', null, seeded));
  return { headline: headline?.id ?? null, sections };
}

/** Every drawn module id, in reading order: the headline, then each section top to bottom. */
export function streamOrder(stream: LiveStream): string[] {
  const out: string[] = stream.headline ? [stream.headline] : [];
  for (const section of stream.sections) {
    const cells = [...section.placements].sort((a, b) => a.row - b.row || a.col - b.col);
    out.push(...cells.map((placement) => placement.id));
  }
  return out;
}

/**
 * What is wrong with a stream, empty when sound: a module placed twice, a cell outside the 12
 * columns, two cells of one section on the same grid cell, sections out of newest-first order or
 * the "on open" section anywhere but last.
 */
export function streamProblems(stream: LiveStream): string[] {
  const problems: string[] = [];
  const seen = new Set<string>(stream.headline ? [stream.headline] : []);
  let previous = Number.POSITIVE_INFINITY;
  stream.sections.forEach((section, index) => {
    if (section.turn === null) {
      if (index !== stream.sections.length - 1) problems.push('the "on open" section is not last');
    } else {
      if (section.turn >= previous) problems.push(`section ${section.key} is out of order`);
      previous = section.turn;
    }
    const taken = new Set<string>();
    for (const p of section.placements) {
      if (seen.has(p.id)) problems.push(`${p.id} placed twice`);
      seen.add(p.id);
      if (p.col < 1 || p.col - 1 + p.colSpan > LIVE_GRID_COLUMNS || p.colSpan < 1) {
        problems.push(`${p.id} out of bounds (${section.key})`);
      }
      for (let c = p.col; c < p.col + p.colSpan; c += 1) {
        const cell = `${p.row}:${c}`;
        if (taken.has(cell)) problems.push(`${p.id} overlaps in ${section.key} at ${cell}`);
        taken.add(cell);
      }
    }
    if (section.rows.length !== Math.max(0, ...section.placements.map((p) => p.row))) {
      problems.push(`${section.key} row heights do not match its rows`);
    }
  });
  return problems;
}

/** How many modules a stream draws. */
export function streamCount(stream: LiveStream): number {
  return (
    (stream.headline ? 1 : 0) +
    stream.sections.reduce((sum, section) => sum + section.placements.length, 0)
  );
}
