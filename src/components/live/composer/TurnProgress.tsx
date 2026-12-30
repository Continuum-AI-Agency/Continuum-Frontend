'use client';

// The two-beat answer, in the chat (owner pick 5A, 2026-12-28). Under the first conclusion, a
// block says what is still on its way: "Sigo con 2 partes · ~40 s", a bar, one row per part (what
// it is, what it is doing, how long it should take) and a note that the person can keep asking.
// As each part lands its row is checked and the bar advances (220 ms); when everything is in the
// block folds into one line, "Listo en 41 s", which opens the rows again.
//
// The facade writes the block's data (`data-jaina-progress`, contracts jaina-progress.ts); the
// times are ms from the turn's start, and run on here between snapshots.

import {
  JAINA_FIRST_BEAT_MS,
  type JainaProgressItem,
  type JainaProgressPart,
  jainaProgressLeftMs,
  jainaProgressRoundSeconds,
  jainaProgressShare,
  jainaProgressWaiting,
} from '@continuum/contracts';
import { useMemo, useState } from 'react';
import { Check, ChevronRight } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useProgressClock } from '../progress/store';
import { partDoing, partWait, progressWords } from '../progress/words';
import { useChatCopy, useChatLocale } from './copy';

const SPINNER =
  'size-3 shrink-0 rounded-full border-2 border-border border-t-primary motion-safe:animate-spin';
const FADE = 'transition-colors duration-[220ms] ease-out motion-reduce:transition-none';

/**
 * Whether the block has something to say yet: the first conclusion is out, a part already
 * landed, or the first beat's time has come. Before that the chat's usual steps line stands.
 */
export function progressShows(progress: JainaProgressPart, nowMs = progress.atMs): boolean {
  if (progress.items.length === 0) return false;
  if (progress.firstBeatMs !== undefined) return true;
  if (progress.items.some((item) => item.status === 'ready')) return true;
  return nowMs >= JAINA_FIRST_BEAT_MS;
}

/** The answer's text with the first conclusion replaced by the one rewritten from every part. */
export function withConclusion(text: string, progress: JainaProgressPart | null | undefined) {
  const conclusion = progress?.conclusion;
  if (!conclusion || !text.includes(conclusion.replaces)) return { text, updated: false };
  return { text: text.replace(conclusion.replaces, conclusion.text), updated: true };
}

/**
 * "Jaina armó 1 módulo y está armando 2 más": over the first conclusion while modules are still
 * on their way, once one has landed.
 */
export function ProgressBuilt({ progress }: { progress: JainaProgressPart }) {
  const copy = useChatCopy();
  const modules = progress.items.filter((item) => item.kind === 'module');
  const ready = modules.filter((item) => item.status === 'ready').length;
  const building = modules.filter((item) => item.status === 'working').length;
  if (ready === 0 || building === 0 || progress.doneMs !== undefined) return null;
  return (
    <p className="text-[12px] text-muted-foreground" data-testid="live-chat-progress-built">
      {copy.progressBuilt(ready, building)}
    </p>
  );
}

/** The mark under a conclusion Jaina rewrote once every part was in. */
export function ConclusionUpdated() {
  const copy = useChatCopy();
  return (
    <p
      className="inline-flex items-center gap-1.5 self-start text-[11.5px] text-muted-foreground"
      data-testid="live-chat-conclusion-updated"
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
      {copy.conclusionUpdated}
    </p>
  );
}

function Row({ item, nowMs }: { item: JainaProgressItem; nowMs: number }) {
  const copy = useChatCopy();
  const locale = useChatLocale();
  const working = item.status === 'working';
  const wait = working ? partWait(item, nowMs, locale) : null;
  const settledWord =
    item.status === 'ready'
      ? copy.progressReady
      : item.status === 'failed'
        ? copy.progressFailed
        : item.status === 'skipped'
          ? copy.progressSkipped
          : null;
  return (
    <li
      className="flex min-w-0 items-start gap-2"
      data-part={item.id}
      data-status={item.status}
      data-testid="live-chat-progress-row"
    >
      <span className="mt-0.5 flex size-3.5 shrink-0 items-center justify-center">
        {working ? (
          <span aria-hidden="true" className={SPINNER} />
        ) : item.status === 'ready' ? (
          <Check aria-hidden="true" className="size-3.5 text-success-ink" />
        ) : (
          <span aria-hidden="true" className="h-px w-2.5 bg-muted-foreground" />
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span
          className={cn(
            'truncate text-[12.5px]',
            FADE,
            working ? 'text-foreground' : 'text-muted-foreground',
          )}
        >
          {item.label}
        </span>
        {working ? (
          <span className="truncate text-[11.5px] text-muted-foreground">
            {partDoing(item, locale)}
          </span>
        ) : null}
      </span>
      <span className="shrink-0 text-[11.5px] text-muted-foreground tabular-nums">
        {wait ?? settledWord}
      </span>
    </li>
  );
}

export function TurnProgress({
  progress,
  working,
}: {
  progress: JainaProgressPart;
  /** The turn is still streaming. */
  working: boolean;
}) {
  const copy = useChatCopy();
  const locale = useChatLocale();
  const words = progressWords(locale);
  const [open, setOpen] = useState(false);
  // Each snapshot starts its own clock: its times run on from when it arrived. The chat parses
  // the parts again on every render, so a snapshot is known by what it says, not by identity.
  const stamp = JSON.stringify(progress);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the stamp is the snapshot's identity
  const active = useMemo(() => ({ progress, receivedAt: performance.now() }), [stamp]);
  const nowMs = useProgressClock(working ? active : null) ?? progress.atMs;
  const done = !working || progress.doneMs !== undefined;
  const rows = (
    <ul className="flex min-w-0 flex-col gap-1.5" data-testid="live-chat-progress-rows">
      {progress.items.map((item) => (
        <Row item={item} key={item.id} nowMs={nowMs} />
      ))}
    </ul>
  );

  if (done) {
    const seconds = Math.max(1, Math.round((progress.doneMs ?? progress.atMs) / 1000));
    return (
      <div className="flex flex-col gap-1.5" data-testid="live-chat-progress" data-state="done">
        <button
          aria-expanded={open}
          className="inline-flex items-center gap-1 self-start text-[12px] text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
          data-testid="live-chat-progress-done"
          onClick={() => setOpen((value) => !value)}
          type="button"
        >
          <ChevronRight
            aria-hidden="true"
            className={cn('size-3 transition-transform', open && 'rotate-90')}
          />
          <Check aria-hidden="true" className="size-3 text-success-ink" />
          {copy.progressDone(seconds)}
        </button>
        {open ? rows : null}
      </div>
    );
  }

  const waiting = jainaProgressWaiting(progress);
  const left = jainaProgressLeftMs(progress, nowMs);
  const share = jainaProgressShare(progress);
  return (
    <div className="flex flex-col gap-2" data-testid="live-chat-progress" data-state="working">
      <section
        aria-live="polite"
        className="flex min-w-0 flex-col gap-2.5 rounded-lg border border-border border-dashed p-3"
      >
        <div className="flex min-w-0 items-center justify-between gap-3">
          <p
            className="inline-flex items-center gap-1.5 font-medium text-[13px] text-primary"
            data-testid="live-chat-progress-left"
          >
            <span aria-hidden="true" className={SPINNER} />
            {copy.progressLeft(waiting.length)}
          </p>
          {left !== null ? (
            <span className="shrink-0 text-[12px] text-muted-foreground tabular-nums">
              {left > 0 ? words.about(jainaProgressRoundSeconds(left)) : words.moment}
            </span>
          ) : null}
        </div>
        <div
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={Math.round(share * 100)}
          className="h-1 w-full overflow-hidden rounded-full bg-muted"
          role="progressbar"
        >
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-[220ms] ease-out motion-reduce:transition-none"
            data-testid="live-chat-progress-bar"
            style={{ width: `${Math.round(share * 100)}%` }}
          />
        </div>
        {rows}
        <p className="text-[11.5px] text-muted-foreground">{copy.progressNote}</p>
      </section>
    </div>
  );
}
