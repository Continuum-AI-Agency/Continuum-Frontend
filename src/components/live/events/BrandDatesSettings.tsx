'use client';

// <BrandDatesSettings brandId/> — which country's dates a brand's charts draw, and the dates the
// team adds on top (F33). The country is the market the quincenas, holidays and commercial dates
// come from (Mexico, Colombia, Argentina); until someone chooses, it is read from the brand's
// timezone and the panel says so. Own dates (a sale, a launch) are marks of the brand's own: they
// show on every chart next to the country's. A person whose role cannot edit the brand sees the
// dates and none of the controls.

import { type LiveCountry, liveCountrySchema } from '@continuum/contracts';
import { type FormEvent, useState } from 'react';
import { CalendarDays, Trash2 } from '@/components/icons';
import { formatLiveDate } from '@/components/live/archetypes/format';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { LiveEmpty, LiveError, LiveLoading, LiveShimmer } from '../states/LiveStates';
import {
  useAddBrandDate,
  useBrandCountry,
  useBrandEvents,
  useRemoveBrandDate,
  useSetBrandCountry,
} from './api';
import { useEventsCopy, useEventsLocale } from './copy';
import { COUNTRIES, datesWindow, errorLine, labelOf, ownDates, upcomingDates } from './model';

export type BrandDatesSettingsProps = {
  brandId: string;
  /** False for a role that cannot edit the brand: the dates are shown, the controls are not. */
  canEdit?: boolean;
  /** The day the windows are counted from; defaults to now. */
  now?: Date;
  className?: string;
};

export function BrandDatesSettings({
  brandId,
  canEdit = true,
  now,
  className,
}: BrandDatesSettingsProps) {
  const copy = useEventsCopy();
  const locale = useEventsLocale();
  const country = useBrandCountry(brandId);
  const setCountry = useSetBrandCountry(brandId);
  const [today] = useState(() => now ?? new Date());
  const window = datesWindow(today);
  const chosen: LiveCountry | null = country.data?.country ?? null;
  const events = useBrandEvents(brandId, window, chosen, country.isSuccess);
  const add = useAddBrandDate(brandId);
  const remove = useRemoveBrandDate(brandId);
  const [day, setDay] = useState('');
  const [name, setName] = useState('');

  const mine = ownDates(events.data);
  const upcoming = upcomingDates(events.data, today.toISOString().slice(0, 10), 6);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!day || !trimmed || add.isPending) return;
    add.mutate(
      { day, name: trimmed },
      {
        onSuccess: () => {
          setDay('');
          setName('');
        },
      },
    );
  };

  return (
    <section
      aria-label={copy.datesTitle}
      className={cn('flex min-w-0 flex-col gap-4', className)}
      data-testid="brand-dates-settings"
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`brand-country-${brandId}`}>{copy.countryLabel}</Label>
        {country.isPending ? (
          <LiveLoading label={copy.countryLoading}>
            <LiveShimmer className="h-8 w-48" />
          </LiveLoading>
        ) : country.isError ? (
          <LiveError className="min-h-0 py-0" reason={copy.countryFailed} />
        ) : (
          <>
            <Select<LiveCountry>
              value={chosen ?? undefined}
              disabled={!canEdit || setCountry.isPending}
              onValueChange={(value) => {
                if (liveCountrySchema.safeParse(value).success) setCountry.mutate(value);
              }}
            >
              <SelectTrigger
                id={`brand-country-${brandId}`}
                className="w-56"
                data-testid="brand-country"
              >
                <SelectValue placeholder={copy.countryChoose}>
                  {(value: LiveCountry | null) =>
                    value ? copy.countryNames[value] : copy.countryNone
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {COUNTRIES.map((code) => (
                  <SelectItem key={code} value={code}>
                    {copy.countryNames[code]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground" data-testid="brand-country-source">
              {country.data.source === 'setting'
                ? copy.countryFromSetting
                : country.data.source === 'timezone' && country.data.timezone
                  ? copy.countryFromTimezone(country.data.timezone)
                  : copy.countryUnset}
            </p>
          </>
        )}
        {setCountry.isError ? (
          <p className="text-xs text-destructive" role="alert">
            {errorLine(setCountry.error, copy.errors, copy.errorFallback)}
          </p>
        ) : null}
        {setCountry.isSuccess && chosen ? (
          <p className="text-xs text-muted-foreground" role="status">
            {copy.countrySaved(copy.countryNames[chosen])}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">{copy.ownDatesTitle}</h3>
        <p className="text-xs text-muted-foreground">{copy.ownDatesWindow}</p>
        {events.isPending && country.isSuccess ? (
          <LiveLoading>
            <LiveShimmer className="h-8 w-full" />
          </LiveLoading>
        ) : null}
        {events.isSuccess && mine.length === 0 ? (
          <LiveEmpty data-testid="own-dates-empty" inline message={copy.ownDatesEmpty} />
        ) : null}
        {mine.length > 0 ? (
          <ul className="flex flex-col gap-1" data-testid="own-dates">
            {mine.map((event) => (
              <li
                className="flex min-w-0 items-center gap-2 text-sm"
                key={event.id}
                data-date-id={event.id}
              >
                <CalendarDays
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-muted-foreground"
                />
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {formatLiveDate(event.occurredAt.slice(0, 10), locale, { withYear: true })}
                </span>
                <span className="min-w-0 flex-1 truncate">{labelOf(event, locale)}</span>
                {canEdit ? (
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={copy.removeAria(labelOf(event, locale))}
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(event.id)}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {remove.isError ? (
          <p className="text-xs text-destructive" role="alert">
            {errorLine(remove.error, copy.errors, copy.errorFallback)}
          </p>
        ) : null}
      </div>

      {canEdit ? (
        <form className="flex flex-col gap-2" onSubmit={submit} data-testid="add-date-form">
          <h3 className="text-sm font-medium">{copy.addTitle}</h3>
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor={`own-date-day-${brandId}`}>{copy.addDate}</Label>
              <Input
                id={`own-date-day-${brandId}`}
                type="date"
                value={day}
                onChange={(e) => setDay(e.target.value)}
                className="w-40"
                required
              />
            </div>
            <div className="flex min-w-40 flex-1 flex-col gap-1">
              <Label htmlFor={`own-date-name-${brandId}`}>{copy.addName}</Label>
              <Input
                id={`own-date-name-${brandId}`}
                value={name}
                maxLength={200}
                placeholder={copy.addNamePlaceholder}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <Button type="submit" size="sm" disabled={add.isPending || !day || !name.trim()}>
              {add.isPending ? copy.adding : copy.addSubmit}
            </Button>
          </div>
          {add.isError ? (
            <p className="text-xs text-destructive" role="alert">
              {errorLine(add.error, copy.errors, copy.errorFallback)}
            </p>
          ) : null}
        </form>
      ) : (
        <p className="text-xs text-muted-foreground">{copy.readOnly}</p>
      )}

      {chosen ? (
        <div className="flex flex-col gap-1.5">
          <h3 className="text-sm font-medium">{copy.upcomingTitle(copy.countryNames[chosen])}</h3>
          {events.isSuccess && upcoming.length === 0 ? (
            <LiveEmpty inline message={copy.upcomingEmpty} />
          ) : null}
          <ul className="flex flex-col gap-1" data-testid="country-dates">
            {upcoming.map((date) => (
              <li className="flex min-w-0 items-baseline gap-2 text-xs" key={date.id}>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {formatLiveDate(date.date, locale, { withYear: true })}
                </span>
                <span className="min-w-0 flex-1 truncate">{date.label[locale]}</span>
                <span className="shrink-0 text-muted-foreground">{copy.kind[date.kind]}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
