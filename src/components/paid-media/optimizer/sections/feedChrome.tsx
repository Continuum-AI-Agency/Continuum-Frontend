'use client';

import type { useTranslations as ScaleTranslationHook } from 'next-intl';
import { useLocale } from 'next-intl';
import type { UiLocale } from '@/i18n/config';

type ScaleCopy = ReturnType<typeof ScaleTranslationHook<'scale'>>;

import { useTranslations } from 'next-intl';

// The chrome both optimizer feeds share — the ACTION feed (what we did to the ad account)
// and the SERVER LOG (what the machine did). They render different rows from different RPCs;
// what they have in common is how a feed behaves: relative timestamps, a portfolio narrowing
// of what has loaded, a copyable platform receipt, and an honest "load more" that appears only
// when the RPC's own cursor says there IS more.

import { CheckIcon, CopyIcon, TriangleAlertIcon } from 'lucide-react';
import { useCopyFeedback } from '@/components/arc/lib/use-copy-feedback';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { ALL_PORTFOLIOS } from './logFilters';
import { type AdPlatform, PLATFORM_NAMES } from './platforms/platformTabsModel';

const SKELETON_KEYS = ['s1', 's2', 's3', 's4', 's5', 's6'];

export function FeedSkeleton() {
  return (
    <div className="space-y-2">
      {SKELETON_KEYS.map((key) => (
        <Skeleton key={key} className="h-12 rounded-lg" />
      ))}
    </div>
  );
}

export function formatWhen(ts: string, uiTranslate?: ScaleCopy, uiLocale: UiLocale = 'en'): string {
  const then = new Date(ts).getTime();
  if (!Number.isFinite(then)) return ts;
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return uiTranslate ? uiTranslate('just_now_7ddb44d') : 'just now';
  if (minutes < 60)
    return uiTranslate ? uiTranslate('helper_2cd692f8b2a0', { v0: minutes }) : `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24)
    return uiTranslate ? uiTranslate('helper_a13cf92dbf3c', { v0: hours }) : `${hours}h ago`;
  return new Date(ts).toLocaleDateString(uiLocale, { month: 'short', day: 'numeric' });
}

/** `lg` is the roomier scale the portfolio Activity tab's "Recently applied" rows use; the
 *  default keeps the dense look of the Server log and the account-wide Activity feed. */
export type RowHeaderSize = 'default' | 'lg';

const ROW_HEADER_CLASS: Record<RowHeaderSize, { title: string; ts: string }> = {
  default: { title: 'text-sm font-medium', ts: 'text-xs' },
  lg: { title: 'text-base font-semibold', ts: 'text-sm' },
};

export function RowHeader({
  title,
  ts,
  size = 'default',
}: {
  title: string;
  ts: string;
  size?: RowHeaderSize;
}) {
  const uiLocale = useLocale();
  const uiText = useTranslations('scale');
  const classes = ROW_HEADER_CLASS[size];
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-2">
      <span className={cn('truncate tracking-tight', classes.title)}>{title}</span>
      <span className={cn('shrink-0 text-muted-foreground', classes.ts)}>
        {formatWhen(ts, uiText, uiLocale)}
      </span>
    </div>
  );
}

/** What each platform calls the id its support desk asks for. */
const RECEIPT_NAME: Record<AdPlatform, string> = {
  meta: 'trace id',
  google_ads: 'request id',
  tiktok_ads: 'request id',
};

export function receiptLabel(platform: AdPlatform): string {
  return `${PLATFORM_NAMES[platform]} ${RECEIPT_NAME[platform]}`;
}

/** The write's receipt, one-click copyable and named by its platform — the id an operator
 *  pastes into that platform's support ticket. Clipboard access is optional-chained so a render
 *  environment without it (or a denied permission) never throws. `className` lets a roomier
 *  surface (the action cards) lift the type size; without it the token renders exactly as the
 *  dense feeds use it. */
export function ReceiptToken({
  value,
  platform,
  className,
}: {
  value: string;
  platform: AdPlatform;
  className?: string;
}) {
  const uiText = useTranslations('scale');

  const label = receiptLabel(platform);
  const { state, copy } = useCopyFeedback(1500);
  return (
    <button
      type="button"
      onClick={() => void copy(value)}
      aria-label={uiText('template_dc1933cb0a23', { v0: label, v1: value })}
      title={state === 'error' ? uiText('could_not_copy_d5cb934') : undefined}
      data-testid="receipt-token"
      className={cn(
        'hit-area mt-1 inline-flex max-w-full items-center gap-1 rounded-md border border-border/70 bg-muted/40 px-1.5 py-0.5 font-mono text-xs tabular-nums text-muted-foreground transition-colors hover:bg-muted',
        className,
      )}
    >
      {state === 'copied' ? (
        <CheckIcon aria-hidden="true" className="size-3 shrink-0 text-success" />
      ) : state === 'error' ? (
        <TriangleAlertIcon aria-hidden="true" className="size-3 shrink-0 text-destructive" />
      ) : (
        <CopyIcon aria-hidden="true" className="size-3 shrink-0" />
      )}
      <span className="shrink-0 font-sans" data-testid="receipt-label">
        {label}
      </span>
      <span className="truncate">{value}</span>
    </button>
  );
}

export function PortfolioFilter({
  names,
  value,
  onChange,
  label,
}: {
  names: string[];
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const uiText = useTranslations('scale');
  if (names.length < 2) return null;
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-7 w-44 text-xs" aria-label={label}>
        {/* The trigger renders the raw VALUE, so the all-portfolios sentinel would show as
            the literal "__all__" without this mapping. */}
        <SelectValue>
          {(value: unknown) =>
            value == null || value === ALL_PORTFOLIOS
              ? uiText('all_portfolios_52fd3f5')
              : String(value)
          }
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL_PORTFOLIOS}>{uiText('all_portfolios_52fd3f5')}</SelectItem>
        {names.map((name) => (
          <SelectItem key={name} value={name}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * The honest end of a feed.
 *
 * `hasMore` is the RPC's own cursor, not a guess from the page size, so "Load more" appears
 * exactly when there is more to load and the closing line is a statement of fact rather than
 * "showing the first 100 and hoping". Counts are of what is LOADED, and say so.
 */
export function FeedFooter({
  loaded,
  hasMore,
  isFetchingMore,
  onLoadMore,
  entryKind,
}: {
  loaded: number;
  hasMore: boolean;
  isFetchingMore: boolean;
  onLoadMore: () => void;
  entryKind: 'actions' | 'events';
}) {
  const uiText = useTranslations('scale');
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
      <p className="text-xs text-muted-foreground">
        {uiText('activityFooter', { kind: entryKind, count: loaded, more: hasMore ? 'yes' : 'no' })}
      </p>
      {hasMore ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-7 text-xs text-muted-foreground"
          disabled={isFetchingMore}
          onClick={onLoadMore}
        >
          {isFetchingMore ? uiText('loading_ba3bbbe') : uiText('load_more_ac8991e')}
        </Button>
      ) : null}
    </div>
  );
}
