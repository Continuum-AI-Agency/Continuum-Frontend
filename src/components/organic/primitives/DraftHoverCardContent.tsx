'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { CalendarDestination } from '@/lib/organic/calendarDestinations';
import { PLANNER_FAILURE_TONE_LABEL, readCardFailure } from '@/lib/organic/plannerFailure';
import { postPlatformLabel } from '@/lib/organic/postPlatforms';
import { readPublishDelivery } from '@/lib/organic/publishFailure';
import { organicPublishFormatLabel } from '@/lib/organic/publishPresentation';
import { formatWallClockLabel } from './calendar-utils';
import { DraftCardMedia, resolveDraftMedia } from './DraftCardMedia';
import { draftStatusPresentation } from './draft-card-styles';
import { FailureActionButton, useFailureReason } from './FailureActionButton';
import { PublishFailureNotice } from './PublishFailureNotice';

export function DraftHoverCardContent({ draft }: { draft: CalendarDestination }) {
  const uiText = useTranslations('organic');
  const uiLocale = useLocale();
  const hasCaption = (draft.captionPreview ?? '').trim().length > 0;
  const title = draft.creativeIdea || draft.title;
  // Delivery feedback rides with the draft on hover and keyboard focus alike: the same reason
  // and next step the card and the preview show, never the platform's own message.
  const delivery = readPublishDelivery(draft);
  // A publish that did not go out carries its one action here too (o1).
  const failure = readCardFailure(draft);
  const failureReason = useFailureReason(failure);
  const hasMedia =
    resolveDraftMedia(draft) !== null ||
    (draft.publishingAssets ?? []).some((asset) => Boolean(asset.storagePath));

  return (
    // The planner is a working surface. Hover supplies a visual identifier and a short
    // reminder of the copy; selecting the draft remains the route to editing or publishing.
    <div
      data-testid="planner-draft-hover-preview"
      className="max-h-[calc(100dvh-2rem)] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border bg-popover text-popover-foreground shadow-xl"
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium">
        <span
          className={
            delivery.state === 'unconfirmed'
              ? 'text-amber-700 dark:text-amber-300'
              : 'text-foreground'
          }
        >
          {delivery.state === 'unconfirmed'
            ? uiText('deliveryUnconfirmedLabel')
            : draftStatusPresentation(draft.status, uiText, draft.publishPause).label}
        </span>
        <span className="truncate text-muted-foreground">
          {draft.platforms.map(postPlatformLabel).join(', ') || uiText('unassigned_14d33bd')}
        </span>
      </div>
      {hasMedia && (
        <div className="h-56 max-h-[40dvh] overflow-hidden bg-muted [&_img]:object-contain">
          <DraftCardMedia
            draft={draft}
            aspectClass="h-full"
            className="w-full rounded-none"
            sizes="288px"
          />
        </div>
      )}

      <div className="flex flex-col gap-2 px-3.5 py-3">
        <p className="line-clamp-2 text-sm font-semibold leading-snug text-foreground">{title}</p>
        <p className="line-clamp-3 text-sm leading-snug text-muted-foreground">
          {hasCaption ? draft.captionPreview : uiText('no_caption_yet_498a486')}
        </p>
        <p className="text-xs font-medium text-muted-foreground">
          {organicPublishFormatLabel(draft.format, uiText)} · {draft.dateLabel} ·{' '}
          {formatWallClockLabel(draft.timeLabel, uiLocale)}
        </p>
        {failure ? (
          <div
            data-testid="planner-draft-hover-publish-failure"
            data-hover-failure={failure.kind}
            className={
              failure.tone === 'error'
                ? 'space-y-1.5 rounded border border-destructive/30 bg-destructive/10 px-2 py-1.5 text-destructive'
                : 'space-y-1.5 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-amber-800 dark:text-amber-200'
            }
          >
            <p className="text-2xs font-semibold uppercase tracking-wide">
              {uiText(PLANNER_FAILURE_TONE_LABEL[failure.tone])}
            </p>
            <p className="text-xs">{failureReason}</p>
            <FailureActionButton draft={draft} failure={failure} variant="button" />
          </div>
        ) : delivery.state === 'failed' && !draft.generationError ? (
          <div
            data-testid="planner-draft-hover-publish-failure"
            className="rounded border border-destructive/30 bg-destructive/10 px-2 py-1.5"
          >
            <PublishFailureNotice reason={delivery.reason} platform={draft.platforms[0]} compact />
          </div>
        ) : null}
        {delivery.state === 'unconfirmed' ? (
          <p className="text-xs text-muted-foreground">
            {uiText('deliveryUnconfirmedNext', {
              platform: postPlatformLabel(draft.platforms[0] ?? ''),
            })}
          </p>
        ) : null}
        <p className="border-t border-border/60 pt-2 text-xs text-muted-foreground">
          {uiText('click_to_review_1342c84')}
        </p>
      </div>
    </div>
  );
}
