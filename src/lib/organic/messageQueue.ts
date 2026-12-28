'use client';

import { create } from 'zustand';
import type { Attachment } from '@/components/chat/attachments';
import type { AgentMentionReference } from '@/lib/agent-references';

/**
 * What a person sent while the agent was working and the running turn cannot take: files and
 * references need a turn of their own. Kept per conversation and outside the panel, so leaving
 * the page or switching conversations never loses it; it goes out when that turn ends.
 */
export type QueuedMessage = {
  id: string;
  text: string;
  attachments: Attachment[];
  references: AgentMentionReference[];
  /** It could not be sent. It waits for the person, or it would be tried without end. */
  held?: boolean;
};

type MessageQueueState = {
  bySession: Record<string, QueuedMessage[]>;
  add: (sessionId: string, message: Omit<QueuedMessage, 'id'>) => void;
  /** Returns the message only to the caller that removed it, so it is sent once. */
  take: (sessionId: string, id: string) => QueuedMessage | undefined;
  /** Puts a taken message that was not sent back first. */
  hold: (sessionId: string, message: QueuedMessage) => void;
  release: (sessionId: string, id: string) => void;
};

const NONE: QueuedMessage[] = [];

export const useMessageQueue = create<MessageQueueState>()((set, get) => ({
  bySession: {},
  add: (sessionId, message) =>
    set(({ bySession }) => ({
      bySession: {
        ...bySession,
        [sessionId]: [...(bySession[sessionId] ?? NONE), { ...message, id: crypto.randomUUID() }],
      },
    })),
  take: (sessionId, id) => {
    const queued = get().bySession[sessionId] ?? NONE;
    const message = queued.find((item) => item.id === id);
    if (message)
      set(({ bySession }) => ({
        bySession: { ...bySession, [sessionId]: queued.filter((item) => item.id !== id) },
      }));
    return message;
  },
  hold: (sessionId, message) =>
    set(({ bySession }) => ({
      bySession: {
        ...bySession,
        [sessionId]: [{ ...message, held: true }, ...(bySession[sessionId] ?? NONE)],
      },
    })),
  release: (sessionId, id) =>
    set(({ bySession }) => ({
      bySession: {
        ...bySession,
        [sessionId]: (bySession[sessionId] ?? NONE).map((item) =>
          item.id === id ? { ...item, held: false } : item,
        ),
      },
    })),
}));

export const selectQueued = (sessionId: string | null) => (state: MessageQueueState) =>
  (sessionId ? state.bySession[sessionId] : undefined) ?? NONE;
