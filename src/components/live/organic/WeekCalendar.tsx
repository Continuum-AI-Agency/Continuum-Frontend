'use client';

// The organic week, drawn from the `organic-week-board` module: a column per day, a card per piece
// with its thumbnail, caption excerpt and whether it can publish, an idea on the empty days that
// are still ahead, and a button that plans the whole week.
//
// Nothing here writes to a calendar. Dragging a card onto another day (or choosing the day from its
// menu) proposes the move: it lands in the inbox as an Action, the card shows on its new day marked
// "Proposed", and the move happens when someone approves it there. "Plan the week" asks the Organic
// agent for a week and files every piece as ONE Action; the proposed pieces show as ghosts on their
// days until it is approved in the inbox. A module that is not ready (missing, unavailable) is drawn
// by the generic archetype body.

import { boardDataSchema, type LiveModule } from '@continuum/contracts';
import {
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { CalendarCheck, Inbox, Sparkles, Spinner, X } from '@/components/icons';
import { ArchetypeBody } from '@/components/live/archetypes/ArchetypeBody';
import { Button } from '@/components/ui/button';
import { useToastContext } from '@/components/ui/ToastProvider';
import { cn } from '@/lib/utils';
import { useReaderToday } from '../readerClock';
import { LiveEmpty } from '../states/LiveStates';
import { openInbox, refusalCodeOf, usePlanWeek, useProposeMove } from './api';
import { useOrganicCopy } from './copy';
import { type DisplayDay, layoutWeek, type PendingMoves, refusalOfDrop } from './model';
import { PieceCard } from './PieceCard';

type DayColumnProps = {
  module: LiveModule;
  day: DisplayDay;
  allDays: DisplayDay[];
  onMove: (draftId: string, dayKey: string) => void;
  busy: boolean;
};

function DayColumn({ module, day, allDays, onMove, busy }: DayColumnProps) {
  const copy = useOrganicCopy();
  const { setNodeRef, isOver } = useDroppable({ id: day.key, disabled: !day.accepts });
  const destinations = allDays.filter((other) => other.accepts && other.key !== day.key);
  const empty = day.pieces.length === 0 && day.proposals.length === 0;
  return (
    <section
      aria-label={day.label}
      className={cn(
        'flex min-w-0 flex-col gap-2 rounded-lg bg-muted/40 p-2 transition-colors',
        day.isToday && 'ring-1 ring-primary/40',
        day.isPast && 'opacity-70',
        isOver && day.accepts && 'bg-primary/10 ring-2 ring-primary/50',
      )}
      data-day={day.key}
      data-drop={day.accepts ? 'accepts' : 'refuses'}
      data-today={day.isToday ? 'true' : undefined}
      ref={setNodeRef}
    >
      <header className="flex min-w-0 items-center gap-2 px-0.5">
        <h3 className="min-w-0 flex-1 truncate font-medium text-xs">{day.label}</h3>
        {day.isPast ? (
          <span className="text-[11px] text-muted-foreground">{copy.dayPast}</span>
        ) : null}
        <span className="text-muted-foreground text-xs tabular-nums">
          {day.pieces.length + day.proposals.length}
        </span>
      </header>
      {empty ? <LiveEmpty className="px-0.5" inline message={copy.dayEmpty} /> : null}
      {day.pieces.map((piece) => (
        <PieceCard
          dayLabel={day.label}
          destinations={destinations}
          disabled={busy}
          key={piece.card.id}
          module={module}
          onMove={onMove}
          piece={piece}
        />
      ))}
      {day.proposals.map((placement, index) => (
        <article
          className="flex min-w-0 flex-col gap-1 rounded-lg border border-primary/50 border-dashed bg-primary/5 p-2"
          data-proposal={day.key}
          // biome-ignore lint/suspicious/noArrayIndexKey: placements are positional and have no id
          key={`${placement.summary}:${index}`}
        >
          <span className="font-medium text-primary text-[11px] uppercase tracking-wide">
            {copy.proposedPiece}
          </span>
          <p className="line-clamp-3 text-xs leading-snug">{placement.summary}</p>
        </article>
      ))}
    </section>
  );
}

export type WeekCalendarProps = {
  module: LiveModule;
};

export function WeekCalendar({ module }: WeekCalendarProps) {
  const parsed = useMemo(
    () =>
      module.envelope.status === 'ready' ? boardDataSchema.safeParse(module.envelope.data) : null,
    [module.envelope],
  );
  if (!parsed?.success) return <ArchetypeBody module={module} />;
  return <WeekCalendarBody data={parsed.data} module={module} />;
}

function WeekCalendarBody({
  module,
  data,
}: {
  module: LiveModule;
  data: ReturnType<typeof boardDataSchema.parse>;
}) {
  const copy = useOrganicCopy();
  const toast = useToastContext();
  const brandId = module.brandId;
  const [pending, setPending] = useState<PendingMoves>(new Map());
  const propose = useProposeMove(brandId);
  const plan = usePlanWeek(brandId);
  const [planDismissed, setPlanDismissed] = useState(false);
  // The reader's day, once hydrated; the server draws the UTC day (readerClock.ts).
  const today = useReaderToday();
  // dnd-kit numbers its ids from a module counter, which the server and the browser count apart;
  // React's id is the same on both, so the cards' aria-describedby hydrates as the server drew it.
  const dndId = useId();

  const proposals = plan.state.status === 'proposed' && !planDismissed ? plan.state.placements : [];
  const layout = useMemo(
    () => layoutWeek(data, today, pending, proposals),
    [data, today, pending, proposals],
  );

  // A move the Backend's own week now shows (it was approved and the module refreshed) is no longer pending.
  useEffect(() => {
    setPending((current) => {
      let changed = false;
      const next = new Map(current);
      for (const [draftId, move] of current) {
        const column = data.columns.find((c) => c.cards.some((card) => card.id === draftId));
        if (column?.key === move.day) {
          next.delete(draftId);
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [data]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const requestMove = useCallback(
    (draftId: string, dayKey: string) => {
      if (refusalOfDrop(layout, draftId, dayKey) !== null) return;
      propose.mutate([{ draftId, day: dayKey }], {
        onSuccess: () => {
          setPending((current) => new Map(current).set(draftId, { day: dayKey }));
          toast?.show({
            title: copy.moveFiled,
            description: copy.moveFiledBody(1),
            variant: 'success',
            action: { label: copy.openInbox, onClick: openInbox },
          });
        },
        onError: (error) => {
          const code = refusalCodeOf(error);
          toast?.show({
            title: copy.moveFailed,
            description: (code && copy.errors[code]) || copy.fallbackError,
            variant: 'error',
          });
        },
      });
    },
    [copy, layout, propose, toast],
  );

  const onDragEnd = useCallback(
    ({ active, over }: DragEndEvent) => {
      if (!over) return;
      requestMove(String(active.id), String(over.id));
    },
    [requestMove],
  );

  const everyDay = layout.tray ? [...layout.days, layout.tray] : layout.days;
  const planning = plan.state.status === 'planning';
  const failedCode = plan.state.status === 'failed' ? refusalCodeOf(plan.state.error) : null;

  return (
    <div
      className="flex min-w-0 flex-col gap-3"
      data-testid="organic-week"
      data-week={layout.weekStart}
    >
      <div className="flex flex-wrap items-center gap-2">
        <p
          className="flex items-center gap-2 text-muted-foreground text-xs"
          data-testid="week-counts"
        >
          <CalendarCheck aria-hidden="true" className="size-3.5" />
          <span data-count="ready">{copy.readyCount(layout.counts.ready)}</span>
          <span aria-hidden="true">·</span>
          <span data-count="blocked">{copy.blockedCount(layout.counts.blocked)}</span>
        </p>
        <Button
          aria-label={copy.planWeekAria}
          className="ml-auto"
          data-testid="plan-week"
          disabled={planning || !layout.weekStart}
          onClick={() => {
            setPlanDismissed(false);
            void plan.start(layout.weekStart);
          }}
          size="sm"
          type="button"
          variant="outline"
        >
          {planning ? (
            <Spinner aria-hidden="true" className="animate-spin" />
          ) : (
            <Sparkles aria-hidden="true" />
          )}
          {planning ? copy.planning : copy.planWeek}
        </Button>
      </div>

      {planning ? (
        <p className="text-muted-foreground text-xs" data-testid="plan-progress" role="status">
          {copy.planningBody}
        </p>
      ) : null}
      {plan.state.status === 'failed' ? (
        <div
          className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 px-3 py-2 text-xs"
          data-testid="plan-failed"
          role="alert"
        >
          <span className="min-w-0 flex-1">
            <strong className="font-medium">{copy.planFailed}.</strong>{' '}
            {(failedCode && copy.errors[failedCode]) || copy.fallbackError}
          </span>
          <Button onClick={plan.reset} size="xs" type="button" variant="ghost">
            {copy.dismiss}
          </Button>
        </div>
      ) : null}
      {proposals.length > 0 ? (
        <div
          className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-xs"
          data-testid="plan-proposed"
          role="status"
        >
          <span className="min-w-0 flex-1">
            <strong className="font-medium">{copy.proposedTitle(proposals.length)}.</strong>{' '}
            {copy.proposedBody}
          </span>
          <Button onClick={openInbox} size="xs" type="button" variant="default">
            <Inbox aria-hidden="true" />
            {copy.openInbox}
          </Button>
          <Button
            aria-label={copy.dismiss}
            onClick={() => setPlanDismissed(true)}
            size="icon-xs"
            type="button"
            variant="ghost"
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      ) : null}

      <DndContext id={dndId} onDragEnd={onDragEnd} sensors={sensors}>
        <section
          aria-label={copy.weekAria}
          className="relative grid auto-cols-[minmax(11rem,1fr)] grid-flow-col gap-2 overflow-x-auto pb-1"
          data-testid="week-grid"
        >
          {layout.days.map((day) => (
            <DayColumn
              allDays={layout.days}
              busy={propose.isPending}
              day={day}
              key={day.key}
              module={module}
              onMove={requestMove}
            />
          ))}
          {layout.tray ? (
            <DayColumn
              allDays={layout.days}
              busy={propose.isPending}
              day={layout.tray}
              key={layout.tray.key}
              module={module}
              onMove={requestMove}
            />
          ) : null}
        </section>
      </DndContext>
      {layout.tray ? <p className="text-muted-foreground text-xs">{copy.trayHint}</p> : null}
      <span className="sr-only" data-days={everyDay.length} />
    </div>
  );
}
