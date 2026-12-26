'use client';

// F09 — up to three questions under the summary, each standing on a figure that changed or waits.
// Asking one hands the question (and the module it arms) to the shell, which opens a session with
// it. Fewer than three appear when the data has fewer real things to ask; none when it has none.
//
// Open canvas (owner decision): no border and no box. Each question is a line — its icon, the
// question, one line of why — that gains the soft surface only under the pointer or the focus.

import type { LiveSuggestedQuestion } from '@continuum/contracts';
import { MessageCircleQuestionMark } from '@/components/icons';
import { cn } from '@/lib/utils';
import { LiveLoading, LiveShimmer } from '../states/LiveStates';
import { useSuggestedQuestions } from './api';
import { useSuggestCopy, useSuggestLocale } from './copy';

export type SuggestedQuestionsProps = {
  brandId: string;
  /** Opens a session with the question and arms its module. */
  onAsk: (question: LiveSuggestedQuestion) => void;
  className?: string;
};

export function SuggestedQuestions({ brandId, onAsk, className }: SuggestedQuestionsProps) {
  const copy = useSuggestCopy();
  const locale = useSuggestLocale();
  const questions = useSuggestedQuestions(brandId);

  if (questions.isPending) {
    return (
      <section
        className={className}
        data-testid="suggested-questions"
        data-state="loading"
        aria-busy="true"
      >
        <LiveLoading className="grid gap-2 sm:grid-cols-3" label={copy.questionsLoading}>
          <LiveShimmer className="h-11" />
          <LiveShimmer className="hidden h-11 sm:block" />
          <LiveShimmer className="hidden h-11 sm:block" />
        </LiveLoading>
      </section>
    );
  }
  // A question list that cannot be read, or has nothing real to ask, takes no space.
  if (questions.isError || questions.data.questions.length === 0) return null;

  return (
    <section
      className={className}
      data-testid="suggested-questions"
      data-state="ready"
      aria-label={copy.questionsTitle}
    >
      <h2 className="mb-1 text-xs font-medium uppercase tracking-wide text-[var(--live-ink-muted)]">
        {copy.questionsTitle}
      </h2>
      <ul
        className={cn(
          'grid gap-x-4 gap-y-0.5',
          // As many columns as questions (up to three), so one question is not a narrow line
          // beside two empty columns.
          questions.data.questions.length === 1 && 'sm:max-w-xl',
          questions.data.questions.length === 2 && 'sm:grid-cols-2',
          questions.data.questions.length >= 3 && 'sm:grid-cols-3',
        )}
      >
        {questions.data.questions.map((question) => (
          <li key={question.id} className="min-w-0">
            <button
              type="button"
              className={cn(
                '-mx-2 flex h-full w-[calc(100%+1rem)] flex-col pointer-coarse:min-h-[44px] gap-0.5 rounded-[var(--live-radius-md)] bg-transparent px-2 py-1.5 text-left transition-colors duration-[var(--live-motion-enter)]',
                'hover:bg-[var(--live-surface)] focus-visible:bg-[var(--live-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
              )}
              onClick={() => onAsk(question)}
              data-testid="suggested-question"
              data-source={question.source.kind}
              data-module={question.module?.type}
            >
              <span className="flex items-start gap-2 text-sm font-medium leading-snug text-[var(--live-ink)]">
                <MessageCircleQuestionMark
                  className="mt-0.5 size-4 shrink-0 text-[var(--live-primary)]"
                  aria-hidden="true"
                />
                <span className="min-w-0">{question.question[locale]}</span>
              </span>
              <span className="truncate pl-6 text-xs leading-snug text-[var(--live-ink-muted)]">
                {question.because[locale]}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
