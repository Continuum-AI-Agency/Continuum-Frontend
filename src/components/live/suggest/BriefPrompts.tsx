'use client';

// The three buttons under Jaina's brief (catalog `home-brief`): what waits on the owner first, then
// what to ask. Always exactly three. The Backend ranks and fills them (`prompts` on the questions
// read); when it answers without them — an older Backend, a failed read, a gallery with no Backend —
// the same contracts rule fills three from the questions it has and the brief's standing ones, so
// the row never shrinks and never shows a figure nobody read.
//
// An action only OPENS the surface where the owner decides (the decisions queue, a reconnect
// form); it never changes an ad (owner rule: AI suggests, owner approves). A question is asked in
// a session, the same path the chat's suggested questions take.
//
// Two layouts. `row` (a narrow card, a shared snapshot): three lines under the brief, each a violet
// icon, the words and one line of why, taking the soft surface only under the pointer or focus.
// `column` (Now's brief, wide enough): a column at the brief's right titled "Consultas sugeridas",
// each prompt a white card that reads as something to press (owner, 2026-12-17: "que se note más
// que son consultas sugeridas para invitar al usuario a que las use").

import {
  composeLiveBriefPrompts,
  LIVE_BRIEF_PROMPTS,
  type LiveBriefPrompt,
  type LiveBriefQuestionPrompt,
  type LiveSuggestOpen,
} from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { createContext, type ReactNode, useContext } from 'react';
import { ArrowUpRight, MessageCircleQuestionMark } from '@/components/icons';
import { cn } from '@/lib/utils';
import { LiveLoading, LiveShimmer } from '../states/LiveStates';
import { useSuggestedQuestions } from './api';
import { useSuggestLocale } from './copy';

export type BriefPromptHandlers = {
  /** Opens a session with the question and arms its module. */
  onAsk: (prompt: LiveBriefQuestionPrompt) => void;
  /** Opens the approval or fix surface an action names. */
  onOpen: (open: LiveSuggestOpen) => void;
};

const BriefPromptHandlersContext = createContext<BriefPromptHandlers | null>(null);

/** The Live shell says what asking and opening do; a module renderer reads it. */
export function BriefPromptsProvider({
  value,
  children,
}: {
  value: BriefPromptHandlers;
  children: ReactNode;
}) {
  return (
    <BriefPromptHandlersContext.Provider value={value}>
      {children}
    </BriefPromptHandlersContext.Provider>
  );
}

export function useBriefPromptHandlers(): BriefPromptHandlers | null {
  return useContext(BriefPromptHandlersContext);
}

/** Three prompts from whatever the read gave: the Backend's own, else the shared fill rule. */
export function briefPromptsOf(
  data:
    | {
        questions: Parameters<typeof composeLiveBriefPrompts>[0]['questions'];
        prompts?: LiveBriefPrompt[];
      }
    | undefined,
): LiveBriefPrompt[] {
  if (data?.prompts?.length === LIVE_BRIEF_PROMPTS) return data.prompts;
  return composeLiveBriefPrompts({
    actions: [],
    questions: data?.questions ?? [],
    moduleTypes: [],
  });
}

export type BriefPromptsProps = BriefPromptHandlers & {
  brandId: string;
  layout?: 'row' | 'column';
  /** No Backend behind the page (a gallery, a preview): draw the standing prompts, never fetch. */
  offline?: boolean;
  className?: string;
};

export function BriefPrompts({
  brandId,
  offline = false,
  onAsk,
  onOpen,
  className,
  layout = 'row',
}: BriefPromptsProps) {
  const column = layout === 'column';
  const t = useTranslations('dashboard');
  const locale = useSuggestLocale();
  const read = useSuggestedQuestions(brandId, !offline);

  if (!offline && read.isPending) {
    return (
      <section
        className={cn('@container', className)}
        data-testid="brief-prompts"
        data-state="loading"
        aria-busy="true"
      >
        <LiveLoading
          className={cn('grid gap-2', !column && '@xl:grid-cols-3')}
          label={t('live_brief_prompts_loading')}
        >
          <LiveShimmer className="h-11" />
          <LiveShimmer className="h-11" />
          <LiveShimmer className="h-11" />
        </LiveLoading>
      </section>
    );
  }

  const prompts = briefPromptsOf(read.data);
  return (
    <section
      className={cn('@container', className)}
      data-testid="brief-prompts"
      data-state="ready"
      data-layout={layout}
      aria-label={column ? undefined : t('live_brief_prompts_label')}
      aria-labelledby={column ? `${brandId}-brief-prompts` : undefined}
    >
      {column ? (
        <h3
          id={`${brandId}-brief-prompts`}
          className="mb-2 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--live-ink-muted)]"
        >
          {t('live_brief_prompts_title')}
        </h3>
      ) : null}
      <ul className={column ? 'flex flex-col gap-2' : 'grid gap-x-4 gap-y-0.5 @xl:grid-cols-3'}>
        {prompts.map((prompt) => {
          const action = prompt.kind === 'action';
          const Icon = action ? ArrowUpRight : MessageCircleQuestionMark;
          const why = prompt.because?.[locale] ?? (action ? t('live_brief_prompt_action') : null);
          return (
            <li key={prompt.id} className="min-w-0">
              <button
                type="button"
                className={cn(
                  'flex h-full flex-col gap-0.5 text-left pointer-coarse:min-h-[44px] transition-colors duration-[var(--live-motion-enter)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                  column
                    ? 'w-full rounded-[var(--live-radius-md)] border border-[var(--live-line)] bg-[var(--live-surface)] px-3 py-2 shadow-[var(--live-chrome-shadow)] hover:border-[var(--live-primary)]'
                    : '-mx-2 w-[calc(100%+1rem)] rounded-[var(--live-radius-md)] bg-transparent px-2 py-1.5 hover:bg-[var(--live-surface)] focus-visible:bg-[var(--live-surface)]',
                )}
                onClick={() => (prompt.kind === 'action' ? onOpen(prompt.open) : onAsk(prompt))}
                data-testid="brief-prompt"
                data-kind={prompt.kind}
              >
                <span className="flex items-start gap-2 text-sm font-medium leading-snug text-[var(--live-ink)]">
                  <Icon
                    className="mt-0.5 size-4 shrink-0 text-[var(--live-primary)]"
                    aria-hidden="true"
                  />
                  <span className="min-w-0">{prompt.text[locale]}</span>
                </span>
                {why ? (
                  <span className="line-clamp-2 pl-6 text-xs leading-snug text-[var(--live-ink-muted)]">
                    {why}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
