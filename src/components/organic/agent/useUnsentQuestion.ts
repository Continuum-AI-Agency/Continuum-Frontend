// The studio's side of ./unsentDraft: what a question refused for an expired session puts back in
// the composer (its typed words and its pasted text blocks), what the tab keeps for the trip to
// sign in again, and what «Reintentar» does with that copy once the question is sent: it takes it
// back out of the box, as far as the box still holds it as it came back.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Attachment } from '@/components/chat/attachments';
import type { ChatAttachmentsController } from '@/components/chat/useChatAttachments';
import {
  dropUnsentDraft,
  keepUnsentDraft,
  refusedSignedOut,
  restoredCopyLeft,
  takeUnsentDraft,
  type UnsentDraft,
  unsentDraftOf,
} from './unsentDraft';

type UnsentQuestionParams = {
  brandId: string;
  /** The conversation on screen. */
  sessionId: string | null;
  attachments: Pick<ChatAttachmentsController, 'files' | 'addInlineText' | 'remove'>;
  /** Drops text into the composer (the panel's queued text). */
  putText: (text: string) => void;
};

export function useUnsentQuestion({
  brandId,
  sessionId,
  attachments,
  putText,
}: UnsentQuestionParams) {
  // Conversations whose refused question this page already put back: the tab's copy is not read
  // into the box a second time.
  const putBackHere = useRef(new Set<string>());
  const restored = useRef(new Map<string, UnsentDraft>());
  const [withdrawText, setWithdrawText] = useState<string | null>(null);
  const filesNow = useRef(attachments.files);
  filesNow.current = attachments.files;
  const { addInlineText, remove } = attachments;

  const putBack = useCallback(
    (id: string, draft: UnsentDraft) => {
      restored.current.set(id, draft);
      if (draft.text) putText(draft.text);
      for (const block of draft.pasted) addInlineText(block);
    },
    [putText, addInlineText],
  );

  // Back from signing in: the question kept for this conversation is in the box again.
  useEffect(() => {
    if (!sessionId || putBackHere.current.has(sessionId)) return;
    const kept = takeUnsentDraft(brandId, sessionId);
    if (kept) putBack(sessionId, kept);
  }, [brandId, sessionId, putBack]);

  /** A new question leaves the conversation: nothing kept or put back is pending any more. */
  const sending = useCallback(
    (id: string) => {
      dropUnsentDraft(brandId, id);
      restored.current.delete(id);
    },
    [brandId],
  );

  /** Refused for an expired session: the question goes back to the box and is kept for the tab. */
  const refused = useCallback(
    (id: string, value: string, given: readonly Attachment[]) => {
      const draft = unsentDraftOf(value, given);
      keepUnsentDraft(brandId, id, draft);
      putBackHere.current.add(id);
      putBack(id, draft);
    },
    [brandId, putBack],
  );

  /** «Reintentar» resends: the tab's copy goes until the answer says otherwise. */
  const retrying = useCallback(
    (id: string, shown: string): UnsentDraft => {
      dropUnsentDraft(brandId, id);
      return restored.current.get(id) ?? { text: shown, pasted: [] };
    },
    [brandId],
  );

  /** How «Reintentar» ended: refused again, the copy stays kept; sent, it leaves the box. */
  const retried = useCallback(
    (id: string, draft: UnsentDraft, result: { error?: string }) => {
      if (refusedSignedOut(result)) {
        keepUnsentDraft(brandId, id, draft);
        return;
      }
      if (result.error) return;
      const copy = restored.current.get(id);
      if (!copy) return;
      restored.current.delete(id);
      const left = restoredCopyLeft(copy, filesNow.current);
      if (left.text) setWithdrawText(left.text);
      for (const attachmentId of left.attachmentIds) remove(attachmentId);
    },
    [brandId, remove],
  );

  const withdrawn = useCallback(() => setWithdrawText(null), []);

  return { sending, refused, retrying, retried, withdrawText, withdrawn };
}
