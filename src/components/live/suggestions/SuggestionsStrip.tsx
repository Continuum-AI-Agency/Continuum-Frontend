'use client';

// <SuggestionsStrip brandId/> — Jaina's open suggestions for the canvas, as a quiet list: what was
// found (the signal), why in one sentence, the figures it stands on, and Accept / Dismiss. A
// decision leaves the list at once (lib/live/suggestions.ts) and comes back with a toast if the
// Backend refuses it. Nothing open, still loading or a failed read: the strip draws nothing.
//
// <SuggestionMarker suggestion/> is the one line a module frame shows when a suggestion targets
// it ("Sugerido: …"); <ModuleSuggestionMarker brandId moduleId/> finds that suggestion itself
// from the same cached read.

import {
  formatLiveDate,
  type LiveCanvasSuggestion,
  type LiveCanvasSuggestionEvidence,
  type LiveCanvasSuggestionKind,
  type LiveCanvasSuggestionSignal,
} from '@continuum/contracts';
import { Sparkles } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useToastContext } from '@/components/ui/ToastProvider';
import {
  type LiveSuggestionDecision,
  suggestionForModule,
  useDecideLiveSuggestion,
  useLiveSuggestions,
} from '@/lib/live/suggestions';
import { cn } from '@/lib/utils';
import { type ArchetypeLocale, useArchetypeLocale } from '../archetypes/copy';
import { enterDelay, LIVE_DURATION, LIVE_EASE, LIVE_ENTER_RISE } from '../motion';

/** An evidence value as read: the figure's label carries its metric; the number keeps its decimals. */
export function evidenceValue(value: number, locale: ArchetypeLocale): string {
  return new Intl.NumberFormat(locale === 'es' ? 'es-MX' : 'en-US', {
    maximumFractionDigits: Math.abs(value) >= 100 ? 0 : 2,
  }).format(value);
}

const SIGNAL_KEY = {
  anomaly: 'live_suggestions_signal_anomaly',
  level_shift: 'live_suggestions_signal_level_shift',
  goal_at_risk: 'live_suggestions_signal_goal_at_risk',
  short_history: 'live_suggestions_signal_short_history',
} as const satisfies Record<LiveCanvasSuggestionSignal, string>;

const KIND_KEY = {
  add_module: 'live_suggestions_kind_add_module',
  change_window: 'live_suggestions_kind_change_window',
  annotate: 'live_suggestions_kind_annotate',
} as const satisfies Record<LiveCanvasSuggestionKind, string>;

function Evidence({
  evidence,
  locale,
}: {
  evidence: LiveCanvasSuggestionEvidence;
  locale: ArchetypeLocale;
}) {
  const t = useTranslations('dashboard');
  return (
    <li
      className="inline-flex min-w-0 items-baseline gap-1 text-xs"
      data-evidence-module={evidence.moduleId}
    >
      <span className="truncate text-muted-foreground">
        {evidence.series ? `${evidence.figure} · ${evidence.series}` : evidence.figure}
      </span>
      <span className="font-mono text-[var(--live-ink)] tabular-nums">
        {evidenceValue(evidence.value, locale)}
      </span>
      {evidence.t ? (
        <span className="text-muted-foreground">{formatLiveDate(evidence.t, locale)}</span>
      ) : null}
      {evidence.against != null ? (
        <span className="text-muted-foreground">
          {t('live_suggestions_against', { value: evidenceValue(evidence.against, locale) })}
        </span>
      ) : null}
    </li>
  );
}

function SuggestionRow({
  suggestion,
  index,
  locale,
  onDecide,
  pending,
}: {
  suggestion: LiveCanvasSuggestion;
  index: number;
  locale: ArchetypeLocale;
  onDecide: (decision: LiveSuggestionDecision) => void;
  pending: boolean;
}) {
  const t = useTranslations('dashboard');
  const reduce = useReducedMotion();
  return (
    <motion.li
      animate={{ opacity: 1, y: 0 }}
      className="group flex min-w-0 flex-col gap-1.5 rounded-lg px-2 py-2 transition-colors duration-[var(--live-motion-enter)] hover:bg-[var(--live-surface)] sm:flex-row sm:items-start sm:gap-4"
      data-suggestion-id={suggestion.id}
      data-suggestion-kind={suggestion.kind}
      data-testid="live-suggestion"
      exit={reduce ? undefined : { opacity: 0, y: -LIVE_ENTER_RISE / 2 }}
      initial={reduce ? false : { opacity: 0, y: LIVE_ENTER_RISE }}
      layout={!reduce}
      transition={{
        duration: LIVE_DURATION.enter,
        ease: LIVE_EASE.enter,
        delay: enterDelay(index),
      }}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-muted-foreground text-xs">
          {t(SIGNAL_KEY[suggestion.signal])}
          {' · '}
          {t(KIND_KEY[suggestion.kind])}
        </p>
        <p
          className="text-[var(--live-ink)] text-sm leading-snug"
          data-testid="live-suggestion-reason"
        >
          {suggestion.reason}
        </p>
        {suggestion.evidence.length > 0 ? (
          <ul
            aria-label={t('live_suggestions_evidence')}
            className="flex flex-wrap gap-x-4 gap-y-0.5"
            data-testid="live-suggestion-evidence"
          >
            {suggestion.evidence.map((evidence) => (
              <Evidence
                evidence={evidence}
                key={`${evidence.moduleId}:${evidence.figure}:${evidence.t ?? ''}:${evidence.series ?? ''}`}
                locale={locale}
              />
            ))}
          </ul>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          className="text-[var(--live-primary)]"
          data-testid="live-suggestion-accept"
          disabled={pending}
          onClick={() => onDecide('accept')}
          size="xs"
          variant="ghost"
        >
          {t('live_suggestions_accept')}
        </Button>
        <Button
          className="text-muted-foreground"
          data-testid="live-suggestion-dismiss"
          disabled={pending}
          onClick={() => onDecide('dismiss')}
          size="xs"
          variant="ghost"
        >
          {t('live_suggestions_dismiss')}
        </Button>
      </div>
    </motion.li>
  );
}

export type SuggestionsStripProps = {
  brandId: string;
  /** Called once the Backend recorded a decision (an accept's modules are already in the cache). */
  onDecided?: (suggestion: LiveCanvasSuggestion, decision: LiveSuggestionDecision) => void;
  className?: string;
};

export function SuggestionsStrip({ brandId, onDecided, className }: SuggestionsStripProps) {
  const t = useTranslations('dashboard');
  const locale = useArchetypeLocale();
  const toast = useToastContext();
  const suggestions = useLiveSuggestions(brandId, locale);
  const decide = useDecideLiveSuggestion(brandId);
  const open = suggestions.data ?? [];
  if (open.length === 0) return null;

  const onDecide = (suggestion: LiveCanvasSuggestion, decision: LiveSuggestionDecision) =>
    decide.mutate(
      { id: suggestion.id, decision },
      {
        onSuccess: () => onDecided?.(suggestion, decision),
        onError: () =>
          toast?.show({
            title: t(
              decision === 'accept'
                ? 'live_suggestions_accept_failed'
                : 'live_suggestions_dismiss_failed',
            ),
            variant: 'error',
          }),
      },
    );

  return (
    <section
      aria-label={t('live_suggestions_title')}
      className={cn('flex min-w-0 flex-col gap-1', className)}
      data-testid="live-suggestions"
    >
      <h2 className="flex items-center gap-1.5 px-2 font-medium text-muted-foreground text-xs">
        <Sparkles aria-hidden="true" className="size-3.5 text-[var(--live-primary)]" />
        {t('live_suggestions_title')}
      </h2>
      <ul className="flex min-w-0 flex-col">
        <AnimatePresence initial={false}>
          {open.map((suggestion, index) => (
            <SuggestionRow
              index={index}
              key={suggestion.id}
              locale={locale}
              onDecide={(decision) => onDecide(suggestion, decision)}
              pending={decide.isPending && decide.variables?.id === suggestion.id}
              suggestion={suggestion}
            />
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}

export type SuggestionMarkerProps = {
  suggestion: Pick<LiveCanvasSuggestion, 'id' | 'kind' | 'reason'>;
  className?: string;
};

/** "Sugerido: …" — one quiet line a module frame shows when a suggestion targets the module. */
export function SuggestionMarker({ suggestion, className }: SuggestionMarkerProps) {
  const t = useTranslations('dashboard');
  const line = t('live_suggestions_marker', { reason: suggestion.reason });
  return (
    <p
      className={cn('flex min-w-0 items-center gap-1.5 text-xs', className)}
      data-suggestion-id={suggestion.id}
      data-suggestion-kind={suggestion.kind}
      data-testid="live-suggestion-marker"
      title={line}
    >
      <span
        aria-hidden="true"
        className="size-1.5 shrink-0 rounded-full bg-[var(--live-primary)]"
      />
      <span className="min-w-0 truncate text-[var(--live-ink-muted)]">{line}</span>
    </p>
  );
}

export type ModuleSuggestionMarkerProps = {
  brandId: string;
  moduleId: string;
  className?: string;
};

/** The marker for one module, from the brand's suggestions read; nothing when none targets it. */
export function ModuleSuggestionMarker({
  brandId,
  moduleId,
  className,
}: ModuleSuggestionMarkerProps) {
  const locale = useArchetypeLocale();
  const suggestions = useLiveSuggestions(brandId, locale);
  const suggestion = suggestionForModule(suggestions.data ?? [], moduleId);
  if (!suggestion) return null;
  return <SuggestionMarker className={className} suggestion={suggestion} />;
}
