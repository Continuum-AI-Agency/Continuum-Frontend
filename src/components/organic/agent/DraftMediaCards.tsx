'use client';

import type {
  DraftMediaProgress,
  DraftMediaProgressItem,
  DraftMediaQuote,
  DraftMediaSkippedItem,
  MediaCostPlan,
} from '@continuum/contracts';
import { Check, CircleAlert, ImageIcon, Loader2, TriangleAlert, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId } from 'react';
import {
  AgentButton,
  AgentDecisionCard,
  AgentReceipt,
  PlatformTag,
} from '@/components/shared/agent-cards/agentCardKit';
import { MediaCostPlanList } from '@/components/shared/agent-cards/MediaCostPlanList';
import { CardContent, CardFooter } from '@/components/ui/card';
import type { UiLocale } from '@/i18n/config';
import { formatDecimal } from '@/lib/format/decimal';

const usd = (value: number, locale: UiLocale) => `$${formatDecimal(value, 2, locale)}`;

const SKIP_KEYS = {
  not_found: 'skipNotFound',
  published: 'skipPublished',
  video: 'skipVideo',
  too_many_scenes: 'skipTooManyScenes',
  exact_brand: 'skipExactBrand',
  already_has_media: 'skipAlreadyHasMedia',
  user_supplied: 'skipUserSupplied',
  in_progress: 'skipInProgress',
  no_copy_yet: 'skipNoCopyYet',
} as const satisfies Record<DraftMediaSkippedItem['reason'], string>;

const STATE_KEYS = {
  queued: 'stateQueued',
  previewing: 'statePreviewing',
  generating: 'stateGenerating',
  ready: 'stateReady',
  submitted: 'stateSubmitted',
  preview_ready: 'statePreviewReady',
  failed: 'stateFailed',
} as const satisfies Record<DraftMediaProgressItem['state'], string>;

/**
 * The one approval generate_draft_media asks for: which drafts get images, how many each, and
 * what that costs per draft and in all. The card IS the gate for the spend; a typed "yes" never
 * is. Without a readable quote, or with nothing on it to make, it fails closed: only Deny.
 */
export function DraftMediaApprovalCard({
  quote,
  costPlan = null,
  onApproveAction,
  onDenyAction,
  disabled,
}: {
  quote: DraftMediaQuote | null;
  costPlan?: MediaCostPlan | null;
  onApproveAction: () => void;
  onDenyAction: () => void;
  disabled?: boolean;
}) {
  const uiText = useTranslations('organic.chatMedia');
  const uiLocale = useLocale();
  const titleId = useId();
  const includesVideo = quote?.items.some(
    (item) => item.format === 'video' || item.format === 'video_preview',
  );
  const payable = quote !== null && quote.items.length > 0;
  const plan = costPlan ?? quote?.costPlan ?? null;
  return (
    <AgentDecisionCard
      data-slot="draft-media-approval"
      data-quote={quote ? 'readable' : 'unreadable'}
      role="group"
      aria-labelledby={titleId}
      className="mt-0 w-[300px] max-w-full shrink-0 self-start"
    >
      <CardContent className="space-y-2.5 px-3.5 pt-3.5 pb-2 tabular-nums">
        {quote ? (
          <>
            <p id={titleId} className="text-sm font-medium text-foreground">
              {uiText(includesVideo ? 'mediaTitle' : 'approveTitle', { count: quote.items.length })}
            </p>
            {quote.items.length > 0 ? (
              <ul className="space-y-1.5" data-field="items">
                {quote.items.map((item) => (
                  <li
                    key={item.draftId}
                    data-draft-id={item.draftId}
                    className="flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-foreground">{item.label ?? uiText('untitled')}</p>
                      <p className="flex items-center gap-1 text-2xs text-muted-foreground">
                        {item.platform ? <PlatformTag platform={item.platform} /> : null}
                        <span>
                          {item.format === 'video'
                            ? uiText('videoScenes', { count: item.scenes ?? 0 })
                            : item.format === 'video_preview'
                              ? uiText('storyboardOnly')
                              : item.format === 'carousel'
                                ? uiText('carouselImages', { count: item.images })
                                : uiText('singleImage')}
                        </span>
                        {item.needsPreview && item.format !== 'video_preview' ? (
                          <span>· {uiText('previewFirst')}</span>
                        ) : null}
                      </p>
                    </div>
                    <span data-field="item-cap-usd" className="shrink-0 text-foreground">
                      {usd(item.billedCapUsd, uiLocale)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">{uiText('nothingToMake')}</p>
            )}
            {payable ? (
              <div className="flex items-baseline justify-between border-t border-border/50 pt-2 text-sm">
                <span className="text-muted-foreground">{uiText('totalAtMost')}</span>
                <span data-field="total-cap-usd" className="font-medium text-foreground">
                  {usd(quote.costPlan.billedCapUsd, uiLocale)}
                  <span className="ml-1 text-2xs font-normal text-muted-foreground">
                    {uiText('credits', { credits: quote.totalBilledCapCredits })}
                  </span>
                </span>
              </div>
            ) : null}
            {payable && plan ? <MediaCostPlanList plan={plan} /> : null}
            {quote.skipped.length > 0 ? (
              <div data-field="skipped" className="space-y-0.5">
                <p className="text-2xs font-medium text-muted-foreground">
                  {uiText('skippedTitle')}
                </p>
                {quote.skipped.map((item) => (
                  <p key={item.draftId} className="text-2xs text-muted-foreground">
                    {item.label ?? uiText('untitled')}: {uiText(SKIP_KEYS[item.reason])}
                  </p>
                ))}
              </div>
            ) : null}
            {payable ? (
              <p className="text-2xs text-muted-foreground">{uiText('nothingSpentYet')}</p>
            ) : null}
          </>
        ) : (
          <p
            id={titleId}
            className="flex gap-1.5 text-xs leading-relaxed text-amber-700 dark:text-amber-300"
          >
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{uiText('unreadableQuote')}</span>
          </p>
        )}
      </CardContent>
      <CardFooter className="mt-auto flex items-center justify-end gap-1 border-t border-border/50 px-3 py-2">
        <AgentButton
          variant="ghost"
          disabled={disabled}
          onClick={onDenyAction}
          className="h-7 min-h-0 gap-1 px-2.5 text-xs"
        >
          <X className="h-3 w-3" />
          {uiText('deny')}
        </AgentButton>
        {payable ? (
          <AgentButton
            variant="primary"
            disabled={disabled}
            onClick={onApproveAction}
            className="h-7 min-h-0 gap-1 px-2.5 text-xs"
          >
            <Check className="h-3 w-3" />
            {uiText(includesVideo ? 'approveMedia' : 'approve')}
            <span className="sr-only">
              {uiText(includesVideo ? 'mediaDescription' : 'approveDescription', {
                count: quote.items.length,
                amount: usd(quote.costPlan.billedCapUsd, uiLocale),
              })}
            </span>
          </AgentButton>
        ) : null}
      </CardFooter>
    </AgentDecisionCard>
  );
}

function StateIcon({ state }: { state: DraftMediaProgressItem['state'] }) {
  if (state === 'ready' || state === 'preview_ready')
    return <Check className="size-3.5 text-emerald-600" aria-hidden="true" />;
  if (state === 'failed')
    return <CircleAlert className="size-3.5 text-amber-600" aria-hidden="true" />;
  if (state === 'queued')
    return <ImageIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />;
  return <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-hidden="true" />;
}

/** Live progress of an approved generate_draft_media run: each draft's state, in place. */
export function DraftMediaProgressCard({
  progress,
  onOpenDraft,
}: {
  progress: DraftMediaProgress;
  onOpenDraft: (draftId: string) => void;
}) {
  const uiText = useTranslations('organic.chatMedia');
  const includesVideo = progress.items.some(
    (item) => item.format === 'video' || item.format === 'video_preview',
  );
  const ready = progress.items.filter((item) => item.state === 'ready').length;
  return (
    <AgentReceipt
      data-slot="draft-media-progress"
      data-done={progress.done ? 'true' : 'false'}
      className="mt-0 w-[300px] max-w-full shrink-0 self-start"
    >
      <CardContent className="space-y-2 px-3.5 py-3 tabular-nums">
        <p className="text-sm font-medium text-foreground">
          {includesVideo
            ? uiText(progress.done ? 'mediaStatus' : 'mediaProgress')
            : progress.done
              ? uiText('progressDone', { ready, total: progress.items.length })
              : uiText('progressTitle', { count: progress.items.length })}
        </p>
        <ul className="space-y-1" aria-live="polite">
          {progress.items.map((item) => (
            <li
              key={item.draftId}
              data-draft-id={item.draftId}
              data-state={item.state}
              className="flex items-center gap-2 text-xs"
            >
              <StateIcon state={item.state} />
              <span className="min-w-0 flex-1 truncate text-foreground">
                {item.label ?? uiText('untitled')}
              </span>
              {item.state === 'preview_ready' ? (
                <span className="text-2xs">{uiText('statePreviewReady')}</span>
              ) : null}
              {item.state === 'ready' || item.state === 'preview_ready' ? (
                <button
                  type="button"
                  onClick={() => onOpenDraft(item.draftId)}
                  className="shrink-0 text-2xs text-primary underline-offset-2 hover:underline"
                >
                  {uiText('openDraft')}
                </button>
              ) : (
                <span className="shrink-0 text-2xs text-muted-foreground">
                  {uiText(STATE_KEYS[item.state])}
                </span>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </AgentReceipt>
  );
}
