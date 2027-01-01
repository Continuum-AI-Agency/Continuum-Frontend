'use client';

// The competitor wall (F27): the competitors' running ads ordered by days active, the longest
// highlighted as probable winners, beside the brand's own ads; filters for competitor, format and
// angle; a banner when a competitor launched something new. Every figure and label arrives from the
// Backend (`CompetitionWallResponse`); an empty brand says so and offers to track a competitor.

import type { LiveChatReference } from '@continuum/contracts';
import { useState } from 'react';
import {
  ImageOff,
  Megaphone,
  MessageCircleQuestionMark,
  Play,
  Sparkles,
  Trophy,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api/errors';
import { cn } from '@/lib/utils';
import { formatFigureValue } from '../archetypes/format';
import { askJainaAbout, referenceDragProps } from '../composer/references';
import { LiveEmpty, LiveError, LiveLoading, LiveShimmer } from '../states/LiveStates';
import { type CompetitionFilters, useCompetitionWall } from './api';
import type { CompetitionWallAd, CompetitionWallOwnAd, CompetitionWallResponse } from './contract';
import { type CompetitionLocale, useCompetitionCopy, useCompetitionLocale } from './copy';

/** Where a person goes to follow a competitor (Brand Spy). */
export const TRACK_COMPETITOR_HREF = '/competitor-spy';

const ALL = '__all__';

function Preview({
  url,
  kind,
  alt,
  poster,
}: {
  url: string | null;
  kind: 'image' | 'video' | null;
  alt: string;
  /** A video's still, shown before it plays (the Backend keeps it at ingest). */
  poster?: string | null;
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
            draggable={false}
            muted
            onError={() => setFailed(true)}
            playsInline
            poster={poster ?? undefined}
            preload="metadata"
            src={url}
          />
        ) : (
          // biome-ignore lint/performance/noImgElement: signed storage URLs cannot be optimised
          <img
            alt={alt}
            className="size-full object-cover"
            draggable={false}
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

const httpUrl = (value: string | null): string | null =>
  value && /^https?:\/\//i.test(value) ? value : null;

/** A competitor's ad as the typed reference the Live chat hands Jaina. */
export function competitorAdReference(brandId: string, ad: CompetitionWallAd): LiveChatReference {
  return {
    kind: 'competitor_ad',
    brandId,
    id: ad.id,
    competitor: ad.competitor,
    hook: ad.hook,
    body: ad.body,
    cta: ad.cta,
    format: ad.format?.label ?? null,
    angle: ad.angle?.label ?? null,
    daysActive: ad.daysActive,
    probableWinner: ad.probableWinner,
    mediaType: ad.mediaType,
    adLibraryUrl: httpUrl(ad.adLibraryUrl),
    // A video's file is no picture: the chat shows its poster frame when there is one.
    thumbnailUrl: ad.mediaType === 'video' ? (ad.posterUrl ?? null) : ad.creativeUrl,
  };
}

/** One of the brand's own ads as the typed reference the Live chat hands Jaina. */
export function ownAdReference(
  brandId: string,
  ad: CompetitionWallOwnAd,
  locale: CompetitionLocale,
): LiveChatReference {
  return {
    kind: 'own_ad',
    brandId,
    id: ad.id,
    name: ad.name,
    format: ad.format?.label ?? null,
    angle: ad.angle?.label ?? null,
    verdict: ad.verdict,
    figure:
      ad.spend.value === null ? null : `${ad.spend.label}: ${formatFigureValue(ad.spend, locale)}`,
    permalinkUrl: httpUrl(ad.permalinkUrl),
    thumbnailUrl: ad.thumbnailUrl,
  };
}

/** "Ask Jaina": the button path of dragging a card into the chat. */
function AskJainaButton({ reference, label }: { reference: LiveChatReference; label: string }) {
  const copy = useCompetitionCopy();
  return (
    <Button
      className="h-7 justify-start gap-1 self-start px-1.5 text-xs"
      data-testid="competition-ask-jaina"
      onClick={() => askJainaAbout(reference)}
      size="sm"
      title={copy.askJainaHint}
      variant="ghost"
    >
      <MessageCircleQuestionMark aria-hidden="true" className="size-3.5" />
      {copy.askJaina}
      <span className="sr-only">: {label}</span>
    </Button>
  );
}

export function CompetitorAdCard({
  ad,
  winnerMinDays,
  brandId,
}: {
  ad: CompetitionWallAd;
  winnerMinDays: number;
  /** With it, the card drags into the Live chat and offers "Ask Jaina". */
  brandId?: string;
}) {
  const copy = useCompetitionCopy();
  const text = ad.hook ?? ad.body;
  const reference = brandId ? competitorAdReference(brandId, ad) : null;
  return (
    <li
      {...(reference ? referenceDragProps(reference) : {})}
      className={cn(
        'flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-2',
        reference && 'cursor-grab active:cursor-grabbing',
        ad.probableWinner ? 'border-primary/60 ring-1 ring-primary/30' : 'border-border/70',
      )}
      data-testid="competition-ad"
      data-ad-id={ad.id}
      data-days={ad.daysActive}
      data-winner={ad.probableWinner}
      data-new={ad.isNew}
    >
      <Preview
        alt={ad.hook ?? ad.competitor}
        kind={ad.mediaType}
        poster={ad.posterUrl}
        url={ad.creativeUrl}
      />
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
      {reference ? <AskJainaButton label={ad.competitor} reference={reference} /> : null}
    </li>
  );
}

export function OwnAdCard({ ad, brandId }: { ad: CompetitionWallOwnAd; brandId?: string }) {
  const copy = useCompetitionCopy();
  const locale = useCompetitionLocale();
  const reference = brandId ? ownAdReference(brandId, ad, locale) : null;
  return (
    <li
      {...(reference ? referenceDragProps(reference) : {})}
      className={cn(
        'flex min-w-0 gap-2 rounded-lg border border-border/70 bg-card p-2',
        reference && 'cursor-grab active:cursor-grabbing',
      )}
      data-testid="competition-own-ad"
      data-ad-id={ad.id}
    >
      <div className="w-16 shrink-0">
        <Preview alt={ad.name} kind={null} url={ad.thumbnailUrl} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="truncate text-sm font-medium">{ad.name}</p>
        <p className="text-muted-foreground text-xs tabular-nums">
          {ad.spend.label}: {formatFigureValue(ad.spend, locale)}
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
        {reference ? <AskJainaButton label={ad.name} reference={reference} /> : null}
      </div>
    </li>
  );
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
    <LiveEmpty
      action={
        track ? (
          <Link
            className={buttonVariants()}
            data-testid="competition-track"
            href={TRACK_COMPETITOR_HREF}
          >
            {copy.track}
          </Link>
        ) : undefined
      }
      data-testid="competition-empty"
      icon={<Megaphone />}
      message={body}
      title={title}
    />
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
                <CompetitorAdCard
                  ad={ad}
                  brandId={wall.brandId}
                  key={ad.id}
                  winnerMinDays={wall.winnerMinDays}
                />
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
                  <OwnAdCard ad={ad} brandId={wall.brandId} key={ad.id} />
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
      <LiveError
        data-testid="competition-error"
        onRetry={notEnabled ? undefined : () => void wall.refetch()}
        reason={notEnabled ? copy.notEnabled : copy.failed}
        retryLabel={copy.retry}
      />
    );
  }
  if (!wall.data) {
    return (
      <LiveLoading data-testid="competition-loading" label={copy.loading}>
        <LiveShimmer className="h-9 w-full" />
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
          {[0, 1, 2].map((slot) => (
            <LiveShimmer className="aspect-[4/5] w-full" key={slot} />
          ))}
        </div>
      </LiveLoading>
    );
  }
  return <CompetitionWallView filters={filters} onFilters={setFilters} wall={wall.data} />;
}
