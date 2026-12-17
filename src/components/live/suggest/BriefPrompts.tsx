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
// Open canvas: no border, no box. Each button is a line — violet icon, the words, one line of why —
// that takes the soft surface only under the pointer or the focus; nothing moves at rest.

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
}: BriefPromptsProps) {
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
        <LiveLoading className="grid gap-2 @xl:grid-cols-3" label={t('live_brief_prompts_loading')}>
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
      aria-label={t('live_brief_prompts_label')}
    >
      <ul className="grid gap-x-4 gap-y-0.5 @xl:grid-cols-3">
        {prompts.map((prompt) => {
          const action = prompt.kind === 'action';
          const Icon = action ? ArrowUpRight : MessageCircleQuestionMark;
          const why = prompt.because?.[locale] ?? (action ? t('live_brief_prompt_action') : null);
          return (
            <li key={prompt.id} className="min-w-0">
              <button
                type="button"
                className={cn(
                  '-mx-2 flex h-full w-[calc(100%+1rem)] flex-col gap-0.5 rounded-[var(--live-radius-md)] bg-transparent px-2 py-1.5 text-left pointer-coarse:min-h-[44px] transition-colors duration-[var(--live-motion-enter)] motion-reduce:transition-none',
                  'hover:bg-[var(--live-surface)] focus-visible:bg-[var(--live-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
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
