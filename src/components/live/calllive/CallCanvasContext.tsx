'use client';

// The seams a call's board draws through, kept tiny so the canvas and every module frame can read
// them at no cost when there is no call: the canvas view takes its lede (the call's header) and its
// `after` (the call's proposals) from CallCanvasSlots, and a module frame asks CallModuleMarks for
// its pill, the line under its title (the quote, who approved it) and its foot (what changed since
// the last call). Both answer null outside a call's board, and the canvas draws as it always did.

import { createContext, type ReactNode, useContext } from 'react';

export type CallCanvasSlots = {
  /** Drawn where the canvas lede goes (the call's header). */
  lede: ReactNode;
  /** Drawn after the last band (the call's proposals). */
  after: ReactNode;
};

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
