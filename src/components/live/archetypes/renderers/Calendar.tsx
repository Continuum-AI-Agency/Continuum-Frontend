'use client';

// calendar — posts and events across a week or a month. A window of up to seven days draws as a
// week (one column per day); a longer one as a month grid. A narrow container, and a small module,
// read it as an agenda grouped by day instead, so nothing is squeezed into unreadable cells.

import type { CalendarData, LiveCalendarEvent } from '@continuum/contracts';
import { cn } from '@/lib/utils';
import { LiveEmpty } from '../../states/LiveStates';
import { type ArchetypeLocale, useArchetypeCopy, useArchetypeLocale } from '../copy';
import { dayToDate, formatLiveDate } from '../format';
import { ActionButton, ArchetypeRoot, MoreLine, platformLabel, TONE_FILL } from '../primitives';
import type { ArchetypeSize, ArchetypeViewProps } from '../types';

const MAX_DAYS = 62;
const DAY_MS = 86_400_000;

/** Every day from `from` to `to`, inclusive, as YYYY-MM-DD (capped at about two months). */
export function calendarDays(from: string, to: string): string[] {
  const start = dayToDate(from).getTime();
  const end = dayToDate(to).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return [];
  const days: string[] = [];
  for (let time = start; time <= end && days.length < MAX_DAYS; time += DAY_MS) {
    days.push(new Date(time).toISOString().slice(0, 10));
  }
  return days;
}

export function calendarForm(data: CalendarData): 'week' | 'month' {
  return calendarDays(data.from, data.to).length <= 7 ? 'week' : 'month';
}

function eventsByDay(events: readonly LiveCalendarEvent[]): Map<string, LiveCalendarEvent[]> {
  const byDay = new Map<string, LiveCalendarEvent[]>();
  for (const event of [...events].sort((a, b) =>
    `${a.date}${a.time ?? ''}`.localeCompare(`${b.date}${b.time ?? ''}`),
  )) {
    const day = event.date.slice(0, 10);
    byDay.set(day, [...(byDay.get(day) ?? []), event]);
  }
  return byDay;
}

const firstWeekday = (locale: ArchetypeLocale) => (locale === 'es' ? 1 : 0);

function weekdayName(day: string, locale: ArchetypeLocale): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
    dayToDate(day),
  );
}

function EventChip({ event, compact }: { event: LiveCalendarEvent; compact: boolean }) {
  return (
    <span
      className="flex min-w-0 items-center gap-1 rounded-md border bg-background px-1.5 py-0.5 text-xs"
      data-event-id={event.id}
      title={[
        event.time,
        event.title,
        event.channel ? platformLabel(event.channel) : null,
        event.status,
      ]
        .filter(Boolean)
        .join(' · ')}
    >
      <span
        aria-hidden="true"
        className={cn('size-1.5 shrink-0 rounded-full', TONE_FILL[event.tone ?? 'neutral'])}
      />
      {event.time && !compact ? (
        <span className="shrink-0 text-muted-foreground tabular-nums">{event.time}</span>
      ) : null}
      <span className="truncate">{event.title}</span>
    </span>
  );
}

function Agenda({
  days,
  byDay,
  size,
  module,
}: {
  days: string[];
  byDay: Map<string, LiveCalendarEvent[]>;
  size: ArchetypeSize;
  module: ArchetypeViewProps<'calendar'>['module'];
}) {
  const copy = useArchetypeCopy();
  const locale = useArchetypeLocale();
  const withEvents = days.filter((day) => (byDay.get(day)?.length ?? 0) > 0);
  const limit = size === 'S' ? 3 : 6;
  const shownDays = withEvents.slice(0, limit);
  const hiddenEvents = withEvents
    .slice(limit)
    .reduce((sum, day) => sum + (byDay.get(day)?.length ?? 0), 0);
  if (withEvents.length === 0) return <LiveEmpty inline message={copy.noEvents} />;
  return (
    <div className="flex flex-col gap-2.5">
      <ol className="flex flex-col gap-2.5">
        {shownDays.map((day) => (
          // A narrow card puts the day over its events, and keeps each event to its time and
          // title: the channel, status and action come back when there is room for them.
          <li
            className="flex min-w-0 flex-col gap-1 @xs/archetype:flex-row @xs/archetype:gap-3"
            key={day}
          >
            <time
              className="shrink-0 text-muted-foreground text-xs @xs/archetype:w-20"
              dateTime={day}
            >
              {formatLiveDate(day, locale, { weekday: true })}
            </time>
            <ul className="flex min-w-0 flex-1 flex-col gap-1">
              {(byDay.get(day) ?? []).map((event) => (
                <li className="flex min-w-0 items-center gap-2" key={event.id}>
                  {size !== 'S' && event.thumbnailUrl ? (
                    // biome-ignore lint/performance/noImgElement: platform thumbnails are signed, unoptimisable URLs
                    <img
                      alt=""
                      className="size-7 shrink-0 rounded object-cover"
                      loading="lazy"
                      src={event.thumbnailUrl}
                    />
                  ) : null}
                  <span
                    className={cn(
                      'size-1.5 shrink-0 rounded-full',
                      TONE_FILL[event.tone ?? 'neutral'],
                    )}
                    aria-hidden="true"
                  />
                  {event.time ? (
                    <span className="shrink-0 text-muted-foreground text-xs tabular-nums">
                      {event.time}
                    </span>
                  ) : null}
                  <span className="min-w-0 flex-1 truncate">{event.title}</span>
                  {event.channel && size !== 'S' ? (
                    <span className="hidden shrink-0 text-muted-foreground text-xs @sm/archetype:inline">
                      {platformLabel(event.channel)}
                    </span>
                  ) : null}
                  {event.status && size !== 'S' ? (
                    <span className="hidden shrink-0 text-muted-foreground text-xs @sm/archetype:inline">
                      {event.status}
                    </span>
                  ) : null}
                  {event.action && size !== 'S' ? (
                    <span className="hidden shrink-0 @sm/archetype:inline-flex">
                      <ActionButton action={event.action} module={module} variant="ghost" />
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <MoreLine count={hiddenEvents} />
    </div>
  );
}

function WeekGrid({ days, byDay }: { days: string[]; byDay: Map<string, LiveCalendarEvent[]> }) {
  const locale = useArchetypeLocale();
  return (
    <ol
      className="grid gap-1.5"
      style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
    >
      {days.map((day) => (
        <li className="flex min-w-0 flex-col gap-1" data-day={day} key={day}>
          <time className="flex items-baseline gap-1 text-xs" dateTime={day}>
            <span className="text-muted-foreground">{weekdayName(day, locale)}</span>
            <span className="font-medium tabular-nums">{Number(day.slice(8, 10))}</span>
          </time>
          <ul className="flex min-h-16 flex-col gap-1 rounded-md bg-muted/40 p-1">
            {(byDay.get(day) ?? []).map((event) => (
              <li className="min-w-0" key={event.id}>
                <EventChip compact={false} event={event} />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

function MonthGrid({ days, byDay }: { days: string[]; byDay: Map<string, LiveCalendarEvent[]> }) {
  const locale = useArchetypeLocale();
  const copy = useArchetypeCopy();
  const first = days[0];
  if (!first) return null;
  const offset = (dayToDate(first).getUTCDay() - firstWeekday(locale) + 7) % 7;
  const headers = Array.from({ length: 7 }, (_, index) => {
    const reference = new Date(Date.UTC(2026, 0, 4 + ((index + firstWeekday(locale)) % 7), 12));
    return new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' }).format(
      reference,
    );
  });
  return (
    <div className="flex flex-col gap-1">
      <div aria-hidden="true" className="grid grid-cols-7 gap-1">
        {headers.map((header, index) => (
          <span className="text-center text-muted-foreground text-xs" key={`${header}-${index}`}>
            {header}
          </span>
        ))}
      </div>
      <ol className="grid grid-cols-7 gap-1">
        {days.map((day, index) => {
          const events = byDay.get(day) ?? [];
          return (
            <li
              className="flex min-h-14 min-w-0 flex-col gap-0.5 rounded-md bg-muted/40 p-1"
              data-day={day}
              key={day}
              style={index === 0 && offset > 0 ? { gridColumnStart: offset + 1 } : undefined}
            >
              <time className="text-muted-foreground text-xs tabular-nums" dateTime={day}>
                <span aria-hidden="true">{Number(day.slice(8, 10))}</span>
                <span className="sr-only">{formatLiveDate(day, locale, { weekday: true })}</span>
              </time>
              {events.slice(0, 2).map((event) => (
                <EventChip compact event={event} key={event.id} />
              ))}
              {events.length > 2 ? (
                <span className="text-muted-foreground text-xs">
                  {copy.moreItems(events.length - 2)}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function CalendarView({ module, data, size }: ArchetypeViewProps<'calendar'>) {
  const locale = useArchetypeLocale();
  const days = calendarDays(data.from, data.to);
  const byDay = eventsByDay(data.events);
  const form = calendarForm(data);
  return (
    <ArchetypeRoot archetype="calendar" size={size}>
      <p className="text-muted-foreground text-xs">
        {formatLiveDate(data.from, locale)} – {formatLiveDate(data.to, locale, { withYear: true })}
      </p>
      {size === 'S' ? (
        <div data-form="agenda">
          <Agenda byDay={byDay} days={days} module={module} size={size} />
        </div>
      ) : (
        <>
          <div className="@lg/archetype:hidden" data-form="agenda">
            <Agenda byDay={byDay} days={days} module={module} size={size} />
          </div>
          <div className="@lg/archetype:block hidden" data-form={form}>
            {form === 'week' ? (
              <WeekGrid byDay={byDay} days={days} />
            ) : (
              <MonthGrid byDay={byDay} days={days} />
            )}
          </div>
        </>
      )}
    </ArchetypeRoot>
  );
}
