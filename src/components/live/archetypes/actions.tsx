'use client';

// What happens when someone presses an action a renderer offers (a row's action, an alert's
// actions, an envelope's fix, a questionnaire answer). Renderers do not know the shell: the Live
// shell wraps the canvas in <ArchetypeActionsProvider> and decides (send a Live op, hand a prompt
// to the chat, open an executable module, save an answer to brand knowledge). Without a provider
// an `href` action still navigates, and every other action is announced as a DOM event on window
// (`continuum:live-action`, `continuum:live-answer`) so nothing a person presses is lost.

import type { LiveAction, LiveFix, LiveModule } from '@continuum/contracts';
import { createContext, type ReactNode, useCallback, useContext, useMemo } from 'react';

export const LIVE_ACTION_EVENT = 'continuum:live-action';
export const LIVE_ANSWER_EVENT = 'continuum:live-answer';

export type ArchetypeAnswer = { questionKey: string; answer: string };

export type ArchetypeActions = {
  onAction?: (module: LiveModule, action: LiveAction) => void;
  onAnswer?: (module: LiveModule, answer: ArchetypeAnswer) => void;
};

const ArchetypeActionsContext = createContext<ArchetypeActions>({});

export function ArchetypeActionsProvider({
  value,
  children,
}: {
  value: ArchetypeActions;
  children: ReactNode;
}) {
  return (
    <ArchetypeActionsContext.Provider value={value}>{children}</ArchetypeActionsContext.Provider>
  );
}

/** An envelope fix as an action: a route, a prompt for the chat, or a catalog type to open. */
export function fixToAction(fix: LiveFix): LiveAction {
  if (fix.action.startsWith('/')) return { label: fix.label, kind: 'href', value: fix.action };
  if (fix.action.startsWith('ask:')) {
    const prompt = fix.action.slice('ask:'.length).trim();
    return { label: fix.label, kind: 'ask', value: prompt || fix.label };
  }
  return { label: fix.label, kind: 'execute', value: fix.action };
}

function announce(name: string, detail: unknown) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

export function useArchetypeAction(module: LiveModule) {
  const { onAction } = useContext(ArchetypeActionsContext);
  return useCallback(
    (action: LiveAction) => {
      if (onAction) onAction(module, action);
      else announce(LIVE_ACTION_EVENT, { moduleId: module.id, action });
    },
    [module, onAction],
  );
}

export function useArchetypeAnswer(module: LiveModule) {
  const { onAnswer } = useContext(ArchetypeActionsContext);
  return useCallback(
    (answer: ArchetypeAnswer) => {
      if (onAnswer) onAnswer(module, answer);
      else announce(LIVE_ANSWER_EVENT, { moduleId: module.id, ...answer });
    },
    [module, onAnswer],
  );
}

/** Whether a provider handles actions (an href then still navigates through the provider). */
export function useHasActionHandler(): boolean {
  const { onAction } = useContext(ArchetypeActionsContext);
  return useMemo(() => Boolean(onAction), [onAction]);
}
