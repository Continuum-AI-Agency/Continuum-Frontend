'use client';

/**
 * The one action a post that did not go out offers. `chip` and `card` sit inside the calendar
 * card, itself a <button>, so they are a span with the button role; `button` is a real button
 * (hover card, preview). A platform whose expired connection has its own banner above the
 * calendar says «Aviso arriba» on its cards instead of repeating the reconnect.
 */
import { useLocale, useTranslations } from 'next-intl';
import type * as React from 'react';
import { Button } from '@/components/ui/button';
import type { CalendarDestination } from '@/lib/organic/calendarDestinations';
import {
  PLANNER_FAILURE_ACTION_LABEL,
  type PlannerFailure,
  plannerFailureCopy,
  storedReasonFor,
} from '@/lib/organic/plannerFailure';
import { cn } from '@/lib/utils';
import { FAILURE_ACTION_HREF, usePlannerFailureActions } from './PlannerFailureActions';
import { platformName } from './RescheduleFailedPanel';

const TONE_CLASS = {
  error: 'border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20',
  quiet:
    'border-amber-500/40 bg-amber-500/10 text-amber-800 hover:bg-amber-500/20 dark:text-amber-200',
  banner: 'border-border/70 bg-muted/40 text-muted-foreground hover:bg-muted',
} as const;

/**
 * What happened, in one or two sentences: the Backend's own when it wrote one in the reader's
 * language, else the catalog's reason and next step. A missing decision says only its reason;
 * its button is the next step.
 */
export function useFailureReason(failure: PlannerFailure | null): string | null {
  const uiText = useTranslations('organic');
  const uiLocale = useLocale();
  if (!failure) return null;
  const stored = storedReasonFor(failure, uiLocale);
  if (stored) return stored;
  const [reason, next] = plannerFailureCopy(failure.kind);
  if (failure.tone === 'prepublish') return uiText(reason);
  return `${uiText(reason)}. ${uiText(next)}`;
}

export function useFailureActionLabel(failure: PlannerFailure): {
  label: string | null;
  fromBanner: boolean;
} {
  const uiText = useTranslations('organic');
  const actions = usePlannerFailureActions();
  if (!failure.action) return { label: null, fromBanner: false };
  const fromBanner =
    failure.action === 'reconnect' && !!actions?.bannerPlatforms.has(failure.platform);
  if (fromBanner) return { label: uiText('plannerFailureSeeBanner'), fromBanner };
  return {
    label: uiText(PLANNER_FAILURE_ACTION_LABEL[failure.action], {
      platform: platformName(failure.platform),
    }),
    fromBanner,
  };
}

export function FailureActionButton({
  draft,
  failure,
  variant,
  onFallback,
  className,
}: {
  draft: CalendarDestination;
  failure: PlannerFailure;
  variant: 'chip' | 'card' | 'button';
  /** Outside the planner (no provider): what a click does instead, usually opening the post. */
  onFallback?: () => void;
  className?: string;
}) {
  const actions = usePlannerFailureActions();
  const { label, fromBanner } = useFailureActionLabel(failure);
  if (!label) return null;
  const tone = fromBanner ? 'banner' : failure.tone === 'error' ? 'error' : 'quiet';

  const activate = (target: Element) => {
    if (fromBanner) {
      document
        .querySelector<HTMLElement>(
          `[data-reconnect-banner="${failure.platform}"] a, [data-reconnect-banner="${failure.platform}"] button`,
        )
        ?.focus();
      return;
    }
    if (actions) {
      actions.run(draft, failure, target.closest('[data-draft-card]') ?? target);
      return;
    }
    const href = failure.action ? FAILURE_ACTION_HREF[failure.action] : undefined;
    if (href) window.location.assign(href);
    else onFallback?.();
  };

  if (variant === 'button') {
    return (
      <Button
        type="button"
        size="sm"
        variant={failure.tone === 'error' && !fromBanner ? 'destructive' : 'outline'}
        data-failure-action={failure.action}
        className={cn(
          'h-7 text-xs',
          failure.tone !== 'error' &&
            !fromBanner &&
            'border-amber-500/50 text-amber-800 hover:bg-amber-500/10 dark:text-amber-200',
          className,
        )}
        onClick={(event) => {
          event.stopPropagation();
          activate(event.currentTarget);
        }}
      >
        {label}
      </Button>
    );
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLSpanElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      activate(event.currentTarget);
    }
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: nested inside the card's own <button>; a real <button> here is invalid HTML nesting
    <span
      role="button"
      tabIndex={0}
      data-failure-action={failure.action}
      className={cn(
        'inline-flex min-w-0 max-w-full items-center overflow-hidden rounded border font-medium transition-colors',
        variant === 'chip' ? 'px-1.5 py-0.5 text-2xs' : 'px-2 py-1 text-xs',
        TONE_CLASS[tone],
        className,
      )}
      onClick={(event) => {
        event.stopPropagation();
        activate(event.currentTarget);
      }}
      onKeyDown={onKeyDown}
    >
      <span className="min-w-0 truncate">{label}</span>
    </span>
  );
}
