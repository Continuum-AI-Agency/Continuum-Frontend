'use client';

// The one set of states every Live surface draws when it has nothing ready to show: loading,
// empty, error, stale and no-permission. Before this set, each surface drew its own (a dashed box
// here, a grey line there, a spinner somewhere else), so the same situation looked different from
// card to card. These follow the open canvas: no border and no box — an icon, a title and one quiet
// line on the canvas itself, painted only with --live-* tokens. Nothing moves at rest; the loading
// shimmer is the only motion, and reduced motion stops it.
//
// The words come from the `live_states_*` messages (en, es, pt-BR); a caller that knows better
// (the reason a read failed, the fix that cures it) passes its own and the default is never read.

import { useTranslations } from 'next-intl';
import type { HTMLAttributes, ReactNode } from 'react';
import { CircleDashed, Lock, RotateCcwClock, RotateCw, TriangleAlert } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type LiveStateKind = 'loading' | 'empty' | 'error' | 'stale' | 'no-permission';

/** The root's own attributes (data-* markers a surface queries, an id); never its role. */
type RootProps = Omit<HTMLAttributes<HTMLDivElement>, 'role' | 'title' | 'children'>;

/** One shimmer bar: a soft violet glint sweeping across a sunken bar. */
export function LiveShimmer({ className }: { className?: string }) {
  return (
    <i
      aria-hidden="true"
      className={cn(
        'block rounded-[var(--live-radius-md)] bg-[linear-gradient(90deg,var(--live-sunken),color-mix(in_oklab,var(--live-primary)_18%,transparent),var(--live-sunken))] bg-[length:200%_100%] animate-[skeleton-glint-inline_1.2s_linear_infinite] motion-reduce:animate-none',
        className,
      )}
      data-slot="skeleton"
    />
  );
}

/**
 * Loading: the shape of what is coming (shimmer bars the caller lays out, so nothing shifts when it
 * lands) and, optionally, one line saying what is being read. Busy for assistive tech.
 */
export function LiveLoading({
  label,
  line,
  children,
  className,
  ...root
}: RootProps & {
  /** What a screen reader hears; "Reading…" when omitted. */
  label?: string;
  /** One visible line under the shape. */
  line?: ReactNode;
  /** The shape: shimmer bars laid out like the content. */
  children?: ReactNode;
}) {
  const t = useTranslations('dashboard');
  return (
    <div
      {...root}
      aria-busy="true"
      aria-label={label ?? t('live_states_loading')}
      className={cn('flex flex-col gap-3', className)}
      data-live-state="loading"
      role="status"
    >
      {children}
      {line ? <p className="truncate text-[var(--live-ink-muted)] text-xs">{line}</p> : null}
    </div>
  );
}

type Tone = 'quiet' | 'warning';

/** The block every non-loading state shares: icon and title on one line, a reason, an action. */
function StateBlock({
  kind,
  icon,
  title,
  reason,
  detail,
  tone = 'quiet',
  action,
  children,
  className,
  ...root
}: RootProps & {
  kind: Exclude<LiveStateKind, 'loading'>;
  icon: ReactNode;
  title: string;
  reason?: ReactNode;
  /** The raw reason behind the sentence shown (a machine code), kept in the tooltip. */
  detail?: string;
  tone?: Tone;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div
      {...root}
      className={cn('flex min-h-24 flex-col items-start justify-center gap-2 py-3', className)}
      data-live-state={kind}
      data-live-state-tone={tone}
      role="status"
    >
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className={cn(
            '[&_svg]:size-4',
            tone === 'warning' ? 'text-[var(--live-warn-ink)]' : 'text-[var(--live-ink-muted)]',
          )}
        >
          {icon}
        </span>
        <p className="font-medium text-[var(--live-ink)] text-sm">{title}</p>
      </div>
      {reason ? (
        <p
          className="text-[var(--live-ink-muted)] text-xs leading-snug"
          data-live-state-reason=""
          title={detail}
        >
          {reason}
        </p>
      ) : null}
      {action}
      {children}
    </div>
  );
}

/**
 * Empty: the read ran and there is nothing in it. `inline` is one quiet line inside content that
 * still draws (a table with no rows, a chart with no measured point); otherwise a block with a
 * title, for a surface that is empty as a whole.
 */
export function LiveEmpty({
  inline = false,
  title,
  message,
  icon,
  action,
  children,
  className,
  ...root
}: RootProps & {
  inline?: boolean;
  title?: string;
  message?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  const t = useTranslations('dashboard');
  if (inline) {
    return (
      <p
        {...root}
        className={cn('text-[var(--live-ink-muted)] text-xs leading-snug', className)}
        data-live-state="empty"
      >
        {message ?? t('live_states_empty_body')}
      </p>
    );
  }
  return (
    <StateBlock
      {...root}
      action={action}
      className={className}
      icon={icon ?? <CircleDashed />}
      kind="empty"
      reason={message ?? t('live_states_empty_body')}
      title={title ?? t('live_states_empty_title')}
    >
      {children}
    </StateBlock>
  );
}

/**
 * Error: something could not be read or drawn. The reason says why in a person's words; a raw code
 * stays in the tooltip. `onRetry` draws "Try again"; a caller with a better cure passes `action`.
 */
export function LiveError({
  title,
  reason,
  detail,
  icon,
  tone = 'quiet',
  action,
  onRetry,
  retryLabel,
  children,
  className,
  ...root
}: RootProps & {
  title?: string;
  reason?: ReactNode;
  detail?: string;
  icon?: ReactNode;
  tone?: Tone;
  action?: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  children?: ReactNode;
}) {
  const t = useTranslations('dashboard');
  const retry = onRetry ? (
    <Button onClick={onRetry} size="xs" type="button" variant="ghost">
      <RotateCw aria-hidden="true" />
      {retryLabel ?? t('live_states_retry')}
    </Button>
  ) : null;
  return (
    <StateBlock
      {...root}
      action={action ?? retry}
      className={className}
      detail={detail}
      icon={icon ?? <TriangleAlert />}
      kind="error"
      reason={reason ?? t('live_states_error_body')}
      title={title ?? t('live_states_error_title')}
      tone={tone}
    >
      {children}
    </StateBlock>
  );
}

/**
 * Stale: what is drawn is the last good read, and may have changed since. One quiet line with the
 * time it was read (the caller formats it), next to the content it qualifies — never instead of it.
 */
export function LiveStale({
  asOf,
  refreshing = false,
  className,
  ...root
}: RootProps & {
  /** When the content was read, already formatted for the person. */
  asOf: string;
  /** A newer read is on its way. */
  refreshing?: boolean;
}) {
  const t = useTranslations('dashboard');
  return (
    <div
      {...root}
      aria-busy={refreshing || undefined}
      className={cn('flex items-center gap-1.5 text-[var(--live-ink-muted)] text-xs', className)}
      data-live-state="stale"
      role="status"
    >
      <RotateCcwClock aria-hidden="true" className="size-3.5" />
      <span>
        {refreshing
          ? t('live_states_stale_refreshing', { time: asOf })
          : t('live_states_stale', { time: asOf })}
      </span>
    </div>
  );
}

/** No permission: the person's role does not include this. Says who can change that. */
export function LiveNoPermission({
  title,
  message,
  action,
  className,
  ...root
}: RootProps & { title?: string; message?: ReactNode; action?: ReactNode }) {
  const t = useTranslations('dashboard');
  return (
    <StateBlock
      {...root}
      action={action}
      className={className}
      icon={<Lock />}
      kind="no-permission"
      reason={message ?? t('live_states_no_permission_body')}
      title={title ?? t('live_states_no_permission_title')}
    />
  );
}
