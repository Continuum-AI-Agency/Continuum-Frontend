'use client';

// The competitor wall (F27): the competitors' running ads ordered by days active, the longest
// highlighted as probable winners, beside the brand's own ads; filters for competitor, format and
// angle; a banner when a competitor launched something new. Every figure and label arrives from the
// Backend (`CompetitionWallResponse`); an empty brand says so and offers to track a competitor.

import { ImageOff, Megaphone, Play, Sparkles, Trophy } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api/errors';
import { cn } from '@/lib/utils';
import { type CompetitionFilters, useCompetitionWall } from './api';
import type { CompetitionWallAd, CompetitionWallOwnAd, CompetitionWallResponse } from './contract';
import { useCompetitionCopy, useCompetitionLocale } from './copy';

/** Where a person goes to follow a competitor (Brand Spy). */
export const TRACK_COMPETITOR_HREF = '/competitor-spy';

const ALL = '__all__';

function Preview({
  url,
  kind,
  alt,
}: {
  url: string | null;
  kind: 'image' | 'video' | null;
  alt: string;
}) {
  const copy = useCompetitionCopy();
  const [failed, setFailed] = useState(false);
  return (
    <div className="relative aspect-[4/5] w-full overflow-hidden rounded-md bg-muted">
      {url && !failed ? (
        kind === 'video' ? (
          // biome-ignore lint/a11y/useMediaCaption: a muted preview of a competitor's own ad, no audio track to caption
          <video
            className="size-full object-cover"
            muted
            onError={() => setFailed(true)}
            playsInline
            preload="metadata"
            src={url}
          />
        ) : (
          // biome-ignore lint/performance/noImgElement: signed storage URLs cannot be optimised
          <img
            alt={alt}
            className="size-full object-cover"
            loading="lazy"
            onError={() => setFailed(true)}
            src={url}
          />
        )
      ) : (
        <div
          className="flex size-full flex-col items-center justify-center gap-1 p-2 text-center text-muted-foreground"
          data-no-preview=""
        >
          <ImageOff aria-hidden="true" className="size-5" />
          <span className="text-xs leading-tight">{copy.noPreview}</span>
        </div>
      )}
      {kind === 'video' ? (
        <span className="absolute top-1.5 right-1.5 rounded-full bg-background/80 p-1 backdrop-blur">
          <Play aria-hidden="true" className="size-3" />
        </span>
      ) : null}
    </div>
  );
}

export function CompetitorAdCard({
  ad,
  winnerMinDays,
}: {
  ad: CompetitionWallAd;
  winnerMinDays: number;
}) {
  const copy = useCompetitionCopy();
  const text = ad.hook ?? ad.body;
  return (
    <li
      className={cn(
        'flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-2',
        ad.probableWinner ? 'border-primary/60 ring-1 ring-primary/30' : 'border-border/70',
      )}
      data-testid="competition-ad"
      data-ad-id={ad.id}
      data-days={ad.daysActive}
      data-winner={ad.probableWinner}
      data-new={ad.isNew}
    >
      <Preview alt={ad.hook ?? ad.competitor} kind={ad.mediaType} url={ad.creativeUrl} />
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className="text-lg font-semibold tabular-nums leading-none"
          title={ad.daysBasis === 'observed' ? copy.daysObserved : undefined}
        >
          {copy.days(ad.daysActive)}
        </span>
        {ad.probableWinner ? (
          <Badge className="gap-1" title={copy.probableWinnerHint(winnerMinDays)} variant="default">
            <Trophy aria-hidden="true" className="size-3" />
            {copy.probableWinner}
          </Badge>
        ) : null}
        {ad.isNew ? (
          <Badge className="gap-1" variant="secondary">
            <Sparkles aria-hidden="true" className="size-3" />
            {copy.isNew}
          </Badge>
        ) : null}
      </div>
      <p className="min-w-0 truncate text-sm font-medium">{ad.competitor}</p>
      <p className="line-clamp-3 text-muted-foreground text-xs">{text ?? copy.noCopy}</p>
      <div className="flex flex-wrap gap-1">
        {ad.format ? <Badge variant="outline">{ad.format.label}</Badge> : null}
        {ad.angle ? <Badge variant="outline">{ad.angle.label}</Badge> : null}
      </div>
      <a
        className="text-primary text-xs underline-offset-2 hover:underline"
        href={ad.adLibraryUrl}
        rel="noopener noreferrer"
        target="_blank"
      >
        {copy.openAdLibrary}
      </a>
    </li>
  );
}

export function OwnAdCard({ ad }: { ad: CompetitionWallOwnAd }) {
  const copy = useCompetitionCopy();
  return (
    <li
      className="flex min-w-0 gap-2 rounded-lg border border-border/70 bg-card p-2"
      data-testid="competition-own-ad"
      data-ad-id={ad.id}
    >
      <div className="w-16 shrink-0">
        <Preview alt={ad.name} kind={null} url={ad.thumbnailUrl} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="truncate text-sm font-medium">{ad.name}</p>
        <p className="text-muted-foreground text-xs tabular-nums">
          {ad.spend.label}: {formatSpend(ad.spend.value, ad.spend.currency)}
        </p>
        <div className="flex flex-wrap gap-1">
          {ad.format ? <Badge variant="outline">{ad.format.label}</Badge> : null}
          {ad.angle ? <Badge variant="outline">{ad.angle.label}</Badge> : null}
          {ad.verdict ? <Badge variant="secondary">{ad.verdict}</Badge> : null}
        </div>
        {ad.permalinkUrl ? (
          <a
            className="text-primary text-xs underline-offset-2 hover:underline"
            href={ad.permalinkUrl}
            rel="noopener noreferrer"
            target="_blank"
          >
            {copy.open}
          </a>
        ) : null}
      </div>
    </li>
  );
}

function formatSpend(value: number | null, currency: string | undefined): string {
  if (value === null) return '—';
  return currency
    ? new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency,
        maximumFractionDigits: 0,
      }).format(value)
    : new Intl.NumberFormat().format(value);
}

function FilterSelect({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string | undefined;
  options: ReadonlyArray<{ id: string; label: string; ads: number }>;
  onChange: (next: string | undefined) => void;
}) {
  const copy = useCompetitionCopy();
  const items = {
    [ALL]: copy.all,
    ...Object.fromEntries(options.map((option) => [option.id, `${option.label} (${option.ads})`])),
  };
  return (
    <label className="flex min-w-0 flex-col gap-1 text-muted-foreground text-xs" htmlFor={id}>
      {label}
      <Select
        onValueChange={(next) => onChange(next === ALL ? undefined : next)}
        value={value ?? ALL}
      >
        <SelectTrigger className="w-full" data-testid={id} id={id}>
          <SelectValue items={items} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{copy.all}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.label} ({option.ads})
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
}

function EmptyState({ title, body, track }: { title: string; body: string; track: boolean }) {
  const copy = useCompetitionCopy();
  return (
    <div
      className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border/80 px-4 py-10 text-center"
      data-testid="competition-empty"
    >
      <Megaphone aria-hidden="true" className="size-6 text-muted-foreground" />
      <p className="font-medium text-sm">{title}</p>
      <p className="max-w-sm text-muted-foreground text-sm">{body}</p>
      {track ? (
        <Link
          className={buttonVariants()}
          data-testid="competition-track"
          href={TRACK_COMPETITOR_HREF}
        >
          {copy.track}
        </Link>
      ) : null}
    </div>
  );
}

export function NewLaunchesBanner({ fresh }: { fresh: CompetitionWallResponse['fresh'] }) {
  const copy = useCompetitionCopy();
  if (fresh.count === 0) {
    return (
      <p className="text-muted-foreground text-xs" data-testid="competition-quiet">
        {copy.quietWeek(fresh.windowDays)}
      </p>
    );
  }
  return (
    <div
      className="flex flex-col gap-1.5 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2"
      data-testid="competition-new-banner"
      data-count={fresh.count}
      role="status"
    >
      <p className="flex items-center gap-1.5 font-medium text-sm">
        <Sparkles aria-hidden="true" className="size-4 text-primary" />
        {copy.newBanner(fresh.count, fresh.byCompetitor.length, fresh.windowDays)}
      </p>
      <ul className="flex flex-wrap gap-1.5">
        {fresh.byCompetitor.map((entry) => (
          <li key={entry.id}>
            <Badge variant="secondary">
              {entry.name} · {entry.ads}
            </Badge>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The wall drawn from an answer; the container (`CompetitionWall`) reads and filters. */
export function CompetitionWallView({
  wall,
  filters,
  onFilters,
}: {
  wall: CompetitionWallResponse;
  filters: CompetitionFilters;
  onFilters: (next: CompetitionFilters) => void;
}) {
  const copy = useCompetitionCopy();
  if (wall.trackedCompetitors === 0) {
    return <EmptyState body={copy.emptyBody} title={copy.emptyTitle} track />;
  }
  if (wall.totalAds === 0) {
    return <EmptyState body={copy.notTaggedBody} title={copy.notTaggedTitle} track={false} />;
  }
  const filtered = Boolean(filters.competitorId || filters.format || filters.angle);
  return (
    <div className="flex flex-col gap-4" data-testid="competition-wall">
      <NewLaunchesBanner fresh={wall.fresh} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <FilterSelect
          id="competition-filter-competitor"
          label={copy.filterCompetitor}
          onChange={(competitorId) => onFilters({ ...filters, competitorId })}
          options={wall.filters.competitors}
          value={filters.competitorId}
        />
        <FilterSelect
          id="competition-filter-format"
          label={copy.filterFormat}
          onChange={(format) => onFilters({ ...filters, format })}
          options={wall.filters.formats}
          value={filters.format}
        />
        <FilterSelect
          id="competition-filter-angle"
          label={copy.filterAngle}
          onChange={(angle) => onFilters({ ...filters, angle })}
          options={wall.filters.angles}
          value={filters.angle}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground text-xs">
        <span data-testid="competition-count">
          {copy.showing(wall.ads.length, wall.matching, wall.totalAds)}
        </span>
        {filtered ? (
          <Button onClick={() => onFilters({})} size="sm" variant="ghost">
            {copy.clearFilters}
          </Button>
        ) : null}
      </div>
      {wall.stillProcessing > 0 ? (
        <p className="text-muted-foreground text-xs">{copy.partial(wall.stillProcessing)}</p>
      ) : null}
      {wall.ads.length === 0 ? (
        <EmptyState body={copy.noMatchBody} title={copy.noMatchTitle} track={false} />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <section aria-label={copy.competitorsColumn} className="flex min-w-0 flex-col gap-2">
            <header>
              <h3 className="font-medium text-sm">{copy.competitorsColumn}</h3>
              <p className="text-muted-foreground text-xs">
                {copy.competitorsColumnHint(wall.winnerMinDays)}
              </p>
            </header>
            <ul className="grid grid-cols-2 gap-2 md:grid-cols-3" data-testid="competition-ads">
              {wall.ads.map((ad) => (
                <CompetitorAdCard ad={ad} key={ad.id} winnerMinDays={wall.winnerMinDays} />
              ))}
            </ul>
          </section>
          <section aria-label={copy.ownColumn} className="flex min-w-0 flex-col gap-2">
            <header>
              <h3 className="font-medium text-sm">{copy.ownColumn}</h3>
              <p className="text-muted-foreground text-xs">{copy.ownColumnHint}</p>
            </header>
            {wall.own.length === 0 ? (
              <p className="text-muted-foreground text-xs" data-testid="competition-no-own">
                {copy.noOwn}
              </p>
            ) : (
              <ul className="flex flex-col gap-2" data-testid="competition-own-ads">
                {wall.own.map((ad) => (
                  <OwnAdCard ad={ad} key={ad.id} />
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

/** Reads the wall for a brand, keeps the filters, and draws its honest states. */
export function CompetitionWall({
  brandId,
  enabled = true,
}: {
  brandId: string;
  enabled?: boolean;
}) {
  const copy = useCompetitionCopy();
  const locale = useCompetitionLocale();
  const [filters, setFilters] = useState<CompetitionFilters>({});
  const wall = useCompetitionWall(brandId, filters, locale, enabled);

  if (wall.isError) {
    const notEnabled = wall.error instanceof ApiError && wall.error.status === 403;
    return (
      <div
        className="flex flex-col items-center gap-3 py-8 text-center"
        data-testid="competition-error"
      >
        <p className="text-muted-foreground text-sm">
          {notEnabled ? copy.notEnabled : copy.failed}
        </p>
        {notEnabled ? null : (
          <Button onClick={() => wall.refetch()} size="sm" variant="outline">
            {copy.retry}
          </Button>
        )}
      </div>
    );
  }
  if (!wall.data) {
    return (
      <div
        aria-busy="true"
        aria-label={copy.loading}
        role="status"
        className="flex flex-col gap-3"
        data-testid="competition-loading"
      >
        <Skeleton className="h-9 w-full" />
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
          {[0, 1, 2].map((slot) => (
            <Skeleton className="aspect-[4/5] w-full" key={slot} />
          ))}
        </div>
      </div>
    );
  }
  return <CompetitionWallView filters={filters} onFilters={setFilters} wall={wall.data} />;
}
