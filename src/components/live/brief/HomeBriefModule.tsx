'use client';

// The "Resumen de Jaina" module (catalog `home-brief`): the brief's own body (the narrative
// archetype, handed in by the registry so this file does not import it back), then always three
// buttons — the questions that used to sit in the chat as "Para preguntar ahora", and the actions
// waiting on the owner. This module is their one home; the chat shows them only when the canvas
// has no brief.
//
// What a button does comes from the Live shell (BriefPromptsProvider): ask in the session, or open
// the approval surface. Without a shell (a gallery, a preview) it falls back to the archetype
// actions every module uses: a question becomes an `ask`, an action places its module.

import type { LiveSuggestOpen } from '@continuum/contracts';
import { useMemo } from 'react';
import { useArchetypeAction } from '../archetypes/actions';
import type { ArchetypeRenderer, ArchetypeRendererProps } from '../archetypes/types';
import { type LiveContextValue, useOptionalLiveContext } from '../shell/LiveContext';
import {
  type BriefPromptHandlers,
  BriefPrompts,
  useBriefPromptHandlers,
} from '../suggest/BriefPrompts';
import { useSuggestLocale } from '../suggest/copy';

export type HomeBriefModuleProps = ArchetypeRendererProps & {
  /** The archetype body the brief's text draws with (the registry passes `narrative`). */
  body: ArchetypeRenderer;
};

function useFallbackHandlers(props: ArchetypeRendererProps): BriefPromptHandlers {
  const act = useArchetypeAction(props.module);
  const locale = useSuggestLocale();
  return useMemo(
    () => ({
      onAsk: (prompt) =>
        act({ label: prompt.text[locale], kind: 'ask', value: prompt.text[locale] }),
      onOpen: (open: LiveSuggestOpen) => {
        if (open.kind === 'module' && open.type)
          act({ label: open.type, kind: 'execute', value: open.type });
      },
    }),
    [act, locale],
  );
}

/** The three buttons alone, for a body that draws the brief's text itself (the shell's BriefHeadline). */
export function HomeBriefPrompts({
  layout,
  ...props
}: ArchetypeRendererProps & { layout?: 'row' | 'column' }) {
  const live = useOptionalLiveContext();
  // Outside the Live shell (a shared snapshot, a gallery) nothing can ask or approve: no buttons.
  return live ? <ShellBriefPrompts {...props} live={live} layout={layout} /> : null;
}

function ShellBriefPrompts({
  live,
  layout,
  ...props
}: ArchetypeRendererProps & { live: LiveContextValue; layout?: 'row' | 'column' }) {
  const { brandId, offline } = live;
  const shell = useBriefPromptHandlers();
  const fallback = useFallbackHandlers(props);
  const handlers = shell ?? fallback;
  return (
    <BriefPrompts
      brandId={brandId}
      offline={offline}
      onAsk={handlers.onAsk}
      onOpen={handlers.onOpen}
      layout={layout}
    />
  );
}

export function HomeBriefModule({ body: Body, ...props }: HomeBriefModuleProps) {
  return (
    <div className="flex min-h-0 flex-col gap-3" data-testid="home-brief-module">
      <div className="min-h-0 flex-1">
        <Body {...props} />
      </div>
      <HomeBriefPrompts {...props} />
    </div>
  );
}
