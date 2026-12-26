'use client';

// The read-only Planner week support sees through admin-view-as. It renders text, dates,
// platform, status and images, and deliberately has no control that could change a draft.

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ImageOff, Video } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import type { ViewAsDraft, ViewAsMedia, ViewAsWeek } from './viewAsClient';

function dayLabel(ymd: string, locale: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function timeLabel(iso: string | null, timeZone: string, locale: string): string | null {
  if (!iso) return null;
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone }).format(
    new Date(iso),
  );
}

function MediaTile({ media, index }: { media: ViewAsMedia; index: number }) {
  const t = useTranslations('admin');
  const [failed, setFailed] = useState(false);
  if (media.missing || !media.url || failed) {
    return (
      <div
        className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed border-destructive/50 bg-muted/60 p-1 text-center text-[10px] text-destructive"
        data-testid="view-as-media-missing"
      >
        <ImageOff className="size-4" aria-hidden />
        {t('viewAs.mediaMissing')}
      </div>
    );
  }
  if (media.external) {
    // Customer-controlled URL: loading it inline would report the admin's browser to that host.
    let host = media.url;
    try {
      host = new URL(media.url).hostname;
    } catch {
      host = media.url;
    }
    return (
      <a
        href={media.url}
        target="_blank"
        rel="noreferrer noopener"
        referrerPolicy="no-referrer"
        className="flex aspect-square w-full items-center justify-center break-all rounded-md border bg-muted/60 p-1 text-center text-[10px] text-muted-foreground underline"
        data-testid="view-as-media-external"
      >
        {t('viewAs.externalMedia', { host })}
      </a>
    );
  }
  if (media.kind === 'video') {
    return (
      <a
        href={media.url}
        target="_blank"
        rel="noreferrer noopener"
        className="flex aspect-square w-full items-center justify-center gap-1 rounded-md border bg-muted/60 text-xs text-muted-foreground"
      >
        <Video className="size-4" aria-hidden />
        {t('viewAs.video')}
      </a>
    );
  }
  return (
    <a href={media.url} target="_blank" rel="noreferrer noopener" className="block">
      {/* Signed storage URLs on arbitrary hosts: next/image would need every host allow-listed. */}
      {/* biome-ignore lint/performance/noImgElement: short-lived signed URL, see above. */}
      <img
        src={media.url}
        alt={t('viewAs.imageAlt', { index: index + 1 })}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="aspect-square w-full rounded-md border object-cover"
        onError={() => setFailed(true)}
      />
    </a>
  );
}

function DraftCard({ draft, timeZone }: { draft: ViewAsDraft; timeZone: string }) {
  const t = useTranslations('admin');
  const locale = useLocale();
  const time = timeLabel(draft.scheduledAt, timeZone, locale);
  return (
    <article
      className="space-y-2 rounded-lg border bg-card p-2 text-xs"
      data-testid="view-as-draft"
      aria-label={draft.title ?? t('viewAs.untitled')}
    >
      <div className="flex flex-wrap items-center gap-1">
        <Badge variant="outline">{draft.platform ?? t('viewAs.platformUnknown')}</Badge>
        <Badge variant="secondary">{t('viewAs.status', { status: draft.status })}</Badge>
        {time ? <span className="text-muted-foreground">{time}</span> : null}
      </div>
      <p className="font-medium text-foreground">{draft.title ?? t('viewAs.untitled')}</p>
      {draft.media.length > 0 ? (
        <div className="grid grid-cols-2 gap-1">
          {draft.media.map((media, index) => (
            <MediaTile key={`${draft.id}:${index}`} media={media} index={index} />
          ))}
        </div>
      ) : null}
      <p className="whitespace-pre-wrap break-words text-muted-foreground">
        {draft.caption || t('viewAs.noCaption')}
      </p>
      {draft.hashtags.length > 0 ? (
        <p className="break-words text-muted-foreground">{draft.hashtags.join(' ')}</p>
      ) : null}
    </article>
  );
}

export function ViewAsWeekGrid({ week }: { week: ViewAsWeek }) {
  const t = useTranslations('admin');
  const locale = useLocale();
  const byDay = new Map<string, ViewAsDraft[]>(week.week.days.map((day) => [day, []]));
  const unscheduled: ViewAsDraft[] = [];
  for (const draft of week.drafts) {
    const bucket = draft.day ? byDay.get(draft.day) : undefined;
    if (bucket) bucket.push(draft);
    else if (!draft.day) unscheduled.push(draft);
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-2 md:grid-cols-7" data-testid="view-as-week">
        {week.week.days.map((day) => {
          const drafts = byDay.get(day) ?? [];
          return (
            <section key={day} className="min-w-0 space-y-2 rounded-lg bg-muted/30 p-2">
              <h3 className="flex items-baseline justify-between text-xs font-semibold">
                <span>{dayLabel(day, locale)}</span>
                <span className="font-normal text-muted-foreground">
                  {t('viewAs.draftCount', { count: drafts.length })}
                </span>
              </h3>
              {drafts.map((draft) => (
                <DraftCard key={draft.id} draft={draft} timeZone={week.brand.timeZone} />
              ))}
            </section>
          );
        })}
      </div>
      {week.drafts.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('viewAs.empty')}</p>
      ) : null}
      {unscheduled.length > 0 ? (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">
            {t('viewAs.unscheduled')} · {t('viewAs.draftCount', { count: unscheduled.length })}
          </h3>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {unscheduled.map((draft) => (
              <DraftCard key={draft.id} draft={draft} timeZone={week.brand.timeZone} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
