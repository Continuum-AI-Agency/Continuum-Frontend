'use client';

// What the agent is reading while a turn works, one line per step ("Leyó campañas de Google"),
// a check on each finished one and a spinner on what still runs. When the turn is done the steps
// fold into one line ("Leyó 3 fuentes") that opens them again (owner, 2026-12-16).

import { useState } from 'react';
import { Check, ChevronRight } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useChatCopy, useChatLocale } from './copy';
import { turnSteps } from './steps';

const SPINNER =
  'size-3 shrink-0 rounded-full border-2 border-border border-t-primary motion-safe:animate-spin';

export function TurnSteps({
  tools,
  callTitles = [],
  pending = [],
  working,
  writing,
  workingLabel,
}: {
  tools: readonly string[];
  /** The calls the turn read, by title: their step names them, and so does the folded line. */
  callTitles?: readonly string[];
  pending?: readonly string[];
  /** The turn is still running. */
  working: boolean;
  /** Its answer has started to arrive (no "preparing" line then). */
  writing: boolean;
  /** What the turn is reading before any step came back (the facade's route says it at once). */
  workingLabel?: string;
}) {
  const copy = useChatCopy();
  const locale = useChatLocale();
  const [open, setOpen] = useState(false);
  const steps = turnSteps(tools, pending, locale, callTitles);
  if (!working && steps.length === 0) return null;
  const list = (
    <ul className="flex flex-col gap-1" data-testid="live-chat-steps">
      {steps.map((step) => (
        <li
          className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground"
          data-done={step.done ? 'true' : 'false'}
          data-testid="live-chat-step"
          key={step.label}
        >
          {step.done || !working ? (
            <Check aria-hidden="true" className="size-3 shrink-0 text-success-ink" />
          ) : (
            <span aria-hidden="true" className={SPINNER} />
          )}
          {step.label}
        </li>
      ))}
      {working && !writing && steps.every((step) => step.done) ? (
        <li
          className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground"
          data-testid="live-chat-working"
        >
          <span aria-hidden="true" className={SPINNER} />
          {steps.length === 0 && workingLabel ? workingLabel : copy.stepsWorking}
        </li>
      ) : null}
    </ul>
  );
  if (working) return <div aria-live="polite">{list}</div>;
  return (
    <div className="flex flex-col gap-1">
      <button
        aria-expanded={open}
        className="inline-flex items-center gap-1 self-start text-[12px] text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
        data-testid="live-chat-steps-toggle"
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        <ChevronRight
          aria-hidden="true"
          className={cn('size-3 transition-transform', open && 'rotate-90')}
        />
        {/* A turn that only read calls says which (L6); any other says how many sources. */}
        {steps.length === 1 && callTitles.length > 0
          ? steps[0]?.label
          : copy.stepsDone(steps.length)}
      </button>
      {open ? list : null}
    </div>
  );
}
