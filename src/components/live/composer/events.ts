'use client';

// The two window events the chat box listens to:
//   LIVE_ASK_EVENT          "point and ask" (F05, lane P): a module element the person selected and
//                           the question they typed about it → a routed turn carrying the selection.
//   LIVE_RECIPE_CHAT_EVENT  the Recipe (F03/F07, lane R): a change or undo on a module → one line in
//                           the conversation. A rewrite the Backend could not match ('needs_agent')
//                           reaches the chat as a prompt through the shell's ask action instead, so
//                           it is not appended twice.
// Both details are validated here; a malformed event is ignored, never thrown into the page.

import { type LiveLocalized, type LiveSelection, liveSelectionSchema } from '@continuum/contracts';
import { useEffect, useRef } from 'react';
import { LIVE_ASK_EVENT } from '@/components/live/ask/selection';
import { LIVE_RECIPE_CHAT_EVENT } from '@/components/live/recipe/chatNote';

/** One name for the event: the selection layer (components/live/ask) owns it, the chat hears it. */
export { LIVE_ASK_EVENT };

export type LiveAskDetail = { selection: LiveSelection; text: string };
export type RecipeLine = { moduleId: string; brandId: string; note: LiveLocalized };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export function parseAskDetail(detail: unknown): LiveAskDetail | null {
  if (!isRecord(detail)) return null;
  const selection = liveSelectionSchema.safeParse(detail.selection);
  if (!selection.success) return null;
  // The selection layer sends the question on the selection and, in `text`, the selection line
  // plus the question; the chat adds the selection line itself, so the question alone wins.
  const typed = typeof detail.text === 'string' ? detail.text.trim() : '';
  const text = selection.data.question?.trim() || typed;
  return text ? { selection: selection.data, text } : null;
}

export function parseRecipeLine(detail: unknown): RecipeLine | null {
  if (!isRecord(detail) || detail.kind === 'needs_agent') return null;
  const note = detail.note;
  if (
    typeof detail.moduleId !== 'string' ||
    typeof detail.brandId !== 'string' ||
    !isRecord(note) ||
    typeof note.es !== 'string' ||
    typeof note.en !== 'string' ||
    !note.es ||
    !note.en
  ) {
    return null;
  }
  return { moduleId: detail.moduleId, brandId: detail.brandId, note: { es: note.es, en: note.en } };
}

/** Subscribes to both events for one brand; handlers may change without re-subscribing. */
export function useLiveChatEvents(
  brandId: string,
  handlers: { onAsk: (detail: LiveAskDetail) => void; onRecipeLine: (line: RecipeLine) => void },
): void {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onAsk = (event: Event) => {
      const detail = parseAskDetail((event as CustomEvent<unknown>).detail);
      if (detail && detail.selection.brandId === brandId) ref.current.onAsk(detail);
    };
    const onRecipe = (event: Event) => {
      const line = parseRecipeLine((event as CustomEvent<unknown>).detail);
      if (line && line.brandId === brandId) ref.current.onRecipeLine(line);
    };
    window.addEventListener(LIVE_ASK_EVENT, onAsk);
    window.addEventListener(LIVE_RECIPE_CHAT_EVENT, onRecipe);
    return () => {
      window.removeEventListener(LIVE_ASK_EVENT, onAsk);
      window.removeEventListener(LIVE_RECIPE_CHAT_EVENT, onRecipe);
    };
  }, [brandId]);
}
