'use client';

/**
 * What the preview says about a post that did not go out, or cannot yet:
 *
 *   UnconfirmedDeliveryCheck  o2: open the account, then «Ya salió» or «Publicar de nuevo».
 *   FormatChoiceNotice        o5: a video-only post picks Reel or another file.
 *   AspectRatioNotice         o6: an Instagram image outside 4:5 to 1.91:1 is changed by hand.
 *   PreviewFailureNotice      any other failure: what happened and its one action.
 */
import type {
  DeliveryCheckAnswer,
  InstagramAspectIssue,
  PublishFormatChoice,
} from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowUpRight, Check } from '@/components/icons';
import { Button } from '@/components/ui/button';
import type { CalendarDestination } from '@/lib/organic/calendarDestinations';
import type { DeliveryCheckErrorKey } from '@/lib/organic/deliveryCheck';
import {
  PLANNER_FAILURE_TONE_LABEL,
  type PlannerFailure,
  plannerFailureCopy,
  storedReasonFor,
} from '@/lib/organic/plannerFailure';
import { cn } from '@/lib/utils';
import { FailureActionButton } from './FailureActionButton';

const AMBER_BOX =
  'rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-amber-900 dark:text-amber-100';
const RED_BOX =
  'rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-destructive';

export function UnconfirmedDeliveryCheck({
  platformLabel,
  accountUrl,
  openedAt,
  checking,
  errorKey,
  onOpenAccount,
  onAnswer,
}: {
  platformLabel: string;
  accountUrl: string | null;
  openedAt: Date | null;
  checking: DeliveryCheckAnswer | null;
  errorKey: DeliveryCheckErrorKey | null;
  onOpenAccount: (url: string) => void;
  onAnswer: (answer: DeliveryCheckAnswer) => void;
}) {
  const uiText = useTranslations('organic');
  const locale = useLocale();
  const openButton = accountUrl ? (
    <Button
      type="button"
      size="sm"
      variant="outline"
      data-delivery-check="open-account"
      className="h-7 gap-1 border-amber-500/50 bg-background/60 text-xs"
      onClick={() => onOpenAccount(accountUrl)}
    >
      {uiText('plannerFailureActionCheckAccount')}
      <ArrowUpRight aria-hidden className="size-3" />
    </Button>
  ) : null;

  return (
    <div data-delivery-check="" role="status" className={cn(AMBER_BOX, 'space-y-2')}>
      <div className="space-y-0.5">
        <p className="text-sm font-semibold">{uiText('deliveryUnconfirmedLabel')}</p>
        <p className="text-xs">{uiText('deliveryCheckBody', { platform: platformLabel })}</p>
      </div>
      {openedAt ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1 text-xs font-medium">
              <Check aria-hidden className="size-3.5" />
              {uiText('deliveryCheckOpenedAt', {
                platform: platformLabel,
                time: new Intl.DateTimeFormat(locale, {
                  hour: 'numeric',
                  minute: '2-digit',
                }).format(openedAt),
              })}
            </p>
            {openButton}
          </div>
          <p className="text-sm font-medium">{uiText('deliveryCheckQuestion')}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              data-delivery-check="published"
              disabled={checking !== null}
              onClick={() => onAnswer('published')}
            >
              {checking === 'published'
                ? uiText('deliveryCheckChecking')
                : uiText('deliveryCheckYes')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-delivery-check="not_published"
              disabled={checking !== null}
              className="border-destructive/60 text-destructive hover:bg-destructive/10"
              onClick={() => onAnswer('not_published')}
            >
              {checking === 'not_published'
                ? uiText('deliveryCheckChecking')
                : uiText('deliveryCheckPublishAgain')}
            </Button>
          </div>
          <p className="text-xs">{uiText('deliveryCheckDuplicateWarning')}</p>
          <p className="text-2xs opacity-80">{uiText('deliveryCheckFootnote')}</p>
        </>
      ) : (
        openButton
      )}
      {errorKey ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {uiText(errorKey, { platform: platformLabel })}
        </p>
      ) : null}
    </div>
  );
}

export function FormatChoiceNotice({
  choice,
  choosing,
  failed,
  onPublishAsReel,
  onReplaceMedia,
}: {
  choice: PublishFormatChoice;
  choosing: string | null;
  failed: boolean;
  onPublishAsReel: () => void;
  onReplaceMedia: () => void;
}) {
  const uiText = useTranslations('organic');
  const reel = choice.options.includes('publish_as_reel');
  return (
    <div data-format-choice="" className={cn(AMBER_BOX, 'space-y-2')}>
      <div className="space-y-0.5">
        <p className="text-sm font-semibold">{uiText('formatChoiceTitle')}</p>
        <p className="text-xs">{uiText('formatChoiceBody')}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {reel ? (
          <Button
            type="button"
            size="sm"
            data-format-choice-option="publish_as_reel"
            disabled={choosing !== null}
            onClick={onPublishAsReel}
          >
            {choosing === 'publish_as_reel' ? uiText('saving_23e3929') : uiText('formatChoiceReel')}
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-format-choice-option="replace_media"
          disabled={choosing !== null}
          className="border-amber-500/50 bg-background/60"
          onClick={onReplaceMedia}
        >
          {uiText('formatChoiceReplace')}
        </Button>
      </div>
      <p className="text-2xs opacity-80">
        {reel ? uiText('formatChoiceFootnote') : uiText('formatChoiceFootnoteNoReel')}
        {failed ? ` ${uiText('formatChoiceApproveAgain')}` : ''}
      </p>
    </div>
  );
}

/** The proportions Instagram's feed takes, drawn beside the image's own. */
function AspectDiagram({ issue }: { issue: InstagramAspectIssue }) {
  const uiText = useTranslations('organic');
  const frames = [
    { label: '4:5', w: 32, h: 40 },
    { label: '1:1', w: 36, h: 36 },
    { label: '1.91:1', w: 48, h: 25 },
  ];
  const scale = 44 / Math.max(issue.width, issue.height);
  return (
    <div className="flex items-end gap-4" aria-hidden>
      <div className="space-y-1">
        <div className="flex items-end gap-2">
          {frames.map((frame) => (
            <div key={frame.label} className="flex flex-col items-center gap-0.5">
              <span
                className="block rounded-sm border border-emerald-600/60 bg-emerald-500/15"
                style={{ width: frame.w, height: frame.h }}
              />
              <span className="text-2xs">{frame.label}</span>
            </div>
          ))}
        </div>
        <p className="text-2xs opacity-80">{uiText('aspectAccepted')}</p>
      </div>
      <div className="flex flex-col items-center gap-0.5">
        <span
          className="block rounded-sm border border-destructive/60 bg-destructive/15"
          style={{ width: issue.width * scale, height: issue.height * scale }}
        />
        <span className="text-2xs">{uiText('aspectYours', { ratio: issue.ratio })}</span>
      </div>
    </div>
  );
}

export function AspectRatioNotice({
  issue,
  onReplaceImage,
}: {
  issue: InstagramAspectIssue;
  onReplaceImage: () => void;
}) {
  const uiText = useTranslations('organic');
  return (
    <div data-aspect-notice="" className={cn(AMBER_BOX, 'space-y-2')}>
      <div className="space-y-0.5">
        <p className="text-sm font-semibold">{uiText('aspectTitle')}</p>
        <p className="text-xs">
          {uiText('aspectBody', {
            ratio: issue.ratio,
            width: issue.width,
            height: issue.height,
            min: issue.min,
            max: issue.max,
          })}
        </p>
      </div>
      <AspectDiagram issue={issue} />
      <Button
        type="button"
        size="sm"
        variant="outline"
        data-aspect-notice-action=""
        className="border-amber-500/50 bg-background/60"
        onClick={onReplaceImage}
      >
        {uiText('plannerFailureActionReplaceMedia')}
      </Button>
      <p className="text-2xs opacity-80">{uiText('aspectNoAutoCrop')}</p>
    </div>
  );
}

export function PreviewFailureNotice({
  draft,
  failure,
}: {
  draft: CalendarDestination;
  failure: PlannerFailure;
}) {
  const uiText = useTranslations('organic');
  const locale = useLocale();
  const [reasonKey, nextKey] = plannerFailureCopy(failure.kind);
  const stored = storedReasonFor(failure, locale);
  return (
    <div
      data-preview-failure={failure.kind}
      className={cn(failure.tone === 'error' ? RED_BOX : AMBER_BOX, 'space-y-1.5')}
    >
      <p className="text-2xs font-semibold uppercase tracking-wide">
        {uiText(PLANNER_FAILURE_TONE_LABEL[failure.tone])}
      </p>
      <p className="text-sm font-medium">{stored ?? uiText(reasonKey)}</p>
      {stored ? null : <p className="text-xs opacity-90">{uiText(nextKey)}</p>}
      <FailureActionButton draft={draft} failure={failure} variant="button" />
    </div>
  );
}
