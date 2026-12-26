'use client';

// F08 — the strip at the top of Live: what moved, what Watchman alerted, what waits for approval
// and what was executed since the last visit, in three to five lines. Every line opens the module
// (or action) it speaks about. When nothing happened it says so in one line; a source that could
// not be read is named, never read as "no changes".
//
// Open canvas: no border and no box — the lines sit on the canvas and a line that opens something
// gains the soft surface only under the pointer or the focus. Loading and a failed read are the
// shared Live states (states/), never a skeleton or a box of this strip's own.

import type { LiveSuggestOpen, LiveSummaryLine, LiveSummaryLineKind } from '@continuum/contracts';
import type { ComponentType } from 'react';
import {
  BellRing,
  ChevronRight,
  CircleCheck,
  Hourglass,
  Plug,
  TrendingUp,
  Zap,
} from '@/components/icons';
import { ApiError } from '@/lib/api/errors';
import { cn } from '@/lib/utils';
import { LiveError, LiveLoading, LiveShimmer } from '../states/LiveStates';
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
  connection: 'text-warning',
  alert: 'text-destructive-ink',
  pending: 'text-primary',
  executed: 'text-success-ink',
  moved: 'text-primary',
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
        <LiveLoading label={copy.summaryLoading}>
          <LiveShimmer className="h-9 w-full" />
        </LiveLoading>
      </section>
    );
  }

  if (summary.isError) {
    const notEnabled =
      summary.error instanceof ApiError && summary.error.code === 'live_not_enabled';
    return (
      <section className={className} data-testid="since-last-visit" data-state="error">
        <LiveError
          className="min-h-0 py-1"
          title={copy.summaryTitle}
          reason={notEnabled ? copy.summaryNotEnabled : copy.summaryFailed}
          {...(notEnabled ? {} : { onRetry: () => void summary.refetch(), retryLabel: copy.retry })}
        />
      </section>
    );
  }

  const { lines, unread, firstVisit, since } = summary.data.summary;
  const unreadNames = unread.map((name) => copy.unreadSource[name] ?? name);

  return (
    <section
      className={className}
      data-testid="since-last-visit"
      data-state="ready"
      data-lines={lines.length}
      aria-label={copy.summaryTitle}
    >
      <header className="flex items-baseline justify-between gap-3">
        <h2 className="text-xs font-medium uppercase tracking-wide text-[var(--live-ink-muted)]">
          {copy.summaryTitle}
        </h2>
        <span className="text-xs tabular-nums text-[var(--live-ink-faint)]">
          {firstVisit ? copy.summaryFirstVisit : copy.summarySince(formatSince(since, locale))}
        </span>
      </header>
      <ul className="-mx-2 flex flex-col pt-1">
        {lines.map((line) => (
          <SummaryLine key={line.id} line={line} onOpen={onOpen} />
        ))}
      </ul>
      {unreadNames.length > 0 && (
        <p
          className="pt-1 text-xs text-[var(--live-ink-muted)]"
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
          className="flex w-full items-start pointer-coarse:min-h-[44px] gap-2.5 rounded-[var(--live-radius-md)] bg-transparent px-2 py-1.5 text-left transition-colors duration-[var(--live-motion-enter)] hover:bg-[var(--live-surface)] focus-visible:bg-[var(--live-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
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
