'use client';

// «Publicaciones que no salieron» (catalog `publish-failed-alert`): one row per post that did not go
// out, a dead connection grouped by network, each with the planner's sentence and its one button
// (written by the Backend, contracts `planner-failure.ts`). The post's name opens the planner on
// that draft. «Reprogramar» opens the planner's own window here and moves the post through the
// planner's chain; the row says «Reprogramada» only once the Backend read it back scheduled.
// Outside the Live shell (a shared snapshot, a gallery) nothing writes: the button opens the planner.

import {
  type AlertData,
  type LiveAlertItem,
  type OrganicRescheduleFailedResponse,
  organicRescheduleFailedResponseSchema,
  parseArchetypeData,
} from '@continuum/contracts';
import { useLocale } from 'next-intl';
import * as React from 'react';
import { OctagonAlert, TriangleAlert } from '@/components/icons';
import { Button, buttonVariants } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api/errors';
import { request } from '@/lib/api/http';
import { cn } from '@/lib/utils';
import { useArchetypeAction } from '../archetypes/actions';
import { ActionButton, ArchetypeRoot, platformLabel } from '../archetypes/primitives';
import type { ArchetypeRenderer, ArchetypeRendererProps } from '../archetypes/types';
import { lazyPart } from '../now/lazyPart';
import { useOptionalLiveContext } from '../shell/LiveContext';
import { organicLocaleOf } from './copy';
import { type PlannerLiveCopy, usePlannerLiveCopy } from './plannerLiveCopy';

export const LIVE_FAILED_POSTS_TYPE = 'publish-failed-alert';
const PLANNER_HREF = '/organic?tab=planner';
const REFRESH_AFTER_MS = 6_000;

const HALF_HOURS = Array.from({ length: 48 }, (_, index) => {
  const hour = String(Math.floor(index / 2)).padStart(2, '0');
  return `${hour}:${index % 2 === 0 ? '00' : '30'}`;
});

const TONE_STRIPE: Record<string, string> = {
  bad: 'bg-destructive',
  warning: 'bg-warning',
  info: 'bg-[var(--live-info)]',
  good: 'bg-success',
  neutral: 'bg-muted-foreground/45',
};

const addDays = (dayId: string, days: number): string => {
  const date = new Date(`${dayId}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
/** The reader's own calendar day of a date, as a day id («2026-12-31»). */
const localDayId = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const localToday = (): string => localDayId(new Date());
// The date picker (react-day-picker and its locales, ~80 KB) only opens on «Otro momento», so it
// is a chunk of its own rather than part of Ahora's first load.
const CalendarPart = lazyPart('Calendar', () =>
  import('@/components/ui/calendar').then((loaded) => loaded.Calendar),
);
const dayIdToDate = (dayId: string): Date => {
  const [year, month, day] = dayId.split('-').map(Number);
  return new Date(year ?? 2000, (month ?? 1) - 1, day ?? 1);
};

/** «jue 31 dic» in the reader's language; the day id is a calendar day, never shifted by a zone. */
export function liveDayLabel(dayId: string, locale: string, withMonth = true): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    ...(withMonth ? { month: 'short' } : {}),
    timeZone: 'UTC',
  })
    .format(new Date(`${dayId}T12:00:00Z`))
    .replace(/\./g, '')
    .replace(',', '');
}

/** "19:00" as people read it: 19:00 in Spanish, 7:00 PM in English. */
export function liveTimeLabel(hhmm: string, locale: string): string {
  const [hour, minute] = hhmm.split(':').map(Number);
  return new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(2000, 0, 1, hour ?? 0, minute ?? 0)));
}

/** The planner's slot label ("7:00 PM") as 24-hour "19:00"; null when it reads as neither. */
export function hhmmOfPlannerLabel(label: string | null | undefined): string | null {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i.exec(label?.trim() ?? '');
  if (!match) return null;
  let hour = Number(match[1]);
  const suffix = match[3]?.toUpperCase();
  if (suffix === 'PM' && hour < 12) hour += 12;
  if (suffix === 'AM' && hour === 12) hour = 0;
  return `${String(hour).padStart(2, '0')}:${match[2]}`;
}

/** The planner's suggestion: the post's own day when it is still ahead, else tomorrow. */
export function suggestedDayFor(todayDayId: string, postDayId: string | null | undefined): string {
  const tomorrow = addDays(todayDayId, 1);
  return postDayId && postDayId > tomorrow ? postDayId : tomorrow;
}

const unquoted = (title: string) => title.replace(/^«(.*)»$/, '$1').replace(/^“(.*)”$/, '$1');

export type RescheduledPost = { dayId: string; time: string; rereadTime: string | null };

/** The planner's own window for moving a post that did not go out (shared with Ahora's rows). */
export function RescheduleWindow({
  item,
  copy,
  locale,
  busy,
  onCancel,
  onConfirm,
}: {
  item: LiveAlertItem;
  copy: PlannerLiveCopy;
  locale: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (dayId: string, time: string) => void;
}) {
  const today = localToday();
  const suggested = suggestedDayFor(today, item.dayId);
  const postTime = item.time && HALF_HOURS.includes(item.time) ? item.time : (item.time ?? '19:00');
  const [choice, setChoice] = React.useState<'suggested' | 'other'>('suggested');
  const [otherDay, setOtherDay] = React.useState(suggested);
  const [otherTime, setOtherTime] = React.useState(
    HALF_HOURS.includes(postTime) ? postTime : '19:00',
  );
  const platform = item.platform ? platformLabel(item.platform) : '';
  const limited = item.failure?.kind === 'rate_limited';
  const dayId = choice === 'suggested' ? suggested : otherDay;
  const time = choice === 'suggested' ? postTime : otherTime;
  const suggestedDay =
    suggested === addDays(today, 1)
      ? copy.tomorrow(liveDayLabel(suggested, locale))
      : liveDayLabel(suggested, locale);
  return (
    <div className="w-[19rem] space-y-3 p-1" data-live-reschedule="">
      <div className="space-y-1">
        <p className="font-semibold text-sm leading-snug">
          {copy.rescheduleTitle(unquoted(item.title))}
        </p>
        <p className="text-muted-foreground text-xs">
          {limited
            ? item.platform === 'tiktok'
              ? copy.tiktokLimit
              : copy.platformLimit(platform)
            : copy.pickMoment}
        </p>
      </div>
      <RadioGroup
        className="gap-1.5"
        onValueChange={(value) => setChoice(value === 'other' ? 'other' : 'suggested')}
        value={choice}
      >
        {/* biome-ignore lint/a11y/noLabelWithoutControl: the radio inside is the control */}
        <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border/70 px-2.5 py-2 has-data-checked:border-primary/60 has-data-checked:bg-primary/5">
          <RadioGroupItem className="mt-0.5" value="suggested" />
          <span className="min-w-0">
            <span className="block font-medium text-sm">
              {suggestedDay} · {liveTimeLabel(postTime, locale)}
            </span>
            <span className="block text-muted-foreground text-xs">
              {limited ? copy.suggestedLimit(platform) : copy.suggestedFirst}
            </span>
          </span>
        </label>
        {/* biome-ignore lint/a11y/noLabelWithoutControl: the radio inside is the control */}
        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border/70 px-2.5 py-2 has-data-checked:border-primary/60 has-data-checked:bg-primary/5">
          <RadioGroupItem value="other" />
          <span className="font-medium text-sm">{copy.otherMoment}</span>
        </label>
      </RadioGroup>
      {choice === 'other' ? (
        <div className="space-y-2">
          <React.Suspense
            fallback={<div className="h-[17rem] rounded-lg border border-border/60" />}
          >
            <CalendarPart.Component
              className="rounded-lg border border-border/60 p-2"
              defaultMonth={dayIdToDate(otherDay)}
              disabled={{ before: dayIdToDate(today) }}
              mode="single"
              onSelect={(date: Date | undefined) => {
                if (date) setOtherDay(localDayId(date));
              }}
              selected={dayIdToDate(otherDay)}
            />
          </React.Suspense>
          <label className="flex items-center justify-between gap-2 font-medium text-muted-foreground text-xs">
            {copy.time}
            <select
              className="h-8 rounded-md border border-input bg-background px-2 text-foreground text-sm"
              onChange={(event) => setOtherTime(event.target.value)}
              value={otherTime}
            >
              {HALF_HOURS.map((value) => (
                <option key={value} value={value}>
                  {liveTimeLabel(value, locale)}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
      <div className="flex items-center justify-end gap-2 pt-1">
        <Button disabled={busy} onClick={onCancel} size="sm" type="button" variant="ghost">
          {copy.cancel}
        </Button>
        <Button disabled={busy} onClick={() => onConfirm(dayId, time)} size="sm" type="button">
          {busy ? copy.rescheduling : copy.confirm(liveDayLabel(dayId, locale, false))}
        </Button>
      </div>
    </div>
  );
}

function refusalOf(error: unknown, copy: PlannerLiveCopy): string {
  const code = error instanceof ApiError ? error.payload?.error : null;
  return (typeof code === 'string' && copy.refusal[code]) || copy.notRescheduled;
}

/**
 * Moves one post that did not go out through the planner's chain; `done` is set only once the
 * Backend read it back scheduled. Shared with Ahora's «Lo que espera de ti».
 */
export function useRescheduleFailedPost(
  item: LiveAlertItem,
  copy: PlannerLiveCopy,
  canWrite: boolean,
  onRescheduled: () => void,
) {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<RescheduledPost | null>(null);
  const [refusal, setRefusal] = React.useState<string | null>(null);
  const draftId = item.draftIds?.length === 1 ? item.draftIds[0] : null;
  const reschedulable =
    canWrite && item.failure?.action === 'reschedule' && Boolean(draftId) && Boolean(item.dayId);

  const confirm = async (dayId: string, time: string) => {
    if (!draftId) return;
    setBusy(true);
    setRefusal(null);
    try {
      const answer = await request<OrganicRescheduleFailedResponse>({
        path: `/api/organic/calendar/drafts/${encodeURIComponent(draftId)}/reschedule-failed`,
        method: 'POST',
        body: {
          dayId,
          timeOfDay: time,
          ...(item.revision ? { expected_updated_at: item.revision } : {}),
        },
        schema: organicRescheduleFailedResponseSchema,
      });
      setDone({
        dayId: answer.day_id ?? dayId,
        time,
        rereadTime: hhmmOfPlannerLabel(answer.time_label),
      });
      setOpen(false);
      onRescheduled();
    } catch (error) {
      setRefusal(refusalOf(error, copy));
    } finally {
      setBusy(false);
    }
  };
  return { open, setOpen, busy, done, refusal, reschedulable, confirm };
}

function FailureRow({
  item,
  module,
  copy,
  locale,
  canWrite,
  onRescheduled,
}: {
  item: LiveAlertItem;
  module: ArchetypeRendererProps['module'];
  copy: PlannerLiveCopy;
  locale: string;
  canWrite: boolean;
  onRescheduled: () => void;
}) {
  const { open, setOpen, busy, done, refusal, reschedulable, confirm } = useRescheduleFailedPost(
    item,
    copy,
    canWrite,
    onRescheduled,
  );

  const href = item.href ?? PLANNER_HREF;
  return (
    <li
      className="relative flex min-w-0 flex-col gap-1.5 rounded-lg border py-2 pr-3 pl-4 @md/archetype:flex-row @md/archetype:items-start @md/archetype:gap-3"
      data-failure-kind={item.failure?.kind ?? ''}
      data-failure-row={item.id}
      data-tone={item.tone}
    >
      <span
        aria-hidden="true"
        className={cn(
          'absolute inset-y-0 left-0 w-1 rounded-l-lg',
          done ? 'bg-success' : (TONE_STRIPE[item.tone] ?? TONE_STRIPE.neutral),
        )}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <Link className="truncate font-medium hover:underline" href={href}>
            {item.title}
          </Link>
          {item.when ? <span className="text-muted-foreground text-xs">{item.when}</span> : null}
        </p>
        {done ? (
          <p className="text-sm leading-snug" data-rescheduled="" role="status">
            <span className="font-medium">{copy.rescheduled}.</span>{' '}
            {copy.goesOut(
              `${liveDayLabel(done.dayId, locale)} · ${liveTimeLabel(done.time, locale)}`,
            )}
            {done.rereadTime ? (
              <span className="block text-muted-foreground text-xs" data-reread="">
                {copy.confirmedOnReread(liveTimeLabel(done.rereadTime, locale))}
              </span>
            ) : null}
          </p>
        ) : (
          <p className="text-muted-foreground text-sm leading-snug">{item.body}</p>
        )}
        {refusal ? (
          <p className="text-destructive-ink text-xs" data-refusal="" role="alert">
            {refusal}
          </p>
        ) : null}
      </div>
      {done ? null : reschedulable ? (
        <Popover
          onOpenChange={(next) => {
            if (busy) return;
            // The picker's chunk starts loading as the window opens, before «Otro momento».
            if (next) CalendarPart.preload().catch(() => {});
            setOpen(next);
          }}
          open={open}
        >
          <PopoverTrigger
            render={
              <Button
                className="shrink-0 self-start"
                data-action-kind="reschedule"
                size="xs"
                type="button"
                variant="outline"
              >
                {item.action?.label ?? copy.rescheduleTitle('')}
              </Button>
            }
          />
          <PopoverContent align="end" className="w-auto p-3">
            <RescheduleWindow
              busy={busy}
              copy={copy}
              item={item}
              locale={locale}
              onCancel={() => setOpen(false)}
              onConfirm={(dayId, time) => void confirm(dayId, time)}
            />
          </PopoverContent>
        </Popover>
      ) : item.action ? (
        <ActionButton
          action={item.action}
          className="shrink-0 self-start"
          module={module}
          variant="outline"
        />
      ) : null}
    </li>
  );
}

/** Reads the module again a moment after a reschedule, so the confirmation stays on screen first. */
export function useRefreshSoon(module: ArchetypeRendererProps['module']): () => void {
  const run = useArchetypeAction(module);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return React.useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(
      () => run({ label: 'refresh', kind: 'op', value: 'refresh' }),
      REFRESH_AFTER_MS,
    );
  }, [run]);
}

function FailedPostsBody({ module, data, size }: ArchetypeRendererProps & { data: AlertData }) {
  const copy = usePlannerLiveCopy();
  const locale = organicLocaleOf(useLocale());
  const live = useOptionalLiveContext();
  const canWrite = Boolean(live && !live.offline);
  const refreshSoon = useRefreshSoon(module);
  const critical = data.severity === 'critical';
  const Icon = critical ? OctagonAlert : TriangleAlert;
  const items = data.items ?? [];
  return (
    <ArchetypeRoot archetype="alert" size={size}>
      <div
        className="flex min-w-0 flex-col gap-2"
        data-testid="live-failed-posts"
        role={critical ? 'alert' : 'status'}
      >
        <p className="flex items-center gap-2 font-medium leading-snug">
          <Icon
            aria-hidden="true"
            className={cn(
              'size-4 shrink-0',
              critical ? 'text-destructive-ink' : 'text-[var(--live-warn-ink)]',
            )}
          />
          {data.headline}
        </p>
        <ul className="flex min-w-0 flex-col gap-1.5">
          {items.map((item) => (
            <FailureRow
              canWrite={canWrite}
              copy={copy}
              item={item}
              key={item.id}
              locale={locale}
              module={module}
              onRescheduled={refreshSoon}
            />
          ))}
        </ul>
        <Link
          className={cn(buttonVariants({ variant: 'link', size: 'xs' }), 'self-start px-0')}
          data-open-planner=""
          href={PLANNER_HREF}
        >
          {copy.openPlanner}
        </Link>
      </div>
    </ArchetypeRoot>
  );
}

/** The failed-posts module: its rows when the read carries them, else the alert archetype as before. */
export function FailedPostsAlert({
  fallback: Fallback,
  ...props
}: ArchetypeRendererProps & { fallback: ArchetypeRenderer }) {
  const parsed = parseArchetypeData('alert', props.data);
  if (!parsed.ok || !parsed.data.items?.length) return <Fallback {...props} />;
  return <FailedPostsBody {...props} data={parsed.data} />;
}
