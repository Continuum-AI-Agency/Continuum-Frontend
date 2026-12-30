'use client';

// The seams a call's board draws through, kept tiny so the canvas and every module frame can read
// them at no cost when there is no call: the canvas view takes its lede (the call's header) and its
// `after` (the call's proposals) from CallCanvasSlots, and a module frame asks CallModuleMarks for
// its pill, the line under its title (the quote, who approved it) and its foot (what changed since
// the last call). Both answer null outside a call's board, and the canvas draws as it always did.
//
// A card the call proposed while talking about a module on the board is drawn right after that
// module, in its section (screen 12): the canvas lays it out as a stand-in cell the solver places
// beside the module (solveLiveStream `beside`), so the grid's own packing puts the card next to it,
// in the same section and reading order. A card whose module is not on the board stays in
// «Propuestas de la llamada».

import type { LiveModule } from '@continuum/contracts';
import { createContext, type ReactNode, useContext, useMemo } from 'react';

/** A card drawn beside the module the call was talking about. */
export type CallCanvasCell = { cardId: string; moduleId: string; node: ReactNode };

export type CallCanvasSlots = {
  /** Drawn where the canvas lede goes (the call's header). */
  lede: ReactNode;
  /** Drawn after the last band: the call's proposals, less the cards drawn beside a module. */
  after: (beside: ReadonlySet<string>) => ReactNode;
  /** Cards to draw right after the module they are about. */
  cells?: readonly CallCanvasCell[];
};

/** The grid id of a card's cell (never a module id: those are uuids). */
export const callCellId = (cardId: string) => `call-card:${cardId}`;

export type CallCellsLayout = {
  /** The stand-in modules the grid lays the cards out with. */
  extra: LiveModule[];
  /** For the solver: by cell id, the module it goes beside. */
  beside: ReadonlyMap<string, string>;
  /** By cell id: the card drawn there. */
  cells: ReadonlyMap<string, CallCanvasCell>;
  /** The cards drawn beside a module (the rest stay in the proposals). */
  placed: ReadonlySet<string>;
};

const NO_CELLS: CallCellsLayout = { extra: [], beside: new Map(), cells: new Map(), placed: new Set() };

/**
 * Each card as a stand-in cell beside the module it is about: one M cell, locked (its content does
 * not size it), drawn in flow (as tall as the card, up to its row), seeded (never one of the
 * latest turn's). Cards whose module is not drawn on this canvas are left out.
 */
export function callCellsInto(
  modules: readonly LiveModule[],
  cells: readonly CallCanvasCell[] | undefined,
): CallCellsLayout {
  const byId = new Map(
    modules.filter((module) => module.state !== 'removed').map((module) => [module.id, module]),
  );
  const here = (cells ?? []).filter((cell) => byId.has(cell.moduleId));
  if (here.length === 0) return NO_CELLS;
  const extra: LiveModule[] = [];
  const beside = new Map<string, string>();
  const byCell = new Map<string, CallCanvasCell>();
  for (const cell of here) {
    const near = byId.get(cell.moduleId) as LiveModule;
    const id = callCellId(cell.cardId);
    beside.set(id, near.id);
    byCell.set(id, cell);
    extra.push({
      ...near,
      id,
      type: 'call-card',
      archetype: 'alert',
      size: 'M',
      locked: true,
      pinned: false,
      origin: 'system',
      turn: 0,
      envelope: { status: 'ready', data: null, source: near.envelope.source },
    });
  }
  return { extra, beside, cells: byCell, placed: new Set(here.map((cell) => cell.cardId)) };
}

/** callCellsInto for a canvas layer, kept stable while its inputs are. */
export function useCallCells(
  modules: readonly LiveModule[],
  cells: readonly CallCanvasCell[] | undefined,
): CallCellsLayout {
  return useMemo(() => callCellsInto(modules, cells), [modules, cells]);
}

export type CallModuleMark = {
  pill?: ReactNode;
  under?: ReactNode;
  foot?: ReactNode;
  /** A dashed outline (a change proposed on it) or the violet frame of a card approved today. */
  outline?: 'dashed' | 'approved' | null;
  /** The read failed: the frame draws only the call's line (what happened, two buttons), not its
   *  own empty body or state badge, so nothing half-read or said twice shows. */
  failed?: boolean;
};

export type CallModuleMarks = (moduleId: string) => CallModuleMark | null;

const SlotsContext = createContext<CallCanvasSlots | null>(null);
const MarksContext = createContext<CallModuleMarks | null>(null);

export function CallCanvasProvider({
  slots,
  marks,
  children,
}: {
  slots: CallCanvasSlots | null;
  marks: CallModuleMarks | null;
  children: ReactNode;
}) {
  return (
    <SlotsContext.Provider value={slots}>
      <MarksContext.Provider value={marks}>{children}</MarksContext.Provider>
    </SlotsContext.Provider>
  );
}

/** The call's header and proposals for the canvas view; null on any other board. */
export function useCallCanvasSlots(): CallCanvasSlots | null {
  return useContext(SlotsContext);
}

function useMark(moduleId: string): CallModuleMark | null {
  const marks = useContext(MarksContext);
  return marks ? marks(moduleId) : null;
}

/** Whether the call drew this module's failed read itself (the frame then skips its body and badge). */
export function useCallModuleFailed(moduleId: string): boolean {
  return useMark(moduleId)?.failed === true;
}

/** Beside a module's title: «Agregado», «Leyendo…», «Cambio propuesto»… */
export function CallModulePill({ moduleId }: { moduleId: string }) {
  const pill = useMark(moduleId)?.pill;
  return pill ? <span className="ml-auto flex shrink-0 items-center">{pill}</span> : null;
}

/** Under a module's title: the quote it came from and who approved it; and its outline. */
export function CallModuleUnder({ moduleId }: { moduleId: string }) {
  const mark = useMark(moduleId);
  if (!mark) return null;
  return (
    <>
      {mark.outline ? (
        <span
          aria-hidden="true"
          className={
            mark.outline === 'dashed'
              ? 'pointer-events-none absolute inset-0 rounded-[var(--live-radius-lg)] border border-[var(--live-ink-faint)] border-dashed'
              : 'pointer-events-none absolute inset-0 rounded-[var(--live-radius-lg)] border border-[color-mix(in_oklab,var(--live-primary)_45%,transparent)]'
          }
          data-testid="call-module-outline"
          data-outline={mark.outline}
        />
      ) : null}
      {mark.under ? <div className="flex min-w-0 flex-col gap-1 px-3.5 pt-1">{mark.under}</div> : null}
    </>
  );
}

/** Under a module's body: what changed since the last call. */
export function CallModuleFoot({ moduleId }: { moduleId: string }) {
  const foot = useMark(moduleId)?.foot;
  return foot ? <div className="flex min-w-0 shrink-0 flex-col gap-0.5 px-3.5 pb-3">{foot}</div> : null;
}
