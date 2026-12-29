// Live — the canvas stream. Pure: modules in, non-overlapping placements out.
//
// The canvas is an editorial page (owner decision, stage 4 "open canvas"), read top to bottom:
//   headline     — one full-width module that does not move as others arrive: the first module in
//                  the canvas order (the Backend keeps Jaina's brief first). With no order to go by,
//                  the oldest XL module, else the oldest narrative.
//   kpis         — the key-figure band: every figure module (a KPI strip, a hero number, a gauge).
//   lead         — two or three protagonists: what the latest agent turn placed or changed first
//                  (the latest answer is what the page opens on), then pinned and large (L/XL)
//                  modules in canvas order, up to two.
//   family       — the rest, in named sections by what they are about (families.ts: performance,
//                  content, competition, operations, other), each in canvas order.
// Each section is a grid packed first-fit into explicit cells (S = 3 columns, M = 4, L = 8, XL = 12;
// two L modules that have no small module to sit beside share a row at 6 each), and the last
// module of a row takes the columns left empty after it, so no row ends in a hole. Sections sit in
// bands (rows of the canvas): a family section that fills only part of one row shares its band
// with the next one that fits beside it, so no section leaves a module alone in an empty row.
//
// Content sizing: a module whose size nobody chose (it is the size its catalog entry gives it) is
// drawn at the size its content needs (forms/size.ts: shape → form → `prefers`), never wider than
// the size it asked for: an L whose bars read in four columns takes four. The columns a row leaves
// go to a module in it whose drawing grows across (a line, a strip of columns), not to a donut;
// with none, they are shared out. A row is tall only when something in it needs the height. A
// module that was resized (a size other than its catalog's), locked, or whose content is not known
// yet keeps the size it asked for and the old rules.
// Nothing ages off the canvas: every module that is not `removed` is drawn, whatever state the
// Backend gave it; only "Empezar de cero" or a person's own remove takes a module out.

import { LIVE_GRID_COLUMNS, type LiveModule, type LiveSize } from '@continuum/contracts';
import { liveCatalogSize } from '@/lib/live/catalogIndex';
import type { FormPrefers } from '../forms/prefers';
import { contentSizeOf } from '../forms/size';
import { LIVE_FAMILIES, type LiveFamily, liveFamilyOf } from './families';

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
  /** The module itself needs a tall cell (what a stacked, narrow canvas draws it at). */
  tall?: boolean;
  /** What the module draws has a height of its own (figures, a list, a week): its cell is as
   *  tall as that, up to its row's height, instead of a fixed height a chart would fill. */
  flow?: boolean;
};

/** What a module's content needs from the grid; null when not known (forms/size.ts). */
export type LiveContentOf = (module: LiveModule) => FormPrefers | null;

/** A row's height class: `fit` when every module in it draws in flow (its row is as tall as its
 *  tallest content, never past a short row), `tall` when a module in it needs the height (its
 *  content, or for a module sized by hand or not read yet, an L or XL drawing), `short` the rest. */
export type LiveRowHeight = 'fit' | 'short' | 'tall';

/**
 * Archetypes whose drawing has a height of its own — figures in a row, a list of events, an alert,
 * a week — rather than a chart that grows into the height it is given. Sized by a fixed row they
 * leave the bottom of their cell empty; in a row of their own they are as tall as they are.
 */
const FLOW_ARCHETYPES: ReadonlySet<string> = new Set(['kpi_strip', 'alert', 'feed', 'calendar']);

/** A media grid split into groups (scale / pause, one per angle): sections stacked, each as tall
 *  as its tiles, so a fixed row would cut the last ones off. */
function isGroupedGrid(module: Pick<LiveModule, 'archetype' | 'envelope'>): boolean {
  if (module.archetype !== 'media_grid' || module.envelope.status !== 'ready') return false;
  const groups = (module.envelope.data as { groups?: unknown } | null | undefined)?.groups;
  return Array.isArray(groups) && groups.length > 0;
}

/** The module draws in flow (FLOW_ARCHETYPES, a grouped grid) and has its answer: a pending read
 *  draws a placeholder the size of a cell. */
export function drawsInFlow(module: Pick<LiveModule, 'archetype' | 'envelope'>): boolean {
  if (module.envelope.status !== 'ready') return false;
  return FLOW_ARCHETYPES.has(module.archetype) || isGroupedGrid(module);
}

/** Figures in a row (a KPI strip, one hero number) read in a short row even when wide. */
const COMPACT_ARCHETYPES = new Set(['kpi_strip', 'metric_hero']);

function labelNeedsTall(module: LiveModule): boolean {
  if (module.size !== 'L' && module.size !== 'XL') return false;
  return !COMPACT_ARCHETYPES.has(module.archetype);
}

/** A module needs a tall cell: what its content needs, or by its size when that is not known. */
export function moduleNeedsTall(module: LiveModule, contentOf: LiveContentOf): boolean {
  const need = sizedByContent(module) ? contentOf(module) : null;
  return need ? need.tall : labelNeedsTall(module);
}

/**
 * Nobody chose this module's size: it is the size its catalog entry places it at (with no entry,
 * an agent or the system placed it). A locked module, or one resized away from its catalog size,
 * keeps the size it has.
 */
export function sizedByContent(module: Pick<LiveModule, 'type' | 'size' | 'origin' | 'locked'>) {
  if (module.locked) return false;
  const size = liveCatalogSize(module.type);
  return size ? module.size === size : module.origin !== 'user';
}

/** The columns a module asks for, shrunk to what its content needs when nobody sized it. */
export function contentSpan(requested: number, content: FormPrefers | null): number {
  return content ? Math.min(requested, content.idealCols) : requested;
}

/** `ahora`: one of Ahora's modules (owner pick B), laid out in the order Ahora's plan gives
 *  (../ahora/layout.ts), not by the solver. */
export type LiveSectionKind = 'kpis' | 'lead' | 'family' | 'ahora';

export type LiveStreamSection = {
  /** `kpis`, `lead`, or `family:<family>`. */
  key: string;
  kind: LiveSectionKind;
  /** The family a `family` section names; null for the key figures and the protagonists. */
  family: LiveFamily | null;
  /** The title an `ahora` section draws (its slot's), in the canvas's language. */
  title?: string;
  /** The Ahora slot an `ahora` section draws; absent for a module Ahora has no slot for. */
  slot?: string;
  placements: LivePlacement[];
  /** One entry per grid row, top to bottom. */
  rows: LiveRowHeight[];
  /** The columns of the section's own grid: the canvas columns it spans (12 unless it shares). */
  columns: number;
  /** The canvas band (row of sections) it sits in, top to bottom, from 0. */
  band: number;
  /** 1-based canvas column the section starts at inside its band. */
  col: number;
  /** The section's most recently updated module. */
  leadId: string;
  /** ISO time of the most recent update in the section. */
  updatedAt: string;
};

export type LiveStream = {
  headline: string | null;
  /** The latest turn an agent or person placed something on; null when nothing was. */
  latestTurn: number | null;
  sections: LiveStreamSection[];
};

/** Figure modules: they read in the key-figure band, never as protagonists. */
export const LIVE_KPI_ARCHETYPES: ReadonlySet<string> = new Set([
  'kpi_strip',
  'metric_hero',
  'gauge',
]);

/** How many protagonists the page leads with, at most; and how many it fills up to. */
export const LIVE_LEAD_MAX = 3;
export const LIVE_LEAD_FILL = 2;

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
  columns: number = LIVE_GRID_COLUMNS,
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
  stretches?: (id: string) => boolean,
): LivePlacement[] {
  const rows = new Map<number, LivePlacement[]>();
  for (const placement of placements) {
    rows.set(placement.row, [...(rows.get(placement.row) ?? []), placement]);
  }
  const grown = new Map<LivePlacement, LivePlacement>();
  for (const cells of rows.values()) {
    const inRow = [...cells].sort((a, b) => a.col - b.col);
    const last = inRow[inRow.length - 1];
    if (!last) continue;
    const leftover = columns - (last.col - 1 + last.colSpan);
    if (leftover <= 0) continue;
    const extra = shareOut(inRow, leftover, stretches);
    let shift = 0;
    inRow.forEach((placement, index) => {
      const add = extra[index] ?? 0;
      if (add > 0 || shift > 0) {
        grown.set(placement, {
          ...placement,
          col: placement.col + shift,
          colSpan: placement.colSpan + add,
        });
      }
      shift += add;
    });
  }
  return placements.map((placement) => grown.get(placement) ?? placement);
}

/**
 * Who takes a row's leftover columns, as extra columns per cell (left to right). With no
 * `stretches` rule, the last cell, as before. Otherwise the rightmost cell that stretches takes
 * them all; when none does, every cell takes an even share and the rightmost ones the remainder.
 */
function shareOut(
  inRow: readonly LivePlacement[],
  leftover: number,
  stretches?: (id: string) => boolean,
): number[] {
  const extra = inRow.map(() => 0);
  const lastIndex = inRow.length - 1;
  if (!stretches) {
    extra[lastIndex] = leftover;
    return extra;
  }
  for (let index = lastIndex; index >= 0; index -= 1) {
    const cell = inRow[index];
    if (cell && stretches(cell.id)) {
      extra[index] = leftover;
      return extra;
    }
  }
  const each = Math.floor(leftover / inRow.length);
  const remainder = leftover - each * inRow.length;
  return extra.map((_, index) => each + (index > lastIndex - remainder ? 1 : 0));
}

type SectionDraft = Pick<LiveStreamSection, 'key' | 'kind' | 'family'> & {
  modules: readonly LiveModule[];
};

/** The columns each module takes in a section, by its size and (unsized) its content. */
function spansOf(modules: readonly LiveModule[], contentOf: LiveContentOf) {
  const content = new Map(
    modules.map((module) => [module.id, sizedByContent(module) ? contentOf(module) : null]),
  );
  const contentOfId = (id: string) => content.get(id) ?? null;
  const span = new Map(
    modules.map((module) => [
      module.id,
      contentSpan(sectionSpan(module.size), contentOfId(module.id)),
    ]),
  );
  const spanOf = (module: LiveModule) => span.get(module.id) ?? sectionSpan(module.size);
  const fullL = (module: LiveModule) => module.size === 'L' && spanOf(module) === 8;
  const large = modules.filter(fullL).length;
  const small = modules.filter((module) => spanOf(module) <= 4).length;
  const sharedL = large >= 2 && small < large;
  const packedSpan = (module: LiveModule) =>
    fullL(module) && sharedL ? sectionSpan('L', true) : spanOf(module);
  return { contentOfId, packedSpan };
}

/** The columns a section's modules take when it is alone in one row; null when it needs more. */
function naturalWidth(draft: SectionDraft, contentOf: LiveContentOf): number | null {
  const { packedSpan } = spansOf(draft.modules, contentOf);
  const packed = pack(draft.modules, packedSpan);
  if (packed.rows !== 1) return null;
  return packed.placements.reduce((sum, placement) => sum + placement.colSpan, 0);
}

function sectionOf(
  draft: SectionDraft,
  contentOf: LiveContentOf,
  frame: { columns: number; band: number; col: number },
): LiveStreamSection {
  const { modules } = draft;
  const { contentOfId, packedSpan } = spansOf(modules, contentOf);
  const columns = frame.columns;
  const packed = pack(modules, (module) => Math.min(columns, packedSpan(module)), columns);
  const stretches = (id: string) => {
    const need = contentOfId(id);
    return !need || need.grows === 'x' || need.grows === 'both';
  };
  const byId = new Map(modules.map((module) => [module.id, module]));
  const needsTall = (id: string) => {
    const module = byId.get(id);
    if (!module) return false;
    const need = contentOfId(id);
    return need ? need.tall : labelNeedsTall(module);
  };
  const flows = (id: string) => {
    const module = byId.get(id);
    return module ? drawsInFlow(module) : false;
  };
  const placements = fillRowEnds(packed.placements, columns, stretches).map((placement) => ({
    ...placement,
    tall: needsTall(placement.id),
    ...(flows(placement.id) ? { flow: true } : {}),
  }));
  const rows: LiveRowHeight[] = Array.from({ length: packed.rows }, (_, index) => {
    const inRow = placements.filter((p) => p.row === index + 1);
    if (inRow.length > 0 && inRow.every((p) => p.flow)) return 'fit';
    return inRow.some((p) => p.tall) ? 'tall' : 'short';
  });
  const lead = modules
    .slice()
    .sort((a, b) => (a.updatedAt !== b.updatedAt ? (a.updatedAt < b.updatedAt ? 1 : -1) : 0))[0];
  return {
    key: draft.key,
    kind: draft.kind,
    family: draft.family,
    placements,
    rows,
    columns,
    band: frame.band,
    col: frame.col,
    leadId: lead?.id ?? '',
    updatedAt: lead?.updatedAt ?? '',
  };
}

/** One section's grid for these modules, in this order: what each section of the stream packs. */
export function packSection(
  modules: readonly LiveModule[],
  contentOf: LiveContentOf = contentSizeOf,
  columns: number = LIVE_GRID_COLUMNS,
): Pick<LiveStreamSection, 'placements' | 'rows'> {
  const { placements, rows } = sectionOf(
    { key: 'section', kind: 'family', family: null, modules },
    contentOf,
    { columns, band: 0, col: 1 },
  );
  return { placements, rows };
}

/** The latest turn something was placed on by a turn (not the canvas's seed). */
export function latestTurnOf(modules: readonly LiveModule[]): number | null {
  let latest: number | null = null;
  for (const module of modules) {
    if (isSeeded(module)) continue;
    if (latest === null || module.turn > latest) latest = module.turn;
  }
  return latest;
}

/** The protagonists: the latest turn's modules, then pinned and large ones, in canvas order. */
function pickLead(candidates: readonly LiveModule[], latestTurn: number | null): LiveModule[] {
  const latest = candidates
    .filter((module) => latestTurn !== null && !isSeeded(module) && module.turn === latestTurn)
    .slice(0, LIVE_LEAD_MAX);
  const lead = [...latest];
  const large = (module: LiveModule) => module.size === 'L' || module.size === 'XL';
  const rest = candidates.filter((module) => !lead.includes(module) && large(module));
  const ranked = [...rest.filter((m) => m.pinned), ...rest.filter((m) => !m.pinned)];
  for (const module of ranked) {
    if (lead.length >= Math.max(LIVE_LEAD_FILL, latest.length)) break;
    lead.push(module);
  }
  // Canvas order among them, so the page reads as the canvas was built.
  return candidates.filter((module) => lead.includes(module));
}

export function solveLiveStream(
  modules: readonly LiveModule[],
  order: readonly string[] = [],
  contentOf: LiveContentOf = contentSizeOf,
  /** `headline: false`: the page opens with something else (a base tab's conclusion, 4B), so no
   *  module is lifted out of its section to head it. `beside`: cells drawn right after another
   *  module, in that module's section (a call's card beside the module it is about), by cell id. */
  options: { headline?: boolean; beside?: ReadonlyMap<string, string> } = {},
): LiveStream {
  const beside = options.beside;
  const drawn = modules.filter((module) => module.state !== 'removed');
  const visible = beside?.size ? drawn.filter((module) => !beside.has(module.id)) : drawn;
  const headline = options.headline === false ? null : pickHeadline(visible, order);
  const rest = visible.filter((module) => module !== headline).sort(moduleComparator(order));
  const latestTurn = latestTurnOf(rest);
  const kpis = rest.filter((module) => LIVE_KPI_ARCHETYPES.has(module.archetype));
  const lead = pickLead(
    rest.filter((module) => !LIVE_KPI_ARCHETYPES.has(module.archetype)),
    latestTurn,
  );
  const placed = new Set([...kpis, ...lead]);
  const byFamily = new Map<LiveFamily, LiveModule[]>();
  for (const module of rest) {
    if (placed.has(module)) continue;
    const family = liveFamilyOf(module.type);
    byFamily.set(family, [...(byFamily.get(family) ?? []), module]);
  }

  const drafts: SectionDraft[] = [];
  if (kpis.length > 0) drafts.push({ key: 'kpis', kind: 'kpis', family: null, modules: kpis });
  if (lead.length > 0) drafts.push({ key: 'lead', kind: 'lead', family: null, modules: lead });
  for (const family of LIVE_FAMILIES) {
    const list = byFamily.get(family);
    if (list?.length)
      drafts.push({ key: `family:${family}`, kind: 'family', family, modules: list });
  }
  if (beside?.size) placeBeside(drafts, drawn, beside, headline);

  const sections: LiveStreamSection[] = [];
  let band = 0;
  for (let index = 0; index < drafts.length; index += 1) {
    const draft = drafts[index] as SectionDraft;
    const next = drafts[index + 1];
    const width = draft.kind === 'family' ? naturalWidth(draft, contentOf) : null;
    const nextWidth = next?.kind === 'family' ? naturalWidth(next, contentOf) : null;
    if (next && width !== null && nextWidth !== null && width + nextWidth <= LIVE_GRID_COLUMNS) {
      // Two short sections share one band: the columns left over are split between them.
      const left = LIVE_GRID_COLUMNS - width - nextWidth;
      const first = width + Math.floor(left / 2);
      sections.push(sectionOf(draft, contentOf, { columns: first, band, col: 1 }));
      sections.push(
        sectionOf(next, contentOf, {
          columns: LIVE_GRID_COLUMNS - first,
          band,
          col: first + 1,
        }),
      );
      index += 1;
    } else {
      sections.push(sectionOf(draft, contentOf, { columns: LIVE_GRID_COLUMNS, band, col: 1 }));
    }
    band += 1;
  }
  return { headline: headline?.id ?? null, latestTurn, sections };
}

/** Each cell right after the module it goes beside, in that module's section (the headline's go
 *  first in the first section); a cell whose module is not drawn is left out. */
function placeBeside(
  drafts: SectionDraft[],
  drawn: readonly LiveModule[],
  beside: ReadonlyMap<string, string>,
  headline: LiveModule | null,
) {
  const after = new Map<string, LiveModule[]>();
  for (const module of drawn) {
    const target = beside.get(module.id);
    if (target) after.set(target, [...(after.get(target) ?? []), module]);
  }
  for (const draft of drafts) {
    draft.modules = draft.modules.flatMap((module) => [module, ...(after.get(module.id) ?? [])]);
  }
  const first = drafts[0];
  const lead = headline ? after.get(headline.id) : undefined;
  if (first && lead) first.modules = [...lead, ...first.modules];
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

const KIND_RANK: Record<LiveSectionKind, number> = { kpis: 0, lead: 1, family: 2, ahora: 3 };

/**
 * What is wrong with a stream, empty when sound: a module placed twice, a cell outside its
 * section's columns, two cells of one section on the same grid cell, sections out of order (key
 * figures, protagonists, then the families in LIVE_FAMILIES order), or two sections of one band
 * that overlap or overflow the canvas.
 */
export function streamProblems(stream: LiveStream): string[] {
  const problems: string[] = [];
  const seen = new Set<string>(stream.headline ? [stream.headline] : []);
  let previous = -1;
  let previousBand = -1;
  const bandEnd = new Map<number, number>();
  for (const section of stream.sections) {
    // Ahora's sections read in its plan's order, not by kind and family.
    if (section.kind !== 'ahora') {
      const rank =
        KIND_RANK[section.kind] * 100 +
        (section.family ? LIVE_FAMILIES.indexOf(section.family) : 0);
      if (rank <= previous) problems.push(`section ${section.key} is out of order`);
      previous = rank;
    }
    if (section.band < previousBand) problems.push(`section ${section.key} goes back a band`);
    previousBand = section.band;
    const start = bandEnd.get(section.band) ?? 0;
    if (section.col <= start) problems.push(`section ${section.key} overlaps its band`);
    const end = section.col - 1 + section.columns;
    if (end > LIVE_GRID_COLUMNS) problems.push(`section ${section.key} overflows the canvas`);
    bandEnd.set(section.band, end);
    const taken = new Set<string>();
    for (const p of section.placements) {
      if (seen.has(p.id)) problems.push(`${p.id} placed twice`);
      seen.add(p.id);
      if (p.col < 1 || p.col - 1 + p.colSpan > section.columns || p.colSpan < 1) {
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
  }
  return problems;
}

/** How many modules a stream draws. */
export function streamCount(stream: LiveStream): number {
  return (
    (stream.headline ? 1 : 0) +
    stream.sections.reduce((sum, section) => sum + section.placements.length, 0)
  );
}
