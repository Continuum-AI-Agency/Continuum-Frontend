import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { ConversationMessage } from './types';

/**
 * The transcript for views that do not read the answer being written. Its array keeps its identity
 * while only that answer's text grows, so what they derive is not rebuilt on every paint.
 */
export function useTranscriptShape(
  messages: ConversationMessage[],
  streamingMessageId: string | null,
): ConversationMessage[] {
  const streaming = messages.find((message) => message.id === streamingMessageId);
  const { toolCalls, uiCards } = streaming ?? {};
  const shape = useMemo(
    (): ConversationMessage | null =>
      streamingMessageId
        ? { id: streamingMessageId, role: 'assistant', content: '', toolCalls, uiCards }
        : null,
    [streamingMessageId, toolCalls, uiCards],
  );
  const shaped = useShallow((all: ConversationMessage[]) =>
    shape ? all.map((message) => (message.id === shape.id ? shape : message)) : all,
  );
  return shaped(messages);
}
