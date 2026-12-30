// Jaina's conversations, one history for both runtimes (contracts `jaina-turn.ts` §6).
//
// The facade reads both stores as one: `GET /api/jaina/chat/threads` lists the caller's threads on
// the brand (an Organic conversation from before the merge is listed like any other), and
// `GET /api/jaina/chat/threads/:id/messages` gives one thread's messages from both runtimes in
// the order they were written. A thread is labelled by its topic (the legs that wrote into it),
// never by an agent.
//
// `threadToUiMessages` turns a thread into the AI SDK messages the chat holds, so a reopened
// conversation and a live one are drawn by the same code. The thread rows carry the text; the paid
// runtime's own reload (`shape=ui`, read in parallel, never after) also carries the parts a
// stored text lost — the modules an answer placed, its report — and is laid over its answers when
// the two line up. Organic cards stored with an answer ride as `data-jaina-organic` parts.

import {
  JAINA_THREADS_PATH,
  JAINA_TURN_DATA_PART,
  type JainaLeg,
  type JainaThreadListResponse,
  type JainaThreadMessage,
  type JainaThreadMessagesResponse,
  jainaThreadListResponseSchema,
  jainaThreadMessagesPath,
  jainaThreadMessagesResponseSchema,
} from '@continuum/contracts';
import type { JainaTurnUIMessage } from '@/hooks/useJainaTurnChat';
import { request } from '@/lib/api/http';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export function fetchJainaThreads(brandId: string, limit = 30): Promise<JainaThreadListResponse> {
  const query = new URLSearchParams({ brandId, limit: String(limit) });
  return request({
    path: `${JAINA_THREADS_PATH}?${query.toString()}`,
    schema: jainaThreadListResponseSchema,
    cache: 'no-store',
  });
}

export function fetchJainaThreadMessages(
  brandId: string,
  threadId: string,
): Promise<JainaThreadMessagesResponse> {
  const query = new URLSearchParams({ brandId });
  return request({
    path: `${jainaThreadMessagesPath(threadId)}?${query.toString()}`,
    schema: jainaThreadMessagesResponseSchema,
    cache: 'no-store',
  });
}

type UiPart = Record<string, unknown> & { type: string };
type PaidUiMessage = { id: string; role: string; parts: unknown[]; metadata?: unknown };

const silentOf = (metadata: unknown) => isRecord(metadata) && metadata.silent === true;

/** A stored answer's leg, written as the facade writes it, so a follow-up knows where it was. */
function storedRoutePart(threadId: string, leg: JainaLeg): UiPart {
  return {
    type: JAINA_TURN_DATA_PART.route,
    id: 'route',
    data: {
      threadId,
      mode: leg,
      legs: [leg],
      gated: [],
      reason: { es: '', en: '' },
      confidence: 1,
      classifierMs: 0,
    },
  };
}

/** An organic answer's stored cards, as the frames they were streamed as. */
function storedCardParts(message: JainaThreadMessage): UiPart[] {
  return (message.uiCards ?? []).flatMap((frame, index) => {
    if (!isRecord(frame) || typeof frame.type !== 'string') return [];
    return [
      {
        type: JAINA_TURN_DATA_PART.organic,
        id: `organic:${message.id}:${index}`,
        data: { type: frame.type, data: frame.data ?? null },
      },
    ];
  });
}

/**
 * One thread as the chat's messages. `paidUi` is the paid runtime's own reload of the same thread
 * (its answers with their parts); each of its assistant answers replaces the paid-leg answer at
 * the same position, but only when both hold the same number of answers — a partial read must
 * never pair an answer with the wrong question.
 */
export function threadToUiMessages(
  thread: Pick<JainaThreadMessagesResponse, 'threadId' | 'messages'>,
  paidUi: readonly PaidUiMessage[] = [],
): JainaTurnUIMessage[] {
  const paidStored = thread.messages.filter(
    (message) => message.leg === 'paid' && message.role === 'assistant',
  );
  const paidRich = paidUi.filter((message) => message.role === 'assistant');
  const overlay = paidStored.length > 0 && paidStored.length === paidRich.length;
  let paidSeen = 0;
  const messages: JainaTurnUIMessage[] = [];
  for (const message of thread.messages) {
    if (message.role === 'user') {
      const metadata = {
        ...(silentOf(message.metadata) ? { silent: true } : {}),
        ...(message.author ? { author: message.author } : {}),
      };
      messages.push({
        id: message.id,
        role: 'user',
        parts: [{ type: 'text', text: message.content }],
        ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
      } as JainaTurnUIMessage);
      continue;
    }
    const rich = message.leg === 'paid' && overlay ? paidRich[paidSeen] : undefined;
    if (message.leg === 'paid') paidSeen += 1;
    const body: UiPart[] = rich
      ? (rich.parts.filter((part) => isRecord(part) && typeof part.type === 'string') as UiPart[])
      : message.content
        ? [{ type: 'text', text: message.content }]
        : [];
    const parts = [
      storedRoutePart(thread.threadId, message.leg),
      ...body,
      ...storedCardParts(message),
    ];
    messages.push({ id: message.id, role: 'assistant', parts } as unknown as JainaTurnUIMessage);
  }
  return messages;
}

const PAID_CONVERSATIONS = '/api/agents/jaina/chat/conversations';

/** The paid runtime's own reload of a thread (`shape=ui`), or none when it cannot be read. */
async function readPaidUi(params: {
  brandId: string;
  sessionId: string;
  adAccountId: string | null;
}): Promise<PaidUiMessage[]> {
  const query = new URLSearchParams({
    brandId: params.brandId,
    sessionId: params.sessionId,
    sessionsLimit: '1',
    messagesLimit: '300',
    shape: 'ui',
    ...(params.adAccountId ? { adAccountId: params.adAccountId } : {}),
  });
  const response = await fetch(`${PAID_CONVERSATIONS}?${query.toString()}`, { cache: 'no-store' });
  if (!response.ok) return [];
  const body: unknown = await response.json().catch(() => null);
  return isRecord(body) && Array.isArray(body.uiMessages)
    ? (body.uiMessages as PaidUiMessage[])
    : [];
}

export type ThreadHistory = {
  messages: JainaTurnUIMessage[];
  title: string | null;
  legs: JainaLeg[];
};

/** One thread, both reads at once. A history that cannot be read is an empty one. */
export async function fetchThreadHistory(params: {
  brandId: string;
  sessionId: string;
  adAccountId: string | null;
}): Promise<ThreadHistory> {
  const [thread, paidUi] = await Promise.all([
    fetchJainaThreadMessages(params.brandId, params.sessionId).catch(() => null),
    readPaidUi(params).catch(() => []),
  ]);
  if (!thread) return { messages: [], title: null, legs: [] };
  return {
    messages: threadToUiMessages(thread, paidUi),
    title: thread.title,
    legs: thread.legs,
  };
}
