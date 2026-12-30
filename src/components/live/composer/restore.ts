// The Live chat after a reload or "Continue session": the conversation is one thread, and the
// facade reads it from both runtimes' stores as one (`lib/jaina/threads.ts`). The chat gets Jaina's
// messages back in the AI SDK's shape and the person's turns, in the order they were asked.
//
// Pure, except `fetchChatHistory`, which is the thread read.

import type { JainaTurnUIMessage } from '@/hooks/useJainaTurnChat';
import { fetchThreadHistory } from '@/lib/jaina/threads';
import type { ChatTurn } from './transcript';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const silent = (metadata: unknown) => isRecord(metadata) && metadata.silent === true;
const authorOf = (metadata: unknown): { name: string | null } | undefined => {
  const author = isRecord(metadata) ? metadata.author : undefined;
  if (!isRecord(author)) return undefined;
  return { name: typeof author.name === 'string' && author.name ? author.name : null };
};

const textOf = (message: JainaTurnUIMessage): string =>
  (message.parts as Array<{ type: string; text?: string }>)
    .map((part) => (part.type === 'text' ? (part.text ?? '') : ''))
    .join('')
    .trim();

export type ChatHistory = { messages: JainaTurnUIMessage[] };

/** The chat's turns, in the order they were asked: one per visible user message. */
export function turnsOfHistory(history: ChatHistory): ChatTurn[] {
  return history.messages
    .filter((message) => message.role === 'user' && !silent(message.metadata))
    .map((message, index): ChatTurn => {
      const author = authorOf(message.metadata);
      return {
        kind: 'turn',
        id: `restored:${index}`,
        text: textOf(message),
        status: 'sent',
        index,
        restored: true,
        ...(author ? { author } : {}),
      };
    });
}

/** One conversation's history. A history that cannot be read is an empty one. */
export async function fetchChatHistory(params: {
  brandId: string;
  adAccountId: string | null;
  sessionId: string;
}): Promise<ChatHistory> {
  const thread = await fetchThreadHistory(params);
  return { messages: thread.messages };
}
