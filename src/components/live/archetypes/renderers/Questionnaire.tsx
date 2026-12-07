'use client';

// questionnaire — questions the brand's context is missing, answered with a press of a chip (or a
// line of text when the question allows it). Each answer is handed to the shell (onAnswer), which
// saves it to brand knowledge; the renderer only remembers what was pressed. A small module asks
// one question at a time: the first one still unanswered.

import type { LiveQuestion } from '@continuum/contracts';
import { Check } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useArchetypeAnswer } from '../actions';
import { useArchetypeCopy } from '../copy';
import { ArchetypeRoot } from '../primitives';
import type { ArchetypeViewProps } from '../types';

function Question({
  question,
  onSave,
  compact,
}: {
  question: LiveQuestion;
  onSave: (answer: string) => void;
  compact: boolean;
}) {
  const copy = useArchetypeCopy();
  const inputId = useId();
  const [selected, setSelected] = useState<string | null>(question.answer ?? null);
  const [text, setText] = useState('');
  const [saved, setSaved] = useState<string | null>(question.answer ?? null);
  // A question already answered folds to its answer; "Change" opens it again.
  const [open, setOpen] = useState(!question.answer);
  const answer = text.trim() || selected;
  const save = () => {
    if (!answer) return;
    setSaved(answer);
    setOpen(false);
    onSave(answer);
  };
  if (!open && saved) {
    return (
      <div
        className="flex min-w-0 items-baseline justify-between gap-2"
        data-question-key={question.key}
      >
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="font-medium leading-snug">{question.question}</span>
          <span
            className="inline-flex min-w-0 items-center gap-1 text-muted-foreground text-xs"
            data-answered=""
          >
            <Check
              aria-hidden="true"
              className="size-3 shrink-0 text-emerald-700 dark:text-emerald-300"
            />
            <span className="sr-only">{copy.answered}</span>
            <span className="truncate">{saved}</span>
          </span>
        </div>
        <Button onClick={() => setOpen(true)} size="xs" type="button" variant="ghost">
          {copy.change}
        </Button>
      </div>
    );
  }
  return (
    <fieldset className="flex min-w-0 flex-col gap-2" data-question-key={question.key}>
      <legend className="flex w-full items-start justify-between gap-2 font-medium leading-snug">
        <span>{question.question}</span>
        {saved ? (
          <span
            className="inline-flex shrink-0 items-center gap-1 font-normal text-emerald-700 text-xs dark:text-emerald-300"
            data-answered=""
          >
            <Check aria-hidden="true" className="size-3" />
            {copy.answered}
          </span>
        ) : null}
      </legend>
      {question.why && !compact ? (
        <p className="text-muted-foreground text-xs leading-snug">{question.why}</p>
      ) : null}
      {question.options.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {question.options.map((option) => {
            const pressed = selected === option && !text.trim();
            return (
              <button
                aria-pressed={pressed}
                className={cn(
                  'rounded-full border px-2.5 py-1 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                  pressed
                    ? 'border-primary/40 bg-primary/12 text-foreground'
                    : 'border-border text-muted-foreground hover:text-foreground',
                )}
                key={option}
                onClick={() => {
                  setText('');
                  setSelected(pressed ? null : option);
                }}
                type="button"
              >
                {option}
              </button>
            );
          })}
        </div>
      ) : null}
      {question.allowText ? (
        <div className="flex min-w-0 flex-col gap-1">
          <label className="text-muted-foreground text-xs" htmlFor={inputId}>
            {question.options.length > 0 ? copy.otherAnswer : copy.yourAnswer}
          </label>
          <Input id={inputId} onChange={(event) => setText(event.target.value)} value={text} />
        </div>
      ) : null}
      <div>
        <Button
          disabled={!answer || answer === saved}
          onClick={save}
          size="xs"
          type="button"
          variant="default"
        >
          {copy.send}
        </Button>
      </div>
    </fieldset>
  );
}

export function QuestionnaireView({ module, data, size }: ArchetypeViewProps<'questionnaire'>) {
  const copy = useArchetypeCopy();
  const answer = useArchetypeAnswer(module);
  const compact = size === 'S';
  const firstOpen = data.questions.find((question) => !question.answer) ?? data.questions[0];
  const shown = compact && firstOpen ? [firstOpen] : data.questions;
  return (
    <ArchetypeRoot archetype="questionnaire" size={size}>
      {data.score != null ? (
        <div className="flex items-center gap-2" data-testid="live-context-score">
          <span className="text-muted-foreground text-xs">{copy.contextScore}</span>
          <span
            aria-hidden="true"
            className="block h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
          >
            <span
              className="block h-full rounded-full bg-primary"
              style={{ width: `${data.score}%` }}
            />
          </span>
          <span className="font-medium text-xs tabular-nums">
            {Math.round(data.score)}
            <span className="sr-only">/100</span>
          </span>
        </div>
      ) : null}
      <div className="flex flex-col gap-4">
        {shown.map((question) => (
          <Question
            compact={compact}
            key={question.key}
            onSave={(value) => answer({ questionKey: question.key, answer: value })}
            question={question}
          />
        ))}
      </div>
    </ArchetypeRoot>
  );
}
