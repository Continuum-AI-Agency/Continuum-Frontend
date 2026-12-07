'use client';

// F09 — up to three questions under the summary, each standing on a figure that changed or waits.
// Asking one hands the question (and the module it arms) to the shell, which opens a session with
// it. Fewer than three appear when the data has fewer real things to ask; none when it has none.

import type { LiveSuggestedQuestion } from '@continuum/contracts';
import { MessageCircleQuestion } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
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
        <p className="sr-only">{copy.questionsLoading}</p>
        <div className="grid gap-2 sm:grid-cols-3">
          <Skeleton className="h-16 rounded-lg" />
          <Skeleton className="hidden h-16 rounded-lg sm:block" />
          <Skeleton className="hidden h-16 rounded-lg sm:block" />
        </div>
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
      <h2 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {copy.questionsTitle}
      </h2>
      <ul
        className={cn(
          'grid gap-2',
          // As many columns as questions (up to three), so one question is not a narrow card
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
                'flex h-full w-full flex-col gap-1 rounded-lg border border-border/60 bg-card/50 px-3 py-2 text-left transition-colors',
                'hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
              )}
              onClick={() => onAsk(question)}
              data-testid="suggested-question"
              data-source={question.source.kind}
              data-module={question.module?.type}
            >
              <span className="flex items-start gap-2 text-sm font-medium leading-snug text-foreground">
                <MessageCircleQuestion
                  className="mt-0.5 size-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span className="min-w-0">{question.question[locale]}</span>
              </span>
              <span className="line-clamp-2 pl-6 text-xs leading-snug text-muted-foreground">
                {question.because[locale]}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
