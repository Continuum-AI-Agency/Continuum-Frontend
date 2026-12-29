// A question the facade refused because the session expired never reached the conversation: it is
// only in this tab. The studio puts it back in the composer and keeps a copy for the tab, so signing
// in again (a trip to /login and back) finds it in the box instead of losing it. sessionStorage is
// per tab and every access is guarded: without it the text is still put back, just not kept.

import { AGENT_NOTICE_TEXT } from './agentNotices';

const keyOf = (brandId: string, sessionId: string) => `organic.unsent:${brandId}:${sessionId}`;

/** The turn ended refused for an expired session: its text has to go back to the composer. */
export const refusedSignedOut = (result: { error?: string } | undefined): boolean =>
  result?.error === AGENT_NOTICE_TEXT.turn_signed_out;

export function keepUnsentDraft(brandId: string, sessionId: string, text: string): void {
  try {
    window.sessionStorage.setItem(keyOf(brandId, sessionId), text);
  } catch {
    // No storage (private mode, blocked): the text is in the box all the same.
  }
}

/** The kept question of this conversation, once: reading it forgets it. */
export function takeUnsentDraft(brandId: string, sessionId: string): string | null {
  try {
    const key = keyOf(brandId, sessionId);
    const text = window.sessionStorage.getItem(key);
    window.sessionStorage.removeItem(key);
    return text || null;
  } catch {
    return null;
  }
}

export function dropUnsentDraft(brandId: string, sessionId: string): void {
  try {
    window.sessionStorage.removeItem(keyOf(brandId, sessionId));
  } catch {
    // Nothing kept, nothing to drop.
  }
}
