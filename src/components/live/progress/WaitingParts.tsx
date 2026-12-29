'use client';

// The parts of the answer still on their way, on the canvas (owner pick 5A). A part Jaina asked for
// that has no module on the canvas yet holds its place under its own name, with what it is doing
// and how long it should take; when its module lands, the module takes the place (its body fades
// in over 220 ms, ArchetypeBody) and the placeholder goes. The personal layer's label says how
// many parts are left while the answer is being written.

import type { JainaProgressItem, LiveModule } from '@continuum/contracts';
import { jainaProgressWaiting } from '@continuum/contracts';
import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { useArchetypeLocale } from '../archetypes/copy';
import { LIVE_TYPE } from '../layout/typeScale';
import { LiveShimmer } from '../states/LiveStates';
import { useActiveTurnProgress, useProgressClock } from './store';
import { partDoing, partWait, progressWords } from './words';

export type WaitingParts = {
  /** How many parts of the answer are still on their way. */
  left: number;
  /** The module parts with no module on the canvas yet: each holds its place. */
  stands: JainaProgressItem[];
};

/** What the answer being written still owes this canvas, or null when nothing is on its way. */
export function useWaitingParts(modules: readonly LiveModule[]): WaitingParts | null {
  const active = useActiveTurnProgress();
  return useMemo(() => {
    if (!active || active.progress.doneMs !== undefined) return null;
    const waiting = jainaProgressWaiting(active.progress);
    if (waiting.length === 0) return null;
    const onCanvas = new Set(
      modules.filter((module) => module.state !== 'removed').map((module) => module.type),
    );
    const stands = waiting.filter(
      (item) => item.kind === 'module' && item.type && !onCanvas.has(item.type),
    );
    return { left: waiting.length, stands };
  }, [active, modules]);
}

/** "Respuesta en curso · faltan 2 partes", beside the personal layer's label. */
const SPINNER =
  'inline-block size-3 shrink-0 rounded-full border-2 border-[var(--live-line)] border-t-[var(--live-primary)] motion-safe:animate-spin';

export function WaitingLabel({ left }: { left: number }) {
  const locale = useArchetypeLocale();
  return (
    <span
      className="ml-2 inline-flex items-center gap-1.5 text-[var(--live-primary)] normal-case"
      data-testid="live-now-in-progress"
    >
      <span aria-hidden="true" className={SPINNER} />
      {progressWords(locale).inProgress(left)}
    </span>
  );
}

export function WaitingPartFrames({ parts }: { parts: readonly JainaProgressItem[] }) {
  const locale = useArchetypeLocale();
  const active = useActiveTurnProgress();
  const nowMs = useProgressClock(active);
  if (parts.length === 0) return null;
  return (
    <ul className="grid min-w-0 grid-cols-1 gap-4 px-3.5 @3xl/live-canvas:grid-cols-2">
      {parts.map((part) => {
        const wait = nowMs !== null ? partWait(part, nowMs, locale) : null;
        return (
          <li
            aria-busy="true"
            className="flex min-h-40 min-w-0 flex-col gap-3 rounded-[var(--live-radius-lg)] border border-[var(--live-line)] border-dashed p-4"
            data-part={part.id}
            data-testid="live-waiting-part"
            key={part.id}
          >
            <p className={cn(LIVE_TYPE.module, 'truncate')}>{part.label}</p>
            <div className="flex min-w-0 items-center justify-between gap-3">
              <p className={cn(LIVE_TYPE.note, 'inline-flex min-w-0 items-center gap-1.5')}>
                <span aria-hidden="true" className={SPINNER} />
                <span className="truncate">{partDoing(part, locale)}</span>
              </p>
              {wait ? (
                <span className={cn(LIVE_TYPE.note, 'shrink-0 font-mono')}>{wait}</span>
              ) : null}
            </div>
            <div className="flex min-w-0 flex-1 flex-col justify-end gap-2">
              <LiveShimmer className="h-3 w-1/2" />
              <LiveShimmer className="h-16 w-full" />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
