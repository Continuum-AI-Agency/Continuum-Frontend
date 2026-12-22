'use client';

// One "Complete your context" question: what Continuum asks, the options as chips (or a line of
// text), why it asks, and what it found while reading the brand's platforms. Saving hands the answer
// to the context route, which stores the fact and writes it to brand knowledge. "No es importante"
// closes the question without an answer (owner, 2026-12-17: not every question needs one); it
// counts toward the context ring like an answer and is not asked again.

import type { ContextQuestion } from '@continuum/contracts';
import { Check, Plug, ScanSearch, X } from 'lucide-react';
import { useId, useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { useAnswerContextQuestion } from './api';
import { useContextCopy, useContextLocale } from './copy';

export const INTEGRATIONS_HREF = '/settings?section=integrations';

export function QuestionCard({
  brandId,
  question,
  onAnswered,
}: {
  brandId: string;
  question: ContextQuestion;
  /** The answer was saved: the drawer moves on to the next question. */
  onAnswered?: (questionKey: string) => void;
}) {
  const copy = useContextCopy();
  const locale = useContextLocale();
  const inputId = useId();
  const answerMutation = useAnswerContextQuestion(brandId, locale);
  const [selected, setSelected] = useState<string | null>(null);
  const [text, setText] = useState('');
  const answer = text.trim() || selected;
  const connectable = question.key.startsWith('connect_');

  if (answerMutation.isSuccess) {
    return (
      <div
        className="flex items-center gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5 text-sm text-muted-foreground"
        data-question-key={question.key}
        data-state="saved"
      >
        <Check aria-hidden="true" className="size-4 shrink-0 text-success-ink" />
        <span className="min-w-0 truncate">
          <span className="font-medium text-foreground">{answerMutation.variables?.answer}</span>
          <span aria-hidden="true"> · </span>
          {answerMutation.variables?.skip ? copy.skipped : copy.saved}
        </span>
      </div>
    );
  }

  const save = () => {
    if (!answer || answerMutation.isPending) return;
    answerMutation.mutate(
      { questionKey: question.key, answer },
      { onSuccess: () => onAnswered?.(question.key) },
    );
  };
  const skip = () => {
    if (answerMutation.isPending) return;
    answerMutation.mutate(
      { questionKey: question.key, answer: copy.notImportant, skip: true },
      { onSuccess: () => onAnswered?.(question.key) },
    );
  };

  return (
    <article
      className="flex flex-col gap-3 rounded-lg border border-border bg-card px-3.5 py-3"
      data-question-key={question.key}
      data-testid="context-question"
    >
      <div className="flex items-start gap-2">
        <h3 className="min-w-0 flex-1 text-sm font-medium leading-snug text-foreground">
          {question.question[locale]}
        </h3>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          className="-mr-1.5 -mt-0.5 shrink-0 text-muted-foreground pointer-coarse:min-h-[44px]"
          onClick={skip}
          disabled={answerMutation.isPending}
          title={copy.notImportantHint}
          data-testid="context-not-important"
        >
          <X aria-hidden="true" data-icon="inline-start" />
          {copy.notImportant}
        </Button>
      </div>

      <div className="flex gap-2 rounded-md bg-muted/40 px-2.5 py-2 text-xs leading-relaxed text-muted-foreground">
        <ScanSearch aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-foreground/60" />
        <p className="min-w-0">
          <span className="font-medium text-foreground/80">{copy.found}: </span>
          <span data-testid="context-found-while-reading">{question.foundWhileReading}</span>
        </p>
      </div>

      {question.options.length > 0 && (
        <fieldset className="m-0 flex flex-wrap gap-1.5 border-0 p-0">
          <legend className="sr-only">{question.question[locale]}</legend>
          {question.options.map((option) => {
            const value = option[locale];
            const pressed = selected === value && !text.trim();
            return (
              <Button
                key={value}
                type="button"
                size="xs"
                variant={pressed ? 'default' : 'outline'}
                aria-pressed={pressed}
                className={cn('h-auto min-h-6 whitespace-normal py-1 text-left')}
                onClick={() => {
                  setSelected(pressed ? null : value);
                  setText('');
                }}
              >
                {value}
              </Button>
            );
          })}
        </fieldset>
      )}

      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          {copy.freeTextPlaceholder}
        </label>
        <Input
          id={inputId}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={copy.freeTextPlaceholder}
          maxLength={2000}
          className="h-8 text-sm"
        />
        <Button
          type="submit"
          size="sm"
          variant="cta"
          disabled={!answer || answerMutation.isPending}
        >
          {answerMutation.isPending ? copy.saving : copy.save}
        </Button>
        {connectable && (
          <Link
            href={INTEGRATIONS_HREF}
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
          >
            <Plug aria-hidden="true" data-icon="inline-start" />
            {copy.connect}
          </Link>
        )}
      </form>

      {answerMutation.isError && (
        <p className="text-xs text-destructive" role="alert">
          {copy.answerFailed}
        </p>
      )}

      <p className="text-xs leading-relaxed text-muted-foreground">
        <span className="font-medium text-foreground/70">{copy.why}: </span>
        {question.why}
      </p>
    </article>
  );
}
