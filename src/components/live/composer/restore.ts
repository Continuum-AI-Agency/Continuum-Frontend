// The Live chat after a reload or "Continue session": both agents keep their conversation under
// the one session id, so the chat is rebuilt from them — Jaina's messages in the AI SDK's own
// shape (the same ones its page reloads), the Organic agent's from its session. The person's turns
// are put back in the order they were asked: by when each was written when both agents answered,
// else each agent's own order.
//
// Pure, except `fetchChatHistory`, which reads both histories through the routes the agents' own
// pages use.

import type { JainaUIMessage } from '@continuum/contracts';
import { restoreSessionFromMessages } from '@/components/organic/agent/restoreSession';
import type { ConversationMessage } from '@/components/organic/agent/types';
import {
  fetchOrganicSessionMessages,
  type OrganicSessionMessage,
} from '@/lib/organic/agent-sessions';
import type { ChatTurn } from './transcript';

type Row = { role: string; createdAt?: string; metadata?: unknown };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const silent = (metadata: unknown) => isRecord(metadata) && metadata.silent === true;

const textOf = (message: JainaUIMessage): string =>
  (message.parts as Array<{ type: string; text?: string }>)
    .map((part) => (part.type === 'text' ? (part.text ?? '') : ''))
    .join('')
    .trim();

export type ChatHistory = {
  jaina: JainaUIMessage[];
  /** When each of Jaina's visible user turns was written, in order; empty when not read. */
  jainaTimes: string[];
  organic: OrganicSessionMessage[];
};

/** The chat's turns, in the order they were asked. */
export function turnsOfHistory(history: ChatHistory): ChatTurn[] {
  const turn = (agent: 'jaina' | 'organic', index: number, text: string): ChatTurn => ({
    kind: 'turn',
    id: `restored:${agent}:${index}`,
    text,
    agent,
    routing: null,
    picked: false,
    status: 'sent',
    agentIndex: index,
    restored: true,
  });
  const jaina = history.jaina
    .filter((message) => message.role === 'user' && !silent(message.metadata))
    .map((message, index) => ({
      at: history.jainaTimes[index] ?? '',
      turn: turn('jaina', index, textOf(message)),
    }));
  const organic = history.organic
    .filter((message) => message.role === 'user')
    .map((message, index) => ({
      at: message.createdAt,
      turn: turn('organic', index, message.content),
    }));
  const timed = [...jaina, ...organic].every((entry) => entry.at);
  const all = [...jaina, ...organic];
  if (timed) all.sort((a, b) => a.at.localeCompare(b.at));
  return all.map((entry) => entry.turn);
}

/** The Organic agent's messages as its reducer holds them. */
export function organicMessagesOf(history: ChatHistory): ConversationMessage[] {
  return restoreSessionFromMessages(history.organic).messages;
}

const CONVERSATIONS = '/api/agents/jaina/chat/conversations';

async function jainaRead(query: URLSearchParams): Promise<Record<string, unknown> | null> {
  const response = await fetch(`${CONVERSATIONS}?${query.toString()}`, { cache: 'no-store' });
  if (!response.ok) return null;
  const body: unknown = await response.json().catch(() => null);
  return isRecord(body) ? body : null;
}

/** Both agents' history of one session. A history that cannot be read is an empty one. */
export async function fetchChatHistory(params: {
  brandId: string;
  adAccountId: string | null;
  sessionId: string;
}): Promise<ChatHistory> {
  const query = new URLSearchParams({
    brandId: params.brandId,
    sessionId: params.sessionId,
    sessionsLimit: '1',
    messagesLimit: '300',
    ...(params.adAccountId ? { adAccountId: params.adAccountId } : {}),
  });
  const [ui, organic] = await Promise.all([
    jainaRead(new URLSearchParams([...query, ['shape', 'ui']])).catch(() => null),
    fetchOrganicSessionMessages(params.sessionId, params.brandId).catch(() => []),
  ]);
  const jaina = Array.isArray(ui?.uiMessages) ? (ui.uiMessages as JainaUIMessage[]) : [];
  // Only a chat both agents answered needs the times to interleave them.
  const rows =
    jaina.length > 0 && organic.length > 0 ? await jainaRead(query).catch(() => null) : null;
  const jainaTimes = Array.isArray(rows?.messages)
    ? (rows.messages as Row[])
        .filter((row) => row.role === 'user' && !silent(row.metadata))
        .map((row) => row.createdAt ?? '')
    : [];
  return { jaina, jainaTimes, organic };
}
