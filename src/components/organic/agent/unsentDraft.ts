// A question the facade refused because the session expired never reached the conversation: it is
// only in this tab. The studio puts it back in the composer (the typed words, and each block of
// text that was pasted as an attachment) and keeps a copy for the tab, so signing in again (a trip
// to /login and back) finds it in the box instead of losing it. sessionStorage is per tab and every
// access is guarded: without it the question is still put back, just not kept.
//
// Once «Reintentar» sends that same question, the copy put back has done its job: the studio takes
// it out of the box again, but only what is still there as it came back (`restoredCopyLeft`).

import type { Attachment } from '@/components/chat/attachments';
import { PASTED_TEXT_ONLY_PROMPT } from '@/components/chat/prompt-input';
import { AGENT_NOTICE_TEXT } from './agentNotices';

/** What a refused question puts back: the words typed and each pasted text block. */
export type UnsentDraft = { text: string; pasted: string[] };

const keyOf = (brandId: string, sessionId: string) => `organic.unsent:${brandId}:${sessionId}`;

/** The turn ended refused for an expired session: its text has to go back to the composer. */
export const refusedSignedOut = (result: { error?: string } | undefined): boolean =>
  result?.error === AGENT_NOTICE_TEXT.turn_signed_out;

const pastedTexts = (attachments: readonly Attachment[]): string[] =>
  attachments.flatMap((attachment) =>
    attachment.kind === 'inline-text' && attachment.status === 'ready' && attachment.text
      ? [attachment.text]
      : [],
  );

/**
 * The question as the person gave it. A paste sent with nothing typed goes out with the composer's
 * stand-in sentence, which is not theirs: it does not come back.
 */
export function unsentDraftOf(value: string, attachments: readonly Attachment[]): UnsentDraft {
  const pasted = pastedTexts(attachments);
  const typed = value.trim();
  return { text: pasted.length > 0 && typed === PASTED_TEXT_ONLY_PROMPT ? '' : typed, pasted };
}

export function keepUnsentDraft(brandId: string, sessionId: string, draft: UnsentDraft): void {
  try {
    window.sessionStorage.setItem(keyOf(brandId, sessionId), JSON.stringify(draft));
  } catch {
    // No storage (private mode, blocked): the question is in the box all the same.
  }
}

/** A kept copy as this tab wrote it; one kept before pasted text came back is the bare text. */
function parseKept(raw: string): UnsentDraft | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null && 'text' in parsed) {
      const { text, pasted } = parsed as { text: unknown; pasted?: unknown };
      const blocks = Array.isArray(pasted)
        ? pasted.filter((block): block is string => typeof block === 'string' && block !== '')
        : [];
      const draft = { text: typeof text === 'string' ? text : '', pasted: blocks };
      return draft.text || draft.pasted.length > 0 ? draft : null;
    }
  } catch {
    // Not JSON: the copy is the typed text alone.
  }
  return { text: raw, pasted: [] };
}

/** The kept question of this conversation, once: reading it forgets it. */
export function takeUnsentDraft(brandId: string, sessionId: string): UnsentDraft | null {
  try {
    const key = keyOf(brandId, sessionId);
    const raw = window.sessionStorage.getItem(key);
    window.sessionStorage.removeItem(key);
    return raw ? parseKept(raw) : null;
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

/**
 * What is left in the composer of a copy put back: the typed words to take back (the composer
 * empties only while it still holds exactly them) and the pasted blocks still there, each one
 * taken once, so a block pasted again since stays.
 */
export function restoredCopyLeft(
  restored: UnsentDraft,
  files: readonly Attachment[],
): { text: string | null; attachmentIds: string[] } {
  const waiting = [...restored.pasted];
  const attachmentIds: string[] = [];
  for (const file of files) {
    if (file.kind !== 'inline-text' || file.text === undefined) continue;
    const at = waiting.indexOf(file.text);
    if (at === -1) continue;
    waiting.splice(at, 1);
    attachmentIds.push(file.id);
  }
  return { text: restored.text || null, attachmentIds };
}
