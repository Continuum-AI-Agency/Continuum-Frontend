// How long a studio turn is on the wire, and the composer limit that keeps a longer one in the box.
// Jaina's facade takes a studio question up to JAINA_STUDIO_TURN_QUERY_MAX characters: what was
// typed, plus the pasted text and the creative preferences the turn carries. A longer draft never
// leaves the browser, so the reader keeps it where they can shorten it.

import { JAINA_STUDIO_TURN_QUERY_MAX } from '@continuum/contracts';
import type { Attachment } from '@/components/chat/attachments';
import {
  buildAgentAttachmentContext,
  buildInlineTextContextBlock,
} from '@/components/chat/attachmentReferences';
import type { PromptInputLimit } from '@/components/chat/prompt-input';

/** The user message a studio turn sends: what was typed, the pasted text, the preferences. */
export function studioWireMessage(
  content: string,
  attachments: readonly Attachment[],
  preferences: string,
): string {
  const pasted = buildInlineTextContextBlock(
    buildAgentAttachmentContext(attachments, 'organic').inlineTexts,
  );
  return [content, pasted, preferences].filter(Boolean).join('\n\n');
}

/** The studio composer's limit: the facade's cap, measured on the message the turn would send. */
export function studioTurnLimit(
  preferences: string,
  notice: PromptInputLimit['notice'],
): PromptInputLimit {
  return {
    max: JAINA_STUDIO_TURN_QUERY_MAX,
    measure: (text, attachments) => studioWireMessage(text, attachments, preferences).trim().length,
    notice,
  };
}
