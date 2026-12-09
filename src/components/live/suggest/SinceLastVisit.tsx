'use client';

// F08 — the strip at the top of Live: what moved, what Watchman alerted, what waits for approval
// and what was executed since the last visit, in three to five lines. Every line opens the module
// (or action) it speaks about. When nothing happened it says so in one line; a source that could
// not be read is named, never read as "no changes".

import type { LiveSuggestOpen, LiveSummaryLine, LiveSummaryLineKind } from '@continuum/contracts';
import {
  BellRing,
  ChevronRight,
  CircleCheck,
  Hourglass,
  Plug,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/errors';
import { cn } from '@/lib/utils';
import { useSinceLastVisit, useVisitStamp } from './api';
import { useSuggestCopy, useSuggestLocale } from './copy';

const KIND_ICON: Record<LiveSummaryLineKind, ComponentType<{ className?: string }>> = {
  connection: Plug,
  alert: BellRing,
  pending: Hourglass,
  executed: Zap,
  moved: TrendingUp,
  no_change: CircleCheck,
};

const KIND_TONE: Record<LiveSummaryLineKind, string> = {
  connection: 'text-amber-700 dark:text-amber-300',
  alert: 'text-red-700 dark:text-red-300',
  pending: 'text-primary',
  executed: 'text-emerald-700 dark:text-emerald-300',
  moved: 'text-sky-700 dark:text-sky-300',
  no_change: 'text-muted-foreground',
};

export type SinceLastVisitProps = {
  brandId: string;
  /** Opens what the line speaks about: a catalog module (type + params) or an inbox action. */
  onOpen?: (target: LiveSuggestOpen, line: LiveSummaryLine) => void;
  className?: string;
};

export function SinceLastVisit({ brandId, onOpen, className }: SinceLastVisitProps) {
  const copy = useSuggestCopy();
  const locale = useSuggestLocale();
  const summary = useSinceLastVisit(brandId, locale);
  useVisitStamp(brandId, summary.isSuccess);

  if (summary.isPending) {
    return (
      <section
        className={className}
        data-testid="since-last-visit"
        data-state="loading"
        aria-busy="true"
      >
        <p className="sr-only">{copy.summaryLoading}</p>
        <Skeleton className="h-9 w-full rounded-lg" />
      </section>
    );
  }

  if (summary.isError) {
    const notEnabled =
      summary.error instanceof ApiError && summary.error.code === 'live_not_enabled';
    return (
      <section
        className={cn(
          'flex items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2 text-sm',
          className,
        )}
        data-testid="since-last-visit"
        data-state="error"
      >
        <span className="text-muted-foreground">
          {notEnabled ? copy.summaryNotEnabled : copy.summaryFailed}
        </span>
        {!notEnabled && (
          <Button size="sm" variant="ghost" onClick={() => void summary.refetch()}>
            {copy.retry}
          </Button>
        )}
      </section>
    );
  }

  const { lines, unread, firstVisit, since } = summary.data.summary;
  const unreadNames = unread.map((name) => copy.unreadSource[name] ?? name);

  return (
    <section
      className={cn('rounded-lg border border-border/60 bg-card/50', className)}
      data-testid="since-last-visit"
      data-state="ready"
      data-lines={lines.length}
      aria-label={copy.summaryTitle}
    >
      <header className="flex items-baseline justify-between gap-3 px-3 pt-2.5">
        <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {copy.summaryTitle}
        </h2>
        <span className="text-xs tabular-nums text-muted-foreground/80">
          {firstVisit ? copy.summaryFirstVisit : copy.summarySince(formatSince(since, locale))}
        </span>
      </header>
      <ul className="divide-y divide-border/40 px-1 pb-1 pt-1">
        {lines.map((line) => (
          <SummaryLine key={line.id} line={line} onOpen={onOpen} />
        ))}
      </ul>
      {unreadNames.length > 0 && (
        <p
          className="px-3 pb-2 text-xs text-muted-foreground"
          data-testid="since-last-visit-unread"
        >
          {copy.unread(unreadNames)}
        </p>
      )}
    </section>
  );
}

function SummaryLine({
  line,
  onOpen,
}: {
  line: LiveSummaryLine;
  onOpen?: SinceLastVisitProps['onOpen'];
}) {
  const copy = useSuggestCopy();
  const locale = useSuggestLocale();
  const Icon = KIND_ICON[line.kind];
  const text = line.text[locale];
  const target = line.open;
  const body = (
    <>
      <Icon className={cn('mt-0.5 size-4 shrink-0', KIND_TONE[line.kind])} aria-hidden="true" />
      <span className="min-w-0 flex-1 text-left text-sm leading-snug text-foreground/90">
        {text}
      </span>
      {target && onOpen ? (
        <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      ) : null}
    </>
  );
  return (
    <li data-testid="since-last-visit-line" data-kind={line.kind} data-source={line.source.kind}>
      {target && onOpen ? (
        <button
          type="button"
          className="flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          onClick={() => onOpen(target, line)}
          aria-label={`${copy.open}: ${text}`}
        >
          {body}
        </button>
      ) : (
        <div className="flex w-full items-start gap-2.5 px-2 py-1.5">{body}</div>
      )}
    </li>
  );
}

function formatSince(iso: string, locale: 'es' | 'en'): string {
  return new Intl.DateTimeFormat(locale === 'es' ? 'es-MX' : 'en-US', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}
