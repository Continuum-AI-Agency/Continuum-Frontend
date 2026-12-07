'use client';

// <SessionReplay brandId sessionId/> — a time bar that replays how a conversation built the
// Canvas (F13). The steps are the session's own traces in the order they happened: the modules it
// placed, updated and removed, the Recipe changes made on them, and the Actions it proposed and
// what was decided. Dragging the bar (or the arrow keys, or play) moves through them and the
// panel shows the Canvas as it stood right after the step. Nothing is replayed that was not
// recorded: a module transformed in place has one "updated" step at its last read, not the ones
// in between.

import { type LiveReplayStep, liveReplayCanvasAt } from '@continuum/contracts';
import {
  ArrowRightLeft,
  CirclePlus,
  CircleX,
  Gavel,
  type LucideIcon,
  Pause,
  Play,
  RefreshCw,
  SkipBack,
  SkipForward,
  Undo2,
  Wand2,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatLiveDate } from '@/components/live/archetypes/format';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/utils';
import { useSessionReplay } from './api';
import { useEventsCopy, useEventsLocale } from './copy';

const STEP_ICON: Record<LiveReplayStep['kind'], LucideIcon> = {
  module_placed: CirclePlus,
  module_updated: RefreshCw,
  module_removed: CircleX,
  recipe_changed: Wand2,
  recipe_undone: Undo2,
  action_proposed: ArrowRightLeft,
  action_decided: Gavel,
};

export const REPLAY_INTERVAL_MS = 900;

/** The step the scrubber is on, and playing through them one by one. */
export function useReplayPlayback(total: number, intervalMs: number) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const last = Math.max(0, total - 1);
  const at = Math.min(index, last);

  useEffect(() => {
    if (!playing) return;
    if (at >= last) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => setIndex(at + 1), intervalMs);
    return () => clearTimeout(timer);
  }, [playing, at, last, intervalMs]);

  const seek = useCallback(
    (to: number) => {
      setPlaying(false);
      setIndex(Math.max(0, Math.min(to, last)));
    },
    [last],
  );
  const toggle = useCallback(() => {
    // Play from the start when the bar is parked on the last step.
    if (!playing && at >= last) setIndex(0);
    setPlaying(!playing);
  }, [playing, at, last]);
  return { index: at, playing, seek, toggle };
}

export type SessionReplayProps = {
  brandId: string;
  sessionId: string;
  /** Opens a module the session placed (the shell scrolls the Canvas to it). */
  onOpenModule?: (moduleId: string) => void;
  /** How long play dwells on a step. */
  intervalMs?: number;
  className?: string;
};

export function SessionReplay({
  brandId,
  sessionId,
  onOpenModule,
  intervalMs = REPLAY_INTERVAL_MS,
  className,
}: SessionReplayProps) {
  const copy = useEventsCopy();
  const locale = useEventsLocale();
  const replay = useSessionReplay(brandId, sessionId, locale);
  const steps = replay.data?.replay.steps ?? [];
  const { index, playing, seek, toggle } = useReplayPlayback(steps.length, intervalMs);

  if (replay.isPending)
    return (
      <div
        className={cn('flex flex-col gap-2', className)}
        role="status"
        aria-label={copy.replayLoading}
      >
        <Skeleton className="h-6 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  if (replay.isError)
    return (
      <div className={cn('flex flex-col items-start gap-2', className)} role="alert">
        <p className="text-sm text-muted-foreground">{copy.replayFailed}</p>
        <Button size="sm" variant="outline" onClick={() => void replay.refetch()}>
          {copy.retry}
        </Button>
      </div>
    );
  if (steps.length === 0)
    return (
      <p className={cn('text-sm text-muted-foreground', className)} data-testid="replay-empty">
        {copy.replayEmpty}
      </p>
    );

  const current = steps[index] as LiveReplayStep;
  const canvas = liveReplayCanvasAt(steps, index);
  const Icon = STEP_ICON[current.kind];

  return (
    <section
      aria-label={copy.replayTitle}
      className={cn('flex min-w-0 flex-col gap-3', className)}
      data-testid="session-replay"
      data-index={index}
    >
      <div className="flex items-center gap-2">
        <Button
          size="icon-sm"
          variant="outline"
          aria-label={playing ? copy.replayPause : copy.replayPlay}
          onClick={toggle}
          data-testid="replay-play"
        >
          {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={copy.replayPrevious}
          disabled={index === 0}
          onClick={() => seek(index - 1)}
          data-testid="replay-previous"
        >
          <SkipBack aria-hidden="true" />
        </Button>
        <Slider
          aria-label={copy.replayScrubber}
          min={0}
          max={steps.length - 1}
          step={1}
          value={[index]}
          disabled={steps.length < 2}
          onValueChange={(value) => seek(value[0] ?? 0)}
          data-testid="replay-scrubber"
        />
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={copy.replayNext}
          disabled={index >= steps.length - 1}
          onClick={() => seek(index + 1)}
          data-testid="replay-next"
        >
          <SkipForward aria-hidden="true" />
        </Button>
      </div>

      <div
        className="flex min-w-0 flex-col gap-1 rounded-lg border p-3"
        aria-live="polite"
        data-testid="replay-current"
      >
        <p className="text-xs text-muted-foreground tabular-nums">
          {copy.replayStep(index + 1, steps.length)} ·{' '}
          {formatLiveDate(current.at, locale, { withTime: true })}
        </p>
        <p className="flex min-w-0 items-start gap-2 text-sm font-medium">
          <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0">
            <span className="sr-only">{copy.stepKind[current.kind]}: </span>
            {current.title}
          </span>
        </p>
        {current.detail ? <p className="text-xs text-muted-foreground">{current.detail}</p> : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <h4 className="text-xs text-muted-foreground">{copy.replayCanvas}</h4>
        {canvas.length === 0 ? (
          <p className="text-xs text-muted-foreground">{copy.replayCanvasEmpty}</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5" data-testid="replay-canvas">
            {canvas.map((module) => (
              <li key={module.moduleId}>
                {onOpenModule ? (
                  <Button
                    size="xs"
                    variant="outline"
                    aria-label={`${copy.replayOpen}: ${module.title}`}
                    onClick={() => onOpenModule(module.moduleId)}
                  >
                    {module.title}
                  </Button>
                ) : (
                  <span className="inline-flex h-6 items-center rounded-md border px-2 text-xs">
                    {module.title}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <h4 className="text-xs text-muted-foreground">{copy.replaySteps}</h4>
        <ol className="flex max-h-56 flex-col gap-0.5 overflow-y-auto" data-testid="replay-steps">
          {steps.map((step) => {
            const StepIcon = STEP_ICON[step.kind];
            return (
              <li key={step.index}>
                <button
                  type="button"
                  className={cn(
                    'flex w-full min-w-0 items-baseline gap-2 rounded-sm px-1.5 py-1 text-left text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
                    step.index === index && 'bg-muted font-medium',
                  )}
                  aria-current={step.index === index ? 'step' : undefined}
                  onClick={() => seek(step.index)}
                  data-step={step.index}
                >
                  <StepIcon
                    aria-hidden="true"
                    className="size-3 shrink-0 translate-y-0.5 text-muted-foreground"
                  />
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {formatLiveDate(step.at, locale, { withTime: true })}
                  </span>
                  <span className="min-w-0 flex-1 truncate" title={step.title}>
                    {step.title}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
