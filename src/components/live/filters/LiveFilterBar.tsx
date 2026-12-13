'use client';

// The board filter (stage 6): one line over the canvas where a person types what to look at
// ("solo campañas de Meta del último mes"). The Backend reads the sentence into a filter and the
// bar shows it as chips to check before anything changes; "Aplicar" sets it on every module that
// can take it, and the chips stay as the canvas's filter. Removing a chip re-applies the rest;
// "Deshacer" puts the modules back as they were. A sentence the Backend could not place comes back
// as a question, shown inline. On load the filter already applied to the canvas is restored.
//
// Open canvas: no box around it. The input is a bare line with a hairline under it; applied chips
// are the violet that marks what matters; a preview's chips are drawn in outline until applied.

import {
  type LiveCanvasFilter,
  type LiveFilterChip,
  type LiveLocale,
  liveFilterIsEmpty,
  liveFilterWithoutChip,
} from '@continuum/contracts';
import { ListFilter, Loader2, Undo2, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { LIVE_DURATION, LIVE_EASE } from '@/components/live/motion';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api/errors';
import {
  useActiveLiveFilter,
  useApplyLiveFilter,
  useParseLiveFilter,
  useUndoLiveFilter,
} from '@/lib/live/filters';
import { cn } from '@/lib/utils';

export type LiveFilterBarProps = {
  brandId: string;
  /** The canvas shown (the Now canvas's id too); without one there is nothing to filter. */
  canvasId: string | null;
  /** Shows the applied chips without letting the person change them (client view, members). */
  readOnly?: boolean;
  className?: string;
};

type Draft = { filter: LiveCanvasFilter; question: string | null };

export const filterLocaleOf = (locale: string): LiveLocale =>
  locale.toLowerCase().startsWith('es') ? 'es' : 'en';

/** The Backend's own sentence when it sent one (already in the reader's language). */
function messageOf(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const said = error.payload?.message;
  return typeof said === 'string' && said.trim() ? said : null;
}

export function LiveFilterBar(props: LiveFilterBarProps) {
  if (!props.canvasId) return null;
  return <FilterBar {...props} canvasId={props.canvasId} />;
}

function FilterBar({
  brandId,
  canvasId,
  readOnly = false,
  className,
}: LiveFilterBarProps & { canvasId: string }) {
  const t = useTranslations('dashboard');
  const locale = filterLocaleOf(useLocale());
  const reduced = useReducedMotion();
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const active = useActiveLiveFilter(brandId, canvasId);
  const parse = useParseLiveFilter(brandId, canvasId, locale);
  const apply = useApplyLiveFilter(brandId, canvasId, locale);
  const undo = useUndoLiveFilter(brandId, canvasId, locale);
  const state = active.data;
  const applied = state?.filter ?? null;
  const busy = parse.isPending || apply.isPending || undo.isPending;
  const failure = parse.error ?? apply.error ?? undo.error;
  const skippedCount = applied ? (state?.skipped.length ?? 0) : 0;

  const resetErrors = () => {
    parse.reset();
    apply.reset();
    undo.reset();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const sentence = text.trim();
    if (!sentence || busy) return;
    resetErrors();
    parse.mutate(sentence, {
      onSuccess: (answer) => setDraft({ filter: answer.filter, question: answer.question ?? null }),
    });
  };

  const applyFilter = (filter: LiveCanvasFilter) => {
    resetErrors();
    apply.mutate(filter, {
      onSuccess: () => {
        setDraft(null);
        setText('');
      },
    });
  };

  const removeApplied = (chipId: string) => {
    if (!applied || busy) return;
    applyFilter(liveFilterWithoutChip(applied, chipId));
  };

  const removeDrafted = (chipId: string) => {
    if (!draft) return;
    const filter = liveFilterWithoutChip(draft.filter, chipId);
    setDraft(liveFilterIsEmpty(filter) && !draft.question ? null : { ...draft, filter });
  };

  const chipMotion = reduced
    ? {}
    : {
        initial: { opacity: 0, y: 4, scale: 0.96 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, scale: 0.96 },
        transition: { duration: LIVE_DURATION.enter, ease: LIVE_EASE.enter },
      };

  const chipList = (
    chips: readonly LiveFilterChip[],
    kind: 'applied' | 'draft',
    onRemove: ((chipId: string) => void) | null,
  ) => (
    <ul
      className="flex min-w-0 flex-wrap items-center gap-1.5"
      aria-label={kind === 'applied' ? t('live_filter_active') : t('live_filter_preview')}
      data-testid={`live-filter-${kind}-chips`}
    >
      <AnimatePresence initial={false}>
        {chips.map((chip) => {
          const label = chip.label[locale];
          return (
            <motion.li
              key={chip.id}
              layout={!reduced}
              {...chipMotion}
              className={cn(
                'inline-flex max-w-72 items-center gap-1 rounded-full py-0.5 pr-1 pl-2.5 text-[12px] font-medium',
                kind === 'applied'
                  ? 'bg-[var(--live-primary)]/10 text-[var(--live-primary)]'
                  : 'border border-dashed border-[var(--live-primary)]/50 text-[var(--live-ink)]',
              )}
              data-testid="live-filter-chip"
              data-chip={chip.id}
            >
              <span className="truncate">{label}</span>
              {onRemove ? (
                <button
                  type="button"
                  className="inline-flex size-4 shrink-0 items-center justify-center rounded-full opacity-70 transition-opacity hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none"
                  aria-label={t('live_filter_remove_chip', { label })}
                  disabled={busy}
                  onClick={() => onRemove(chip.id)}
                  data-testid="live-filter-chip-remove"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              ) : null}
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );

  if (readOnly) {
    return applied ? (
      <div className={cn('flex min-w-0 items-center gap-2', className)} data-testid="live-filter">
        <ListFilter className="size-3.5 shrink-0 text-[var(--live-ink-faint)]" aria-hidden="true" />
        {chipList(applied.chips, 'applied', null)}
      </div>
    ) : null;
  }

  const draftEmpty = !draft || liveFilterIsEmpty(draft.filter);

  return (
    <div
      className={cn('flex min-w-0 flex-col gap-2', className)}
      data-testid="live-filter"
      aria-busy={busy}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <form
          onSubmit={submit}
          className="group flex min-w-60 flex-1 items-center gap-2 border-b border-[var(--live-line)] pb-1 transition-colors focus-within:border-[var(--live-primary)]"
        >
          {parse.isPending ? (
            <Loader2
              className="size-3.5 shrink-0 animate-spin text-[var(--live-primary)] motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : (
            <ListFilter
              className="size-3.5 shrink-0 text-[var(--live-ink-faint)] group-focus-within:text-[var(--live-primary)]"
              aria-hidden="true"
            />
          )}
          <input
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={500}
            placeholder={t('live_filter_placeholder')}
            aria-label={t('live_filter_label')}
            className="min-w-0 flex-1 bg-transparent py-1 text-[13px] text-[var(--live-ink)] outline-none placeholder:text-[var(--live-ink-faint)]"
            data-testid="live-filter-input"
          />
        </form>
        {applied ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {chipList(applied.chips, 'applied', removeApplied)}
            {state?.undoToken ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 gap-1 px-1.5 text-[12px] text-[var(--live-ink-muted)] hover:text-[var(--live-ink)]"
                disabled={busy}
                onClick={() => state.undoToken && undo.mutate(state.undoToken)}
                data-testid="live-filter-undo"
              >
                <Undo2 className="size-3" aria-hidden="true" />
                {t('live_filter_undo')}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {draft ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2" data-testid="live-filter-draft">
          {draftEmpty ? null : chipList(draft.filter.chips, 'draft', removeDrafted)}
          {draft.question ? (
            <p
              className="text-[12.5px] text-[var(--live-ink-muted)]"
              data-testid="live-filter-question"
            >
              {draft.question}
            </p>
          ) : draftEmpty ? (
            <p className="text-[12.5px] text-[var(--live-ink-muted)]">{t('live_filter_nothing')}</p>
          ) : null}
          <span className="ml-auto flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => setDraft(null)}
              data-testid="live-filter-discard"
            >
              {t('live_filter_discard')}
            </Button>
            {draftEmpty ? null : (
              <Button
                type="button"
                size="sm"
                className="h-7 px-2.5 text-xs"
                disabled={busy}
                onClick={() => applyFilter(draft.filter)}
                data-testid="live-filter-apply"
              >
                {apply.isPending ? t('live_filter_applying') : t('live_filter_apply')}
              </Button>
            )}
          </span>
        </div>
      ) : null}
      {skippedCount > 0 ? (
        <p className="text-[12px] text-[var(--live-ink-faint)]" data-testid="live-filter-skipped">
          {t('live_filter_skipped_count', { count: skippedCount })}
        </p>
      ) : null}
      {failure ? (
        <p
          role="alert"
          className="text-[12px] text-destructive-ink"
          data-testid="live-filter-error"
        >
          {messageOf(failure) ?? t('live_filter_error')}
        </p>
      ) : null}
    </div>
  );
}
