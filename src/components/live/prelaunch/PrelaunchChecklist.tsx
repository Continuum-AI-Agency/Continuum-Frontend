'use client';

// Pre-launch — the checklist that runs before a campaign or a post is approved.
//
//   brand voice and banned words · account naming · budget against the month's pace · the piece's
//   format and size · accessibility · hashtags
//
// Each check is green, yellow or red with its reason (written by the Backend in both languages,
// from the real read behind it). A check that could not run says so: it is never drawn as green.
// Reds block the approve button — `onBlockedChange(true)` — until they are fixed (the review is
// re-run) or a person leaves an exception note; the same `prelaunchBlocked` rule the Backend
// applies decides it, so what the button obeys is what the receipt records. Until a review has
// come back (loading, failed, nothing to review yet) the approval is blocked too.

import {
  isPrelaunchExceptionNote,
  PRELAUNCH_EXCEPTION_MIN_LENGTH,
  type PrelaunchAcceptedException,
  type PrelaunchCheck,
  type PrelaunchResult,
  type PrelaunchStatus,
  type PrelaunchTarget,
  prelaunchBlocked,
  prelaunchRedKeys,
} from '@continuum/contracts';
import {
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleMinus,
  CircleX,
  RotateCw,
  TriangleAlert,
} from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { usePrelaunchReview } from './api';
import {
  type PrelaunchCopy,
  type PrelaunchLocale,
  usePrelaunchCopy,
  usePrelaunchLocale,
} from './copy';

export type PrelaunchChecklistState = {
  /** True while the approve button must stay off. */
  blocked: boolean;
  /** The review the person is looking at; null until one has come back. */
  result: PrelaunchResult | null;
  /** The exception note, when it is long enough to count; what the receipt keeps with the approval. */
  exceptionNote: string | null;
};

export type PrelaunchChecklistProps = {
  brandId: string;
  /** The write being approved; null while it is not complete enough to review. */
  target: PrelaunchTarget | null;
  /**
   * The exception note that was left when the write was sent to the inbox, and the reds it was
   * written for. It lets those reds through; a red it did not cover still needs a note of its own.
   */
  carriedException?: PrelaunchAcceptedException | null;
  /** Called with the blocked state on mount and every time it changes. */
  onBlockedChange?: (blocked: boolean) => void;
  /** Called whenever the verdict, the note or the blocked state changes. */
  onStateChange?: (state: PrelaunchChecklistState) => void;
  className?: string;
};

const STATUS_STYLE: Record<
  PrelaunchStatus,
  { icon: typeof CircleCheck; tone: string; badge: 'success' | 'warning' | 'destructive' | 'muted' }
> = {
  green: { icon: CircleCheck, tone: 'text-emerald-600 dark:text-emerald-400', badge: 'success' },
  yellow: { icon: TriangleAlert, tone: 'text-amber-600 dark:text-amber-400', badge: 'warning' },
  red: { icon: CircleX, tone: 'text-red-600 dark:text-red-400', badge: 'destructive' },
  skipped: { icon: CircleMinus, tone: 'text-muted-foreground', badge: 'muted' },
};

function CheckRow({
  check,
  copy,
  locale,
}: {
  check: PrelaunchCheck;
  copy: PrelaunchCopy;
  locale: PrelaunchLocale;
}) {
  const [open, setOpen] = useState(false);
  const style = STATUS_STYLE[check.status];
  const Icon = style.icon;
  const evidence = check.evidence ?? [];
  return (
    <li
      data-testid="prelaunch-check"
      data-check-key={check.key}
      data-status={check.status}
      className="flex gap-3 py-3"
    >
      <Icon aria-hidden className={cn('mt-0.5 size-4 shrink-0', style.tone)} />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{copy.checkLabel[check.key]}</span>
          <Badge variant={style.badge} data-testid="prelaunch-status">
            {copy.statusLabel[check.status]}
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground" data-testid="prelaunch-reason">
          {check.reason[locale]}
        </p>
        {evidence.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
              data-testid="prelaunch-evidence-toggle"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              {open ? (
                <ChevronDown aria-hidden className="size-3" />
              ) : (
                <ChevronRight aria-hidden className="size-3" />
              )}
              {open ? copy.hideData : copy.showData}
            </button>
            {open && (
              <dl
                data-testid="prelaunch-evidence"
                className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs"
              >
                {evidence.map((item) => (
                  <div key={`${item.label.en}:${item.value}`} className="contents">
                    <dt className="text-muted-foreground">{item.label[locale]}</dt>
                    <dd className="font-mono tabular-nums">{item.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

export function PrelaunchChecklist({
  brandId,
  target,
  carriedException = null,
  onBlockedChange,
  onStateChange,
  className,
}: PrelaunchChecklistProps) {
  const copy = usePrelaunchCopy();
  const locale = usePrelaunchLocale();
  const review = usePrelaunchReview(brandId, target);
  // Several reviews can be on screen at once (the inbox): each note field needs its own id.
  const noteId = `prelaunch-exception-note-${useId()}`;
  const result = target === null ? null : (review.data ?? null);
  // A note belongs to the review it was written for: a new target is a new review, a blank note.
  const reviewedTarget = result?.targetHash ?? null;
  const [written, setWritten] = useState<{ for: string | null; text: string }>({
    for: null,
    text: '',
  });
  const note = written.for === reviewedTarget ? written.text : '';
  const setNote = (text: string) => setWritten({ for: reviewedTarget, text });

  const redKeys = useMemo(() => (result ? prelaunchRedKeys(result.checks) : []), [result]);
  const noteCounts = isPrelaunchExceptionNote(note);
  // The carried note covers only the reds it was written for; a note typed here covers them all.
  const uncoveredKeys = carriedException
    ? redKeys.filter((key) => !carriedException.redKeys.includes(key))
    : redKeys;
  const carriedCovers = carriedException !== null && uncoveredKeys.length === 0;
  const effectiveNote = noteCounts ? note : carriedCovers ? carriedException.note : '';
  const blocked = result === null ? true : prelaunchBlocked(result.checks, effectiveNote);
  const exceptionNote =
    result && redKeys.length > 0 && isPrelaunchExceptionNote(effectiveNote)
      ? effectiveNote.trim()
      : null;

  const onBlocked = useRef(onBlockedChange);
  const onState = useRef(onStateChange);
  onBlocked.current = onBlockedChange;
  onState.current = onStateChange;
  useEffect(() => {
    onBlocked.current?.(blocked);
  }, [blocked]);
  useEffect(() => {
    onState.current?.({ blocked, result, exceptionNote });
  }, [blocked, result, exceptionNote]);

  const failedMessage =
    review.error instanceof Error && /live_not_enabled/.test(review.error.message)
      ? copy.notEnabled
      : copy.failed;

  return (
    <section
      data-testid="prelaunch-checklist"
      data-blocked={blocked ? 'true' : 'false'}
      aria-label={copy.title}
      className={cn('rounded-lg border bg-card text-card-foreground', className)}
    >
      <header className="flex items-start justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">{copy.title}</h3>
          {result && (
            <p className="text-xs text-muted-foreground" data-testid="prelaunch-summary">
              {copy.summary(result.counts)}
            </p>
          )}
        </div>
        {target !== null && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => review.refetch()}
            disabled={review.isFetching}
            data-testid="prelaunch-rerun"
          >
            {review.isFetching ? (
              <Spinner className="size-3.5" />
            ) : (
              <RotateCw aria-hidden className="size-3.5" />
            )}
            {copy.rerun}
          </Button>
        )}
      </header>

      <div className="px-4">
        {target === null && (
          <p className="py-4 text-sm text-muted-foreground" data-testid="prelaunch-empty">
            {copy.noTarget}
          </p>
        )}
        {target !== null && review.isPending && (
          <p
            className="flex items-center gap-2 py-4 text-sm text-muted-foreground"
            data-testid="prelaunch-loading"
            role="status"
          >
            <Spinner className="size-4" />
            {copy.running}
          </p>
        )}
        {target !== null && review.isError && (
          <div
            className="flex items-center justify-between gap-3 py-4"
            data-testid="prelaunch-error"
            role="alert"
          >
            <p className="text-sm text-red-600 dark:text-red-400">{failedMessage}</p>
            <Button type="button" size="sm" variant="outline" onClick={() => review.refetch()}>
              {copy.retry}
            </Button>
          </div>
        )}
        {result && (
          <ul className="divide-y" data-testid="prelaunch-checks">
            {result.checks.map((check) => (
              <CheckRow key={check.key} check={check} copy={copy} locale={locale} />
            ))}
          </ul>
        )}
      </div>

      {result && carriedException && redKeys.length > 0 && (
        <div className="space-y-1 border-t px-4 py-3" data-testid="prelaunch-carried-exception">
          <p className="text-sm font-medium">
            {copy.exceptionCarried(
              carriedException.redKeys.map((key) => copy.checkLabel[key]).join(', '),
            )}
          </p>
          <p className="whitespace-pre-wrap text-sm text-muted-foreground">
            {carriedException.note}
          </p>
          {uncoveredKeys.length > 0 && (
            <p
              className="text-xs text-amber-700 dark:text-amber-400"
              data-testid="prelaunch-carried-new"
            >
              {copy.exceptionCarriedNew(
                uncoveredKeys.map((key) => copy.checkLabel[key]).join(', '),
              )}
            </p>
          )}
        </div>
      )}

      {result && redKeys.length > 0 && !carriedCovers && (
        <div className="space-y-2 border-t px-4 py-3" data-testid="prelaunch-exception">
          <label htmlFor={noteId} className="text-sm font-medium">
            {copy.exceptionTitle}
          </label>
          <p className="text-xs text-muted-foreground">
            {copy.exceptionHelp(redKeys.length, PRELAUNCH_EXCEPTION_MIN_LENGTH)}
          </p>
          <Textarea
            id={noteId}
            data-testid="prelaunch-exception-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={copy.exceptionPlaceholder}
            rows={3}
          />
          {note.trim().length > 0 && !noteCounts && (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              {copy.exceptionShort(PRELAUNCH_EXCEPTION_MIN_LENGTH)}
            </p>
          )}
          {noteCounts && (
            <p
              className="text-xs text-emerald-700 dark:text-emerald-400"
              data-testid="prelaunch-exception-accepted"
            >
              {copy.exceptionAccepted}
            </p>
          )}
        </div>
      )}

      {result && (
        <footer
          className={cn(
            'border-t px-4 py-2 text-xs',
            blocked ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400',
          )}
          data-testid="prelaunch-banner"
        >
          {blocked ? copy.blockedBanner : copy.clearBanner}
        </footer>
      )}
    </section>
  );
}
