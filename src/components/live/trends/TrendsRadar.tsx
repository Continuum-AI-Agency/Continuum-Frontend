'use client';

// The trend radar (F35): what is growing, fastest first — hashtags, sounds and formats with their
// weekly growth, then the topics of the weekly report — and on every row the "hazme un creativo de
// esto" button. The button opens a dialog that says what the creative costs (billing_status, sent by
// the Backend) BEFORE it files anything; "Send to inbox" files one proposed Action there and
// nothing more: no draft, no credit and no post exists until a person approves it. Every figure,
// label and sentence arrives from the Backend (`LiveTrendsRadarResponse`); an empty radar says
// exactly why.

import { ArrowUpRight, ExternalLink, Sparkles, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/errors';
import { cn } from '@/lib/utils';
import { openInbox } from '../organic/api';
import { useRequestCreative, useTrendsRadar } from './api';
import type {
  LiveTrendItem,
  LiveTrendsCost,
  LiveTrendsPlatform,
  LiveTrendsRadarResponse,
} from './contract';
import { type TrendsLocale, useTrendsCopy, useTrendsLocale } from './copy';

const PLATFORMS: readonly LiveTrendsPlatform[] = ['instagram', 'facebook', 'tiktok'];
const PLATFORM_NAMES: Record<LiveTrendsPlatform, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
};

const nameOf = (item: LiveTrendItem) => (item.kind === 'hashtag' ? `#${item.label}` : item.label);

const formatPercent = (value: number, locale: TrendsLocale) =>
  `${value > 0 ? '+' : ''}${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value)}%`;

function defaultPlatform(item: LiveTrendItem): LiveTrendsPlatform {
  return PLATFORMS.find((platform) => platform === item.platform) ?? 'instagram';
}

/** The dialog the button opens: the cost first, then the one thing the button does. */
export function CreativeDialog({
  brandId,
  item,
  cost,
  onOpenChange,
}: {
  brandId: string;
  item: LiveTrendItem | null;
  cost: LiveTrendsCost;
  onOpenChange: (open: boolean) => void;
}) {
  const copy = useTrendsCopy();
  const request = useRequestCreative(brandId);
  const [chosen, setChosen] = useState<LiveTrendsPlatform | null>(null);
  const platform = chosen ?? (item ? defaultPlatform(item) : 'instagram');
  const sent = request.isSuccess;

  const refusal =
    request.error instanceof ApiError
      ? request.error.status === 404
        ? copy.trendGone
        : request.error.code === 'read_only' ||
            (request.error.payload && request.error.payload.error === 'read_only')
          ? copy.readOnly
          : request.error.message || copy.sendFailed
      : request.isError
        ? copy.sendFailed
        : null;

  const close = (open: boolean) => {
    if (!open) {
      request.reset();
      setChosen(null);
    }
    onOpenChange(open);
  };

  return (
    <Dialog onOpenChange={close} open={item !== null}>
      <DialogContent data-testid="trends-dialog">
        {item ? (
          <>
            <DialogHeader>
              <DialogTitle>{copy.dialogTitle(nameOf(item))}</DialogTitle>
              <DialogDescription>{copy.dialogDescription}</DialogDescription>
            </DialogHeader>

            <section aria-label={copy.costHeading} className="flex flex-col gap-1.5">
              <h3 className="font-medium text-sm">{copy.costHeading}</h3>
              <p
                className="rounded-md border border-border/60 bg-muted/40 p-3 text-sm"
                data-can-draft={cost.canDraft}
                data-testid="trends-cost"
              >
                {cost.summary}
              </p>
            </section>

            {sent ? (
              <div className="flex flex-col gap-1" data-testid="trends-sent" role="status">
                <p className="font-medium text-sm">{copy.sentTitle}</p>
                <p className="text-muted-foreground text-sm">{copy.sentBody}</p>
              </div>
            ) : (
              <fieldset className="flex flex-col gap-1.5">
                <legend className="font-medium text-sm">{copy.platform}</legend>
                <div className="flex flex-wrap gap-2">
                  {PLATFORMS.map((option) => (
                    <Button
                      aria-pressed={platform === option}
                      data-testid={`trends-platform-${option}`}
                      key={option}
                      onClick={() => setChosen(option)}
                      size="sm"
                      type="button"
                      variant={platform === option ? 'default' : 'outline'}
                    >
                      {PLATFORM_NAMES[option]}
                    </Button>
                  ))}
                </div>
              </fieldset>
            )}

            {refusal ? (
              <p className="text-destructive text-sm" data-testid="trends-refusal" role="alert">
                {refusal}
              </p>
            ) : null}

            <DialogFooter>
              {sent ? (
                <>
                  <Button onClick={() => close(false)} type="button" variant="outline">
                    {copy.close}
                  </Button>
                  <Button
                    data-testid="trends-open-inbox"
                    onClick={() => {
                      close(false);
                      openInbox();
                    }}
                    type="button"
                  >
                    {copy.openInbox}
                  </Button>
                </>
              ) : (
                <Button
                  data-testid="trends-send"
                  disabled={!cost.canDraft || request.isPending}
                  onClick={() => request.mutate({ brandId, trendKey: item.key, platform })}
                  type="button"
                >
                  {request.isPending ? copy.sending : cost.canDraft ? copy.send : copy.costBlocked}
                </Button>
              )}
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function TrendRow({
  item,
  onMake,
}: {
  item: LiveTrendItem;
  onMake: (item: LiveTrendItem) => void;
}) {
  const copy = useTrendsCopy();
  const locale = useTrendsLocale();
  const growing = item.growthPercent !== null && item.growthPercent > 0;
  const detail = item.relevance ?? item.description;
  return (
    <li
      className="flex flex-col gap-2 rounded-md border border-border/60 p-3 sm:flex-row sm:items-center"
      data-growing={growing}
      data-key={item.key}
      data-kind={item.kind}
      data-testid="trend-row"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 break-words font-medium text-sm">{nameOf(item)}</span>
          <Badge variant={growing ? 'default' : 'outline'}>{copy.kinds[item.kind]}</Badge>
          {item.platform ? (
            <span className="text-muted-foreground text-xs capitalize">{item.platform}</span>
          ) : null}
        </div>
        {detail ? <p className="line-clamp-2 text-muted-foreground text-xs">{detail}</p> : null}
        {item.postCount !== null ? (
          <p className="text-muted-foreground text-xs">{copy.posts(item.postCount)}</p>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <div className="flex flex-col items-end" data-testid="trend-figure">
          {item.kind === 'topic' ? (
            <>
              <span className="font-semibold text-sm tabular-nums">
                {item.confidence === null ? '—' : `${Math.round(item.confidence * 100)}%`}
              </span>
              <span className="text-muted-foreground text-xs">{copy.confidence}</span>
            </>
          ) : (
            <>
              <span
                className={cn(
                  'inline-flex items-center gap-1 font-semibold text-sm tabular-nums',
                  growing && 'text-emerald-600 dark:text-emerald-400',
                )}
              >
                {growing ? <ArrowUpRight className="size-3.5" /> : null}
                {item.growthPercent === null
                  ? copy.notMeasured
                  : formatPercent(item.growthPercent, locale)}
              </span>
              <span className="text-muted-foreground text-xs">{copy.growth}</span>
            </>
          )}
        </div>
        {item.sampleUrl ? (
          <a
            aria-label={`${copy.open} ${nameOf(item)}`}
            className="text-muted-foreground hover:text-foreground"
            href={item.sampleUrl}
            rel="noreferrer"
            target="_blank"
          >
            <ExternalLink className="size-4" />
          </a>
        ) : null}
        <Button
          aria-label={copy.makeCreativeFor(nameOf(item))}
          data-testid="trend-make-creative"
          onClick={() => onMake(item)}
          size="sm"
          variant="outline"
        >
          <Sparkles className="size-4" />
          <span className="max-sm:sr-only">{copy.makeCreative}</span>
        </Button>
      </div>
    </li>
  );
}

/** The radar for a response already in hand (the sheet reads it; tests pass a fixture). */
export function TrendsRadarView({
  brandId,
  radar,
}: {
  brandId: string;
  radar: LiveTrendsRadarResponse;
}) {
  const copy = useTrendsCopy();
  const [making, setMaking] = useState<LiveTrendItem | null>(null);
  const notes = [
    radar.sources.signals.count === 0 && radar.sources.signals.reason
      ? { label: copy.signalsNote, text: radar.sources.signals.reason }
      : null,
    radar.sources.report.reason
      ? { label: copy.reportNote, text: radar.sources.report.reason }
      : null,
  ].filter((note): note is { label: string; text: string } => note !== null);

  return (
    <div className="flex flex-col gap-3" data-testid="trends-radar" data-status={radar.status}>
      {radar.status === 'empty' ? (
        <div
          className="flex flex-col items-center gap-2 py-8 text-center"
          data-testid="trends-empty"
        >
          <TrendingUp className="size-6 text-muted-foreground" />
          <p className="font-medium text-sm">{copy.emptyTitle}</p>
          <p className="max-w-prose text-muted-foreground text-sm">{radar.reason}</p>
        </div>
      ) : (
        <>
          <ul className="flex flex-col gap-2" data-testid="trends-rows">
            {radar.items.map((item) => (
              <TrendRow item={item} key={item.key} onMake={setMaking} />
            ))}
          </ul>
          {radar.more > 0 ? (
            <p className="text-muted-foreground text-xs">{copy.more(radar.more)}</p>
          ) : null}
          {notes.length > 0 ? (
            <ul className="flex flex-col gap-1" data-testid="trends-notes">
              {notes.map((note) => (
                <li className="text-muted-foreground text-xs" key={note.label}>
                  <span className="font-medium">{note.label}:</span> {note.text}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
      <CreativeDialog
        brandId={brandId}
        cost={radar.cost}
        item={making}
        onOpenChange={(open) => {
          if (!open) setMaking(null);
        }}
      />
    </div>
  );
}

/** Reads the radar for a brand and draws its honest states. */
export function TrendsRadar({ brandId, enabled = true }: { brandId: string; enabled?: boolean }) {
  const copy = useTrendsCopy();
  const locale = useTrendsLocale();
  const radar = useTrendsRadar(brandId, locale, enabled);

  if (radar.isError) {
    const notEnabled = radar.error instanceof ApiError && radar.error.status === 403;
    return (
      <div className="flex flex-col items-center gap-3 py-8 text-center" data-testid="trends-error">
        <p className="text-muted-foreground text-sm">
          {notEnabled ? copy.notEnabled : copy.failed}
        </p>
        {notEnabled ? null : (
          <Button onClick={() => radar.refetch()} size="sm" variant="outline">
            {copy.retry}
          </Button>
        )}
      </div>
    );
  }
  if (!radar.data) {
    return (
      <div
        aria-busy="true"
        aria-label={copy.loading}
        className="flex flex-col gap-2"
        data-testid="trends-loading"
        role="status"
      >
        {[0, 1, 2, 3].map((slot) => (
          <Skeleton className="h-16 w-full" key={slot} />
        ))}
      </div>
    );
  }
  return <TrendsRadarView brandId={brandId} radar={radar.data} />;
}
