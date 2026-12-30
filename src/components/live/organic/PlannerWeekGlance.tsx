'use client';

// «Esta semana en el planner» (catalog `planner-week-glance`): the week as the planner holds it, to
// read only. Each post is colored by where it stands (the Backend names the state in the module's
// language), «Desde Live» marks what a creative card placed, and each post opens the planner on it.
// Nothing here moves a post: the planner stays its own page (owner, 28 Dec).

import {
  type CalendarData,
  type LiveCalendarEvent,
  type LiveTone,
  parseArchetypeData,
} from '@continuum/contracts';
import { useLocale } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { ArchetypeRoot, platformLabel, TONE_FILL } from '../archetypes/primitives';
import type { ArchetypeRenderer, ArchetypeRendererProps } from '../archetypes/types';
import { organicLocaleOf } from './copy';
import { liveDayLabel } from './FailedPostsAlert';
import { usePlannerLiveCopy } from './plannerLiveCopy';

export const LIVE_PLANNER_WEEK_GLANCE_TYPE = 'planner-week-glance';

/** The days from `from` to `to`, inclusive (a week; capped at 14 so a bad read cannot grow it). */
function daysOf(from: string, to: string): string[] {
  const days: string[] = [];
  const end = Date.parse(`${to}T12:00:00Z`);
  for (let at = Date.parse(`${from}T12:00:00Z`); at <= end && days.length < 14; at += 86_400_000)
    days.push(new Date(at).toISOString().slice(0, 10));
  return days;
}

/** The legend in the planner's order of states, one entry per state the week holds. */
export function legendOf(
  events: readonly LiveCalendarEvent[],
): { label: string; tone: LiveTone }[] {
  const order: LiveTone[] = ['good', 'info', 'bad', 'warning', 'neutral'];
  const seen = new Map<string, LiveTone>();
  for (const event of events)
    if (event.status && !seen.has(event.status)) seen.set(event.status, event.tone ?? 'neutral');
  return [...seen.entries()]
    .map(([label, tone]) => ({ label, tone }))
    .sort((a, b) => order.indexOf(a.tone) - order.indexOf(b.tone));
}

function PostLink({ event, compact }: { event: LiveCalendarEvent; compact: boolean }) {
  const href = event.action?.kind === 'href' ? event.action.value : '/organic?tab=planner';
  return (
    <Link
      className="flex min-w-0 flex-col gap-0.5 rounded-md border bg-background px-1.5 py-1 text-xs hover:border-foreground/30"
      data-event-id={event.id}
      data-tone={event.tone ?? 'neutral'}
      href={href}
      title={[
        event.time,
        event.title,
        event.channel ? platformLabel(event.channel) : null,
        event.status,
      ]
        .filter(Boolean)
        .join(' · ')}
    >
      <span className="flex min-w-0 items-center gap-1">
        <span
          aria-hidden="true"
          className={cn('size-1.5 shrink-0 rounded-full', TONE_FILL[event.tone ?? 'neutral'])}
        />
        {event.time ? (
          <span className="shrink-0 text-muted-foreground tabular-nums">{event.time}</span>
        ) : null}
        <span className="truncate">{event.title}</span>
      </span>
      {!compact && (event.badge || event.status) ? (
        <span className="flex min-w-0 flex-wrap items-center gap-1 text-[0.6875rem] text-muted-foreground">
          {event.status ? <span className="sr-only">{event.status}</span> : null}
          {event.badge ? (
            <span
              className="rounded-full border border-[color-mix(in_srgb,var(--live-info)_35%,transparent)] px-1.5 text-[var(--live-info-ink)]"
              data-badge=""
            >
              {event.badge.label}
            </span>
          ) : null}
        </span>
      ) : null}
    </Link>
  );
}

function GlanceBody({ data, size }: ArchetypeRendererProps & { data: CalendarData }) {
  const copy = usePlannerLiveCopy();
  const locale = organicLocaleOf(useLocale());
  const days = daysOf(data.from, data.to);
  const byDay = new Map<string, LiveCalendarEvent[]>();
  for (const event of data.events) byDay.set(event.date, [...(byDay.get(event.date) ?? []), event]);
  const legend = legendOf(data.events);
  return (
    <ArchetypeRoot archetype="calendar" size={size}>
      <div className="flex min-w-0 flex-col gap-2" data-testid="live-planner-week-glance">
        <p className="text-muted-foreground text-xs">
          {liveDayLabel(data.from, locale)} – {liveDayLabel(data.to, locale)}
        </p>
        <ol className="grid gap-1.5 @lg/archetype:grid-cols-7" data-form="week">
          {days.map((day) => (
            <li className="flex min-w-0 flex-col gap-1" data-day={day} key={day}>
              <span className="text-muted-foreground text-xs">
                {liveDayLabel(day, locale, false)}
              </span>
              <ul className="flex min-h-10 flex-col gap-1 rounded-md bg-muted/40 p-1 @lg/archetype:min-h-20">
                {(byDay.get(day) ?? []).map((event) => (
                  <li className="min-w-0" key={event.id}>
                    <PostLink compact={size === 'S'} event={event} />
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ul
            aria-label={copy.legend}
            className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground text-xs"
          >
            {legend.map((entry) => (
              <li className="flex items-center gap-1" key={entry.label}>
                <span
                  aria-hidden="true"
                  className={cn('size-1.5 rounded-full', TONE_FILL[entry.tone])}
                />
                {entry.label}
              </li>
            ))}
          </ul>
          <Link
            className={cn(buttonVariants({ variant: 'link', size: 'xs' }), 'px-0')}
            data-open-planner=""
            href={`/organic?tab=planner&weekStartId=${encodeURIComponent(data.from)}`}
          >
            {copy.openPlanner}
          </Link>
        </div>
      </div>
    </ArchetypeRoot>
  );
}

/** The week glance: its week when the read parses, else the calendar archetype as any calendar. */
export function PlannerWeekGlance({
  fallback: Fallback,
  ...props
}: ArchetypeRendererProps & { fallback: ArchetypeRenderer }) {
  const parsed = parseArchetypeData('calendar', props.data);
  if (!parsed.ok) return <Fallback {...props} />;
  return <GlanceBody {...props} data={parsed.data} />;
}
