// The brand's starter boards (the Backend's LIVE_STARTER_CANVASES: Canales pagos, Orgánico,
// Creativos — locked and maker-less) told apart from the boards people made. Navigation v2 (owner,
// 2027-01-01 night): a left-menu section's «Live» row opens its starter board, and Live's top bar
// lists only Ahora and the boards people made.

import { type LiveCanvas, liveCanvasIsArchived } from '@continuum/contracts';

export type StarterKind = 'paid' | 'organic' | 'creative';

// The Backend's names today (App/live/starters.ts: «Creativos» / "Creatives") and the older ones.
const STARTER_NAMES: Record<StarterKind, readonly string[]> = {
  paid: ['canales pagos', 'paid channels', 'pagos', 'paid'],
  organic: ['organico', 'organic'],
  creative: ['creativos', 'creatives', 'creative'],
};
export const STARTER_ORDER: readonly StarterKind[] = ['paid', 'organic', 'creative'];

const fold = (name: string) => name.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/**
 * Which starter panel a canvas is: one the Backend made (no maker) under a starter's name, in
 * either language. A board a person named "Pagos" is theirs, not a starter.
 */
export function starterKindOf(canvas: Pick<LiveCanvas, 'name' | 'createdBy'>): StarterKind | null {
  if (canvas.createdBy !== null) return null;
  const name = fold(canvas.name);
  for (const kind of STARTER_ORDER) if (STARTER_NAMES[kind].includes(name)) return kind;
  return null;
}

/** The saved panels the tabs list, starters first in their own order: archived ones wait in the Archivo. */
export function tabCanvases(canvases: readonly LiveCanvas[] | undefined): LiveCanvas[] {
  const saved = (canvases ?? []).filter(
    (canvas) => canvas.kind === 'saved' && !liveCanvasIsArchived(canvas),
  );
  const rank = (canvas: LiveCanvas) => {
    const kind = starterKindOf(canvas);
    return kind ? STARTER_ORDER.indexOf(kind) : STARTER_ORDER.length;
  };
  return saved
    .map((canvas, index) => ({ canvas, index }))
    .sort((a, b) => rank(a.canvas) - rank(b.canvas) || a.index - b.index)
    .map(({ canvas }) => canvas);
}

/** Each starter board's id, by kind: the first one the list holds. A brand may lack any of them. */
export function starterBoardsOf(
  canvases: readonly LiveCanvas[] | undefined,
): Partial<Record<StarterKind, string>> {
  const boards: Partial<Record<StarterKind, string>> = {};
  for (const canvas of tabCanvases(canvases)) {
    const kind = starterKindOf(canvas);
    if (kind && !boards[kind]) boards[kind] = canvas.id;
  }
  return boards;
}

/**
 * The tabs of Live's top bar after Ahora (navigation v2): the boards people made, by hand, from a
 * Claude chat or from the MCP, in the list's order. The starters live in the left menu.
 */
export function customTabCanvases(canvases: readonly LiveCanvas[] | undefined): LiveCanvas[] {
  return tabCanvases(canvases).filter((canvas) => starterKindOf(canvas) === null);
}
