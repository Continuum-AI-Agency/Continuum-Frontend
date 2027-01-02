'use client';

// The parts a section's «Live» row folds out (navigation v2, owner 2027-01-01 night): the board's
// own index — the opening, its modules by section, Ejecutar's sections with their counts — as the
// board's tab index lists them. Read from what the board published while it is on screen (no
// request); a board drawn earlier in this visit lists what it had then; a board not drawn yet is
// read once, when its row is unfolded (the same read a tab's hover already warms), and Ejecutar
// lists its sections without counts until it draws.

import type { LiveNowResponse } from '@continuum/contracts';
import { useLocale } from 'next-intl';
import { useMemo } from 'react';
import { executeCopyFor, executeLocaleOf } from '@/components/live/execute/copy';
import {
  type IndexCopy,
  indexCopyFor,
  indexLocaleOf,
  openingLabel,
} from '@/components/live/index/copy';
import { allRows, type TabIndexModel, type TabIndexTarget } from '@/components/live/index/model';
import { useTabIndexModel } from '@/components/live/index/TabIndexParts';
import type { LiveBoard } from '@/components/live/shell/boardEvents';
import { useLiveCanvas } from '@/lib/live/api';

export type BoardPart = {
  key: string;
  title: string;
  target: TabIndexTarget;
  /** What the part says on its right: a count, «leyendo», «faltan datos»; null for nothing. */
  trail: string | null;
  tone: 'hot' | 'accent' | null;
  /** Nothing to show there (empty, not read): drawn grey. */
  quiet: boolean;
};

export type BoardParts = { state: 'ready' | 'loading'; parts: BoardPart[] };

/** A board's index as the rows the menu draws, in page order. */
export function partsFromModel(model: TabIndexModel, copy: IndexCopy): BoardPart[] {
  return allRows(model).map((row) => {
    const quiet = row.state === 'empty' || row.state === 'failed';
    let trail: string | null = null;
    if (row.state === 'loading') trail = copy.loading;
    else if (row.state === 'failed') trail = copy.failed;
    else if (row.state === 'empty') trail = row.emptyNote ?? copy.empty;
    else if (row.trail?.kind === 'count')
      trail = row.trail.unit === 'decide' ? copy.decide(row.trail.value) : String(row.trail.value);
    const tone =
      row.state === 'ready' && row.trail?.kind === 'count' ? (row.trail.tone ?? null) : null;
    return { key: row.key, title: row.title, target: row.target, trail, tone, quiet };
  });
}

/** A board read but not drawn: its opening, then its shared modules in the board's order. */
export function partsFromCanvas(response: LiveNowResponse): BoardPart[] {
  const parts: BoardPart[] = [];
  const { headline } = response;
  if (headline) {
    parts.push({
      key: 'opening',
      title: openingLabel(
        indexLocaleOf(headline.locale),
        headline.status === 'answer' && Boolean(headline.decision),
      ),
      target: { kind: 'opening' },
      trail: null,
      tone: null,
      quiet: false,
    });
  }
  const byId = new Map(response.modules.map((module) => [module.id, module]));
  const order = response.canvas.moduleIds.length
    ? response.canvas.moduleIds
    : response.modules.map((module) => module.id);
  for (const id of order) {
    const module = byId.get(id);
    if (!module || module.layer === 'personal') continue;
    parts.push({
      key: `module:${module.id}`,
      title: module.title,
      target: { kind: 'module', id: module.id },
      trail: null,
      tone: null,
      quiet: false,
    });
  }
  return parts;
}

/** Ejecutar before it draws: its sentence and sections, named as its page names them. */
export function executeParts(locale: string): BoardPart[] {
  const copy = executeCopyFor(executeLocaleOf(locale));
  const index = indexCopyFor(indexLocaleOf(locale));
  const part = (id: string, title: string): BoardPart => ({
    key: id,
    title,
    target: { kind: 'element', id },
    trail: null,
    tone: null,
    quiet: false,
  });
  return [
    part('execute-hero', index.executeHero),
    part('execute-acciones', copy.actions),
    part('execute-plan', copy.plan),
    part('execute-falta', copy.blockers),
    part('execute-lanzamientos', copy.launches),
    part('execute-funciono', copy.worked),
  ];
}

// What each board listed the last time it was on screen in this visit, by brand and board.
const remembered = new Map<string, BoardPart[]>();

export const boardKeyOf = (board: LiveBoard): string =>
  board.kind === 'execute' ? 'execute' : board.canvasId;

/** The parts of a section's board, while its row is unfolded. */
export function useBoardParts(brandId: string, board: LiveBoard): BoardParts {
  const locale = useLocale();
  const key = boardKeyOf(board);
  const model = useTabIndexModel(brandId, key);
  const memo = `${brandId}|${key}`;
  const fromModel = useMemo(
    () => (model ? partsFromModel(model, indexCopyFor(indexLocaleOf(locale))) : null),
    [model, locale],
  );
  if (fromModel && fromModel.length > 0) remembered.set(memo, fromModel);
  const kept = fromModel && fromModel.length > 0 ? fromModel : (remembered.get(memo) ?? null);
  const canvasId = board.kind === 'canvas' ? board.canvasId : null;
  const read = useLiveCanvas(brandId, canvasId, null, canvasId !== null && kept === null);
  const fromRead = useMemo(() => (read.data ? partsFromCanvas(read.data) : null), [read.data]);
  if (kept) return { state: 'ready', parts: kept };
  if (board.kind === 'execute') return { state: 'ready', parts: executeParts(locale) };
  if (fromRead) return { state: 'ready', parts: fromRead };
  return { state: read.isError ? 'ready' : 'loading', parts: [] };
}

/** Forgets what the boards listed (tests). */
export function resetRememberedParts(): void {
  remembered.clear();
}
