'use client';

// F42 — Benchmarks de la red, in the agency sheet: the brand's own cost per result, CTR and CPM,
// each with the middle half (p25–p75) of other accounts of its rubro and country behind it, only
// when at least five of them have the figure. The rubro is chosen here (it is what joins the brand
// to the network); the country is the brand's own. Agency only until legal signs off: the panel
// says so first, and the Backend refuses a viewer. No other brand is ever named or counted exactly:
// the answer holds only the brand's figure, three rounded percentiles and the group as a bucket.

import {
  LIVE_NETWORK_DEFAULT_WINDOW,
  LIVE_NETWORK_INDUSTRIES,
  LIVE_NETWORK_INDUSTRY_LABELS,
  type LiveNetworkBenchmarksResponse,
  type LiveNetworkIndustry,
  type LiveNetworkMetricBenchmark,
  liveNetworkGauge,
  liveNetworkMetricLabel,
  liveNetworkNotice,
  liveNetworkReading,
  liveNetworkSegmentLabel,
} from '@continuum/contracts';
import { ShieldAlert } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/errors';
import { cn } from '@/lib/utils';
import { formatInUnit } from '../archetypes/format';
import { useNetworkBenchmarks, useSetNetworkIndustry } from './api';
import { type NetworkCopy, type NetworkLocale, useNetworkCopy, useNetworkLocale } from './copy';

const NO_INDUSTRY = 'none';
// One window only: two overlapping windows over groups that differ by one account would let a
// reader difference the bands to that account's figure, so the Backend publishes the default one.
const PUBLISHED_WINDOW = LIVE_NETWORK_DEFAULT_WINDOW;

export type NetworkBenchmarksProps = {
  brandId: string;
  className?: string;
};

function errorWords(error: unknown, copy: NetworkCopy): string {
  if (error instanceof ApiError) {
    const code = error.code ?? error.payload?.error;
    if (code === 'agency_only') return copy.agencyOnlyRefused;
    if (code === 'live_not_enabled') return copy.notEnabled;
    if (code === 'network_not_deployed') return copy.notDeployed;
  }
  return copy.failed;
}

const format = (row: LiveNetworkMetricBenchmark, value: number, locale: NetworkLocale) =>
  formatInUnit(value, row.unit, row.currency ?? undefined, locale, false);

/** The own figure on a scale with the band under it and the median tick (the gauge's own scale). */
export function BandBar({
  row,
  answer,
  locale,
}: {
  row: LiveNetworkMetricBenchmark;
  answer: LiveNetworkBenchmarksResponse;
  locale: NetworkLocale;
}) {
  const gauge = liveNetworkGauge(row, answer.segment, locale);
  if (!gauge || !row.band) return null;
  const at = (value: number) =>
    `${(Math.max(0, Math.min(1, (value - gauge.min) / (gauge.max - gauge.min || 1))) * 100).toFixed(2)}%`;
  const left = at(row.band.p25);
  const width = `calc(${at(row.band.p75)} - ${left})`;
  return (
    <div
      aria-label={liveNetworkReading(row, answer.segment, locale)}
      className="relative h-3 w-full rounded-full bg-muted"
      data-testid="network-band"
      role="img"
    >
      <div
        className="absolute inset-y-0 rounded-full bg-sky-500/40"
        data-testid="network-band-range"
        style={{ left, width }}
      />
      <div
        className="absolute inset-y-[-2px] w-px bg-foreground/60"
        style={{ left: at(row.band.p50) }}
      />
      {row.own !== null ? (
        <div
          className="-translate-x-1/2 absolute top-1/2 size-3 -translate-y-1/2 rounded-full border-2 border-background bg-foreground"
          data-testid="network-band-own"
          style={{ left: at(row.own) }}
        />
      ) : null}
    </div>
  );
}

function MetricRow({
  row,
  answer,
  copy,
  locale,
}: {
  row: LiveNetworkMetricBenchmark;
  answer: LiveNetworkBenchmarksResponse;
  copy: NetworkCopy;
  locale: NetworkLocale;
}) {
  const label = row.platform ? liveNetworkMetricLabel(row, locale) : copy.metric[row.metric];
  return (
    <li
      className="flex min-w-0 flex-col gap-2 rounded-lg border p-3"
      data-metric={row.metric}
      data-status={row.status}
      data-testid="network-metric"
    >
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
        <p className="min-w-0 truncate font-medium text-sm">{label}</p>
        <p className="text-muted-foreground text-xs tabular-nums">
          {copy.own}:{' '}
          <span className="font-medium text-foreground">
            {row.own === null ? copy.ownNone : format(row, row.own, locale)}
          </span>
        </p>
      </div>
      {row.status === 'band' && row.band && row.group ? (
        <>
          <BandBar answer={answer} locale={locale} row={row} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground text-xs tabular-nums">
            <span>
              {copy.band}: {format(row, row.band.p25, locale)}–{format(row, row.band.p75, locale)}
            </span>
            <span>
              {copy.median}: {format(row, row.band.p50, locale)}
            </span>
            <Badge variant="outline">{copy.group(row.group)}</Badge>
            {row.position ? <Badge variant="secondary">{copy.position[row.position]}</Badge> : null}
          </div>
          <p className="text-xs leading-snug">{liveNetworkReading(row, answer.segment, locale)}</p>
        </>
      ) : (
        <p className="text-muted-foreground text-xs leading-snug" data-testid="network-refusal">
          <span className="font-medium text-foreground">{copy.refused}.</span>{' '}
          {row.refusal?.message}
        </p>
      )}
    </li>
  );
}

function IndustryPicker({
  brandId,
  value,
  copy,
  locale,
}: {
  brandId: string;
  value: LiveNetworkIndustry | null;
  copy: NetworkCopy;
  locale: NetworkLocale;
}) {
  const save = useSetNetworkIndustry(brandId);
  const choose = (next: string) =>
    save.mutate({
      brandId,
      industry: next === NO_INDUSTRY ? null : (next as LiveNetworkIndustry),
      locale,
    });
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-muted-foreground text-xs">{copy.industry}</span>
      <Select value={value ?? NO_INDUSTRY} disabled={save.isPending} onValueChange={choose}>
        <SelectTrigger aria-label={copy.industry} className="w-full min-w-0 sm:w-64" size="sm">
          <SelectValue placeholder={copy.industryPlaceholder}>
            {value ? LIVE_NETWORK_INDUSTRY_LABELS[value][locale] : copy.industryNone}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_INDUSTRY}>{copy.industryNone}</SelectItem>
          {LIVE_NETWORK_INDUSTRIES.map((industry) => (
            <SelectItem key={industry} value={industry}>
              {LIVE_NETWORK_INDUSTRY_LABELS[industry][locale]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {save.isPending ? <span className="text-muted-foreground text-xs">{copy.saving}</span> : null}
      {save.isError ? (
        <span className="text-destructive text-xs">
          {errorWords(save.error, copy) === copy.failed
            ? copy.saveFailed
            : errorWords(save.error, copy)}
        </span>
      ) : null}
    </div>
  );
}

export function NetworkBenchmarks({ brandId, className }: NetworkBenchmarksProps) {
  const copy = useNetworkCopy();
  const locale = useNetworkLocale();
  const query = useNetworkBenchmarks(brandId, PUBLISHED_WINDOW, locale);
  const answer = query.data;

  return (
    <Card className={cn('min-w-0', className)} data-testid="network-benchmarks">
      <CardHeader className="gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-base">{copy.title}</CardTitle>
          <Badge variant="outline">{copy.agencyOnly}</Badge>
        </div>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-4">
        <Alert data-testid="network-notice">
          <ShieldAlert aria-hidden="true" />
          <AlertTitle>{copy.agencyOnly}</AlertTitle>
          <AlertDescription>{answer?.notice ?? liveNetworkNotice(locale)}</AlertDescription>
        </Alert>

        <div className="flex min-w-0 flex-wrap items-end gap-4">
          {answer ? (
            <IndustryPicker
              brandId={brandId}
              copy={copy}
              locale={locale}
              value={answer.segment.industry}
            />
          ) : null}
          {answer ? (
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-muted-foreground text-xs">{copy.country}</span>
              <span className="text-sm" data-testid="network-country">
                {answer.segment.country
                  ? `${liveNetworkSegmentLabel({ ...answer.segment, industry: null }, locale)}${
                      answer.segment.countrySource === 'timezone'
                        ? ` (${copy.countryFromTimezone})`
                        : ''
                    }`
                  : copy.countryUnknown}
              </span>
            </div>
          ) : null}
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-muted-foreground text-xs">{copy.windowLabel}</span>
            <span className="text-sm" data-testid="network-window">
              {copy.window[PUBLISHED_WINDOW]}
            </span>
          </div>
        </div>

        {query.isPending ? (
          <div
            aria-busy="true"
            aria-label={copy.loading}
            className="flex flex-col gap-2"
            role="status"
          >
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : query.isError ? (
          <div className="flex flex-wrap items-center gap-3 text-sm" role="alert">
            <span>{errorWords(query.error, copy)}</span>
            <Button onClick={() => void query.refetch()} size="sm" variant="outline">
              {copy.retry}
            </Button>
          </div>
        ) : answer ? (
          <ul className="flex min-w-0 flex-col gap-2">
            {answer.metrics.map((row) => (
              <MetricRow
                answer={answer}
                copy={copy}
                key={`${row.metric}-${row.platform ?? 'none'}`}
                locale={locale}
                row={row}
              />
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
