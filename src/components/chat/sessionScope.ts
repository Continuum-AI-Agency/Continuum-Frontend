// What keeps one conversation's late results out of another, for every agent chat (Organic,
// Jaina, Live). A chat answers asynchronously: a history read, an upload, a dropped turn's error
// can all land after the reader has switched conversation, brand or ad account. Each helper here
// decides, as plain data, whether a late result still belongs to what is on screen.

/** The conversation a chat result belongs to: brand, ad account (when the surface has one), session. */
export type ChatScope = {
  brandId: string | null | undefined;
  accountId?: string | null;
  sessionId: string | null | undefined;
};

/** One stable string per scope, so a scope can key an effect or a ticket. */
export function chatScopeKey(scope: ChatScope): string {
  return [scope.brandId ?? '', scope.accountId ?? '', scope.sessionId ?? ''].join('|');
}

/** Whether a result fetched for `asked` may be applied while `onScreen` is showing. */
export function isSameChatScope(asked: ChatScope, onScreen: ChatScope): boolean {
  return chatScopeKey(asked) === chatScopeKey(onScreen);
}

/** A turn in flight: the conversation it was sent in, and how to tell the sender it was dropped. */
export type PendingDispatch = {
  sessionId: string;
  notify: ((message: string) => void) | undefined;
};

/**
 * Whose failure an error is, taken once: `mine` (the conversation on screen, with the turn's own
 * failure callback when one was sent), or `elsewhere` when the turn in flight was sent in a
 * conversation the reader has since left. That failure is dropped whole, a 402 included: the
 * conversation on screen did not send anything that failed.
 */
export function claimDispatchError(
  ref: { current: PendingDispatch | null },
  currentSessionId: string,
): { owner: 'mine'; notify?: (message: string) => void } | { owner: 'elsewhere' } {
  const pending = ref.current;
  ref.current = null;
  if (pending && pending.sessionId !== currentSessionId) return { owner: 'elsewhere' };
  return { owner: 'mine', notify: pending?.notify };
}
