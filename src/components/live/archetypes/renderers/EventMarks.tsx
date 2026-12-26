'use client';

// The event_marks overlay (V2, F12 / F19): dated events and threshold lines a timeseries or a
// comparison carries in `eventMarks`. A timeseries draws each event as a thin vertical mark on the
// instant it falls in and each threshold as a dashed horizontal line; both renderers list the
// marks under the body, with the date, what happened and who recorded it — the list is what a
// screen reader and a narrow module read. A mark never adds a figure the payload did not carry: a
// threshold is drawn with its own value, unit and label.

import type {
  LiveEventMark,
  LiveEventMarks,
  LiveEventType,
  LiveFigure,
  LiveModule,
  LiveSelectionElement,
  LiveThresholdMark,
  LiveUnit,
} from '@continuum/contracts';
import type { ReactNode } from 'react';
import {
  BadgeCheck,
  Bell,
  CalendarDays,
  Clapperboard,
  type IconComponent,
  MessageSquareText,
  Wallet,
} from '@/components/icons';
import { SelectableRow } from '@/components/live/ask/Selectable';
import { EventDetailPopover } from '@/components/live/events/EventDetailPopover';
import { cn } from '@/lib/utils';
import { useHasActionHandler } from '../actions';
import { useArchetypeCopy, useArchetypeLocale } from '../copy';
import { formatLiveDate } from '../format';
import { FigureValue, MoreLine, TONE_STROKE } from '../primitives';

export const EVENT_ICON: Record<LiveEventType, IconComponent> = {
  budget_change: Wallet,
  creative_launch: Clapperboard,
  alert_fired: Bell,
  external_date: CalendarDays,
  decision: MessageSquareText,
  receipt: BadgeCheck,
};

/** Alert marks read as a warning; everything else in the quiet foreground. */
export function eventStroke(type: LiveEventType): string {
  return type === 'alert_fired' ? TONE_STROKE.warning : 'var(--foreground)';
}

const DAY_MS = 86_400_000;
const PERIOD_MS: Record<string, number> = {
  hour: 3_600_000,
  day: DAY_MS,
  week: 7 * DAY_MS,
  month: 31 * DAY_MS,
};

function instant(value: string): number {
  return Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value);
}

/**
 * Which chart instant each event falls in: the last row at or before it, when the event is inside
 * the window (no later than one period after the last row). Events outside the window, or on a
 * chart whose instants are not dates (cycles), are listed but not drawn.
 */
export function snapEventsToInstants(
  events: readonly LiveEventMark[],
  instants: readonly string[],
  granularity: string,
): Map<string, LiveEventMark[]> {
  const placed = new Map<string, LiveEventMark[]>();
  if (granularity === 'cycle' || instants.length === 0) return placed;
  const times = instants.map(instant);
  if (times.some((time) => Number.isNaN(time))) return placed;
  const period = PERIOD_MS[granularity] ?? DAY_MS;
  const last = times[times.length - 1] as number;
  for (const event of events) {
    const at = instant(event.date);
    if (Number.isNaN(at) || at < (times[0] as number) || at >= last + period) continue;
    let index = 0;
    for (let i = 0; i < times.length; i += 1) if ((times[i] as number) <= at) index = i;
    const t = instants[index] as string;
    placed.set(t, [...(placed.get(t) ?? []), event]);
  }
  return placed;
}

/** Thresholds a chart in this unit can draw (a line in another unit would lie about its height). */
export function thresholdsInUnit(
  marks: LiveEventMarks | undefined,
  unit: LiveUnit,
  currency: string | undefined,
): LiveThresholdMark[] {
  return (marks?.thresholds ?? []).filter(
    (threshold) =>
      threshold.unit === unit &&
      (unit !== 'currency' || (threshold.currency ?? null) === (currency ?? null)),
  );
}

/** Whether a figure sits past a threshold that says which side is a breach. */
export function breaches(figure: LiveFigure, threshold: LiveThresholdMark): boolean {
  if (figure.value == null || !threshold.breachWhen) return false;
  return threshold.breachWhen === 'above'
    ? figure.value > threshold.value
    : figure.value < threshold.value;
}

export function thresholdFigure(threshold: LiveThresholdMark): LiveFigure {
  return {
    label: threshold.label,
    value: threshold.value,
    unit: threshold.unit,
    ...(threshold.currency ? { currency: threshold.currency } : {}),
  };
}

function eventElement(event: LiveEventMark): LiveSelectionElement {
  return { kind: 'point', label: event.label, key: event.ref ?? event.date, from: event.date };
}

/**
 * A mark you can touch (F12): inside the Live shell a row opens the mark's detail and source. A
 * read-only surface (a shared snapshot, the archetype gallery) has no action handler and no
 * session to read the detail with, so the row stays as it is.
 */
function MarkDetail({
  module,
  event,
  icon,
  children,
}: {
  module: LiveModule;
  event: LiveEventMark;
  icon: IconComponent;
  children: ReactNode;
}) {
  const interactive = useHasActionHandler();
  if (!interactive) return children;
  return (
    <EventDetailPopover
      brandId={module.brandId}
      className="flex min-w-0 items-baseline gap-2"
      icon={icon}
      mark={event}
    >
      {children}
    </EventDetailPopover>
  );
}

/** One line per event (date, what, who) and per threshold (label, value), newest event first. */
export function EventMarksList({
  module,
  marks,
  limit,
  className,
}: {
  module: LiveModule;
  marks: LiveEventMarks;
  limit: number;
  className?: string;
}) {
  const copy = useArchetypeCopy();
  const locale = useArchetypeLocale();
  const events = [...marks.events].sort((a, b) => instant(b.date) - instant(a.date));
  const shown = events.slice(0, limit);
  if (events.length === 0 && marks.thresholds.length === 0) return null;
  return (
    <section
      aria-label={copy.marks}
      className={cn('flex min-w-0 flex-col gap-1.5 border-t pt-2', className)}
      data-testid="live-event-marks"
    >
      <h4 className="text-muted-foreground text-xs">{copy.marks}</h4>
      {marks.thresholds.length > 0 ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {marks.thresholds.map((threshold) => (
            <li
              className="inline-flex items-center gap-1.5"
              data-threshold={threshold.ruleId ?? threshold.label}
              key={`${threshold.label}:${threshold.value}`}
            >
              <span
                aria-hidden="true"
                className="w-3 border-t border-dashed"
                style={{ borderColor: TONE_STROKE[threshold.tone ?? 'warning'] }}
              />
              <span className="text-muted-foreground">{threshold.label}</span>
              <FigureValue className="font-medium" compact figure={thresholdFigure(threshold)} />
            </li>
          ))}
        </ul>
      ) : null}
      {shown.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {shown.map((event, index) => {
            const Icon = EVENT_ICON[event.type];
            return (
              <SelectableRow
                className="flex min-w-0 items-baseline gap-2 text-xs"
                data-event-type={event.type}
                element={eventElement(event)}
                key={`${event.ref ?? event.date}:${index}`}
                module={module}
              >
                <MarkDetail event={event} icon={Icon} module={module}>
                  <Icon
                    aria-hidden="true"
                    className={cn(
                      'size-3 shrink-0 translate-y-0.5',
                      event.type === 'alert_fired'
                        ? 'text-[var(--live-warn-ink)]'
                        : 'text-muted-foreground',
                    )}
                  />
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {formatLiveDate(event.date, locale)}
                  </span>
                  <span className="min-w-0 flex-1 truncate" title={event.label}>
                    <span className="sr-only">{copy.eventTypes[event.type]}: </span>
                    {event.label}
                  </span>
                  <span className="shrink-0 text-muted-foreground">{event.source}</span>
                </MarkDetail>
              </SelectableRow>
            );
          })}
        </ul>
      ) : null}
      <MoreLine count={events.length - shown.length} />
    </section>
  );
}
