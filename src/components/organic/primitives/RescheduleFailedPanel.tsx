'use client';

import { PUBLISH_PLATFORM_LABELS } from '@continuum/contracts';
/**
 * The «Reprogramar» popover for a post that did not go out (o4): a suggested slot, or another
 * day and time. It only picks the moment; `useRescheduleFailedDraft` moves the post.
 */
import { format } from 'date-fns';
import { useLocale, useTranslations } from 'next-intl';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import type { UiLocale } from '@/i18n/config';
import type { PlannerFailure } from '@/lib/organic/plannerFailure';
import { addDays } from '@/lib/organic/planSlots';
import { isPostPlatform } from '@/lib/organic/postPlatforms';
import { formatWallClockLabel } from './calendar-utils';

const HALF_HOURS = Array.from({ length: 48 }, (_, index) => {
  const hour = Math.floor(index / 2);
  const minute = index % 2 === 0 ? '00' : '30';
  const suffix = hour >= 12 ? 'PM' : 'AM';
  return `${hour % 12 || 12}:${minute} ${suffix}`;
});

const dayIdToDate = (dayId: string): Date => {
  const [year, month, day] = dayId.split('-').map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1);
};

/** «jue 31 dic» in the reader's language; the day id is a calendar day, never shifted by a zone. */
export function shortDayLabel(dayId: string, locale: string, withMonth = true): string {
  const [year, month, day] = dayId.split('-').map(Number);
  const date = new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1));
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' })
      .format(date)
      .replace(/\./g, '')
      .replace(',', '');
  // Weekday and day alone are joined here: ICU orders that pair «31 Thu» in English.
  return withMonth
    ? part({ weekday: 'short', day: 'numeric', month: 'short' })
    : `${part({ weekday: 'short' })} ${part({ day: 'numeric' })}`;
}

export function platformName(platform: string): string {
  return isPostPlatform(platform) ? PUBLISH_PLATFORM_LABELS[platform] : platform;
}

export type RescheduleFailedPanelProps = {
  title: string;
  failure: PlannerFailure;
  todayDayId: string;
  suggestedDayId: string;
  timeLabel: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (dayId: string, timeLabel: string, whenLabel: string) => void;
};

export function RescheduleFailedPanel({
  title,
  failure,
  todayDayId,
  suggestedDayId,
  timeLabel,
  busy,
  onCancel,
  onConfirm,
}: RescheduleFailedPanelProps) {
  const uiText = useTranslations('organic');
  const locale = useLocale() as UiLocale;
  const [choice, setChoice] = React.useState<'suggested' | 'other'>('suggested');
  const [otherDayId, setOtherDayId] = React.useState(suggestedDayId);
  const [time, setTime] = React.useState(
    HALF_HOURS.includes(timeLabel) ? timeLabel : (HALF_HOURS[38] as string),
  );
  const platform = platformName(failure.platform);
  const dayId = choice === 'suggested' ? suggestedDayId : otherDayId;
  const chosenTime = choice === 'suggested' ? timeLabel : time;
  const timeText = formatWallClockLabel(chosenTime, locale);
  const tomorrow = addDays(todayDayId, 1);
  const suggestedDay =
    suggestedDayId === tomorrow
      ? uiText('rescheduleTomorrow', { day: shortDayLabel(suggestedDayId, locale) })
      : shortDayLabel(suggestedDayId, locale);
  const whenLabel = `${shortDayLabel(dayId, locale)} · ${timeText}`;

  return (
    <div data-reschedule-failed="" className="w-[19rem] space-y-3 p-1">
      <div className="space-y-1">
        <p className="text-sm font-semibold leading-snug">{uiText('rescheduleTitle', { title })}</p>
        <p className="text-xs text-muted-foreground">
          {failure.kind === 'rate_limited'
            ? failure.platform === 'tiktok'
              ? uiText('rescheduleTikTokLimit')
              : uiText('reschedulePlatformLimit', { platform })
            : uiText('reschedulePickMoment')}
        </p>
      </div>
      <RadioGroup
        value={choice}
        onValueChange={(value) => setChoice(value === 'other' ? 'other' : 'suggested')}
        className="gap-1.5"
      >
        {/* biome-ignore lint/a11y/noLabelWithoutControl: the radio inside is the control */}
        <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border/70 px-2.5 py-2 has-data-checked:border-primary/60 has-data-checked:bg-primary/5">
          <RadioGroupItem value="suggested" className="mt-0.5" />
          <span className="min-w-0">
            <span className="block text-sm font-medium">
              {suggestedDay} · {formatWallClockLabel(timeLabel, locale)}
            </span>
            <span className="block text-xs text-muted-foreground">
              {failure.kind === 'rate_limited'
                ? uiText('rescheduleSuggestedLimit', { platform })
                : uiText('rescheduleSuggestedFirst')}
            </span>
          </span>
        </label>
        {/* biome-ignore lint/a11y/noLabelWithoutControl: the radio inside is the control */}
        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border/70 px-2.5 py-2 has-data-checked:border-primary/60 has-data-checked:bg-primary/5">
          <RadioGroupItem value="other" />
          <span className="text-sm font-medium">{uiText('rescheduleOtherMoment')}</span>
        </label>
      </RadioGroup>
      {choice === 'other' ? (
        <div className="space-y-2">
          <Calendar
            mode="single"
            selected={dayIdToDate(otherDayId)}
            defaultMonth={dayIdToDate(otherDayId)}
            disabled={{ before: dayIdToDate(todayDayId) }}
            onSelect={(date) => {
              if (date) setOtherDayId(format(date, 'yyyy-MM-dd'));
            }}
            className="rounded-lg border border-border/60 p-2"
          />
          <label className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
            {uiText('rescheduleTime')}
            <select
              value={time}
              onChange={(event) => setTime(event.target.value)}
              className="h-8 rounded-md border border-input bg-background px-2 text-sm text-foreground"
            >
              {HALF_HOURS.map((label) => (
                <option key={label} value={label}>
                  {formatWallClockLabel(label, locale)}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
      <div className="flex items-center justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
          {uiText('cancel_19766ed')}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={busy}
          onClick={() => onConfirm(dayId, chosenTime, whenLabel)}
        >
          {busy
            ? uiText('rescheduling')
            : uiText('rescheduleConfirm', { day: shortDayLabel(dayId, locale, false) })}
        </Button>
      </div>
    </div>
  );
}
