'use client';

// <EventDetailPopover brandId mark>…</EventDetailPopover> — a mark on a chart you can touch (F12).
// The children are the mark (a row of the marks list, a tick on the chart); touching it opens the
// mark's detail and where it came from. The mark itself carries only its date, label and source;
// the detail is read when the popover opens, from the row the mark's ref names (an Optimizer
// change, an inbox receipt, a Watchman alert, a stored event, a country date). A mark with no ref
// still opens: it says its date and its source, and that it carries nothing more.

import type { LiveEventMark } from '@continuum/contracts';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { type IconComponent, Spinner } from '@/components/icons';
import { formatLiveDate } from '@/components/live/archetypes/format';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ApiError } from '@/lib/api/errors';
import { cn } from '@/lib/utils';
import { LiveError, LiveLoading, LiveShimmer } from '../states/LiveStates';
import { useEventDetail } from './api';
import { useEventsCopy, useEventsLocale } from './copy';

/** The refs the Backend can open: every other mark opens with only what it carries. */
const READABLE = /^(event|date|action|alert|optimizer):/;

export type EventDetailPopoverProps = {
  brandId: string;
  mark: LiveEventMark;
  /** What the person touches. Rendered inside the trigger button. */
  children: ReactNode;
  /** The mark's type icon, drawn in the detail header (the marks list already has it). */
  icon?: IconComponent;
  className?: string;
};

export function EventDetailPopover({
  brandId,
  mark,
  children,
  icon: Icon,
  className,
}: EventDetailPopoverProps) {
  const copy = useEventsCopy();
  const locale = useEventsLocale();
  const [open, setOpen] = useState(false);
  const readable = Boolean(mark.ref && READABLE.test(mark.ref));
  const detail = useEventDetail(brandId, mark.ref, mark.date, locale, open && readable);
  const gone = detail.error instanceof ApiError && detail.error.status === 404;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={copy.detailAria(mark.label)}
            className={cn(
              'w-full min-w-0 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring',
              className,
            )}
            data-testid="event-mark"
            data-event-type={mark.type}
          />
        }
      >
        {children}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 p-3"
        data-testid="event-detail"
      >
        <header className="flex min-w-0 items-start gap-2">
          {Icon ? (
            <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium leading-snug" data-testid="event-detail-title">
              {detail.data?.detail.title ?? mark.label}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {formatLiveDate(detail.data?.detail.at ?? mark.date, locale, {
                withYear: true,
                withTime: Boolean(
                  detail.data && !/^\d{4}-\d{2}-\d{2}$/.test(detail.data.detail.at),
                ),
              })}
            </p>
          </div>
        </header>

        {detail.isPending && readable && open ? (
          <LiveLoading className="gap-1.5" label={copy.detailLoading}>
            <LiveShimmer className="h-3 w-full" />
            <LiveShimmer className="h-3 w-4/5" />
            <LiveShimmer className="h-3 w-3/5" />
          </LiveLoading>
        ) : null}

        {detail.isError ? (
          // A mark the source no longer has is gone for good: no retry.
          <LiveError
            action={
              gone ? undefined : (
                <Button size="xs" variant="ghost" onClick={() => void detail.refetch()}>
                  {detail.isFetching ? (
                    <Spinner className="animate-spin" aria-hidden="true" />
                  ) : null}
                  {copy.retry}
                </Button>
              )
            }
            className="min-h-0 py-0"
            reason={gone ? copy.detailGone : copy.detailFailed}
          />
        ) : null}

        {detail.data ? (
          <>
            <dl className="flex flex-col gap-1 text-xs" data-testid="event-detail-lines">
              {detail.data.detail.lines.map((line, index) => (
                <div className="flex min-w-0 gap-2" key={`${line.label}:${index}`}>
                  <dt className="w-24 shrink-0 text-muted-foreground">{line.label}</dt>
                  <dd className="min-w-0 flex-1 break-words">{line.value}</dd>
                </div>
              ))}
            </dl>
            {detail.data.detail.more ? (
              <p className="text-xs text-muted-foreground">+{detail.data.detail.more}</p>
            ) : null}
            {detail.data.detail.note ? (
              <p className="border-t pt-2 text-xs">{detail.data.detail.note}</p>
            ) : null}
          </>
        ) : null}

        {!readable ? <p className="text-xs text-muted-foreground">{copy.noDetail}</p> : null}

        <footer
          className="flex flex-wrap items-baseline gap-x-2 border-t pt-2 text-xs text-muted-foreground"
          data-testid="event-detail-source"
        >
          <span>
            {copy.source}:{' '}
            <span className="text-foreground">{detail.data?.detail.source ?? mark.source}</span>
          </span>
          {detail.data ? (
            <span>
              {copy.readFrom}{' '}
              <code className="text-[0.7rem]">{detail.data.detail.sourceTable}</code>
            </span>
          ) : null}
        </footer>
      </PopoverContent>
    </Popover>
  );
}
