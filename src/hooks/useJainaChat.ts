'use client';

// Jaina's transcript, owned by the AI SDK.
//
// This replaces `useJainaChatStream`: a hand-rolled NDJSON reader, an 80ms coalescing buffer, a
// 120-second inactivity watchdog with a durable-run poll behind it, and a reducer that folded
// every frame into one growing state object. All of that existed to rebuild, on the client, a
// message the server already knew. `useChat` keeps the messages; the SDK keeps the protocol.
//
// The three things that made answers disappear are structural here rather than patched:
//   - ONE owner. `useChat.messages` is the transcript. Persisted history is initial state when a
//     session opens, never something that races a live answer.
//   - RESUME instead of re-fold. A dropped connection reconnects on GET and the server replays the
//     durable log through the same adapter, so the answer survives a reload rather than being
//     reconstructed from a second source.
//   - ABORT is not an error. `stop()` only detaches locally; a deliberate stop must never surface
//     as a failed request, which is what turned "I pressed stop" into a destructive toast.
//
// The request itself is NOT rebuilt here. `buildJainaChatStreamRequest` is the one place a turn
// becomes `jainaChatRequestSchema`, and a transport that assembles a narrower body of its own
// silently drops `include_thoughts`, the entity `dataScope`, references, attachments and the
// plan/scaffold/tool actions — a turn that quietly does less, with nothing at the call site to
// show for it.

import { useChat } from '@ai-sdk/react';
import type { BillingPaymentRequired, JainaUIMessage } from '@continuum/contracts';
import { DefaultChatTransport, type UIMessageChunk } from 'ai';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { claimDispatchError, type PendingDispatch } from '@/components/chat/sessionScope';
import type { AgentMentionMetadata } from '@/lib/agent-references';
import { getApiBaseUrl } from '@/lib/api/config';
import { backendTimeoutPolicy, fetchWithTimeout } from '@/lib/api/timeout';
import { getBrowserAccessToken } from '@/lib/auth/getBrowserAccessToken';
import { paymentRequiredFetch, readPaymentRequired } from '@/lib/billing/paymentRequired';
import { buildJainaChatStreamRequest, type JainaChatInput } from '@/lib/jaina/chatRequest';
import {
  continuedToolCallIds,
  dropOrphanToolChunks,
  type OrphanToolChunk,
} from '@/lib/jaina/orphanToolChunks';
import { startLiveChatTurn, tapLiveChatStream } from '@/lib/liveVitals';

const STREAM_PATH = '/api/agents/jaina/chat/stream';

type SendOptions = Parameters<DefaultChatTransport<JainaUIMessage>['sendMessages']>[0];
type ReconnectOptions = Parameters<DefaultChatTransport<JainaUIMessage>['reconnectToStream']>[0];
type TransportInit = ConstructorParameters<typeof DefaultChatTransport<JainaUIMessage>>[0];

const reportOrphan = (orphan: OrphanToolChunk): void => {
  console.warn('jaina_orphan_tool_chunk_dropped', orphan);
};

/**
 * The SDK's transport, with every response stream passed through `dropOrphanToolChunks`: a tool
 * result for a call the transcript never saw would otherwise end the whole turn as an error, and
 * a resume of the same run would end the same way, every time.
 *
 * A send carries the messages the SDK continues from; a reconnect does not, so the transcript on
 * screen is read through `currentMessages`.
 */
class JainaChatTransport extends DefaultChatTransport<JainaUIMessage> {
  constructor(
    init: TransportInit,
    private readonly currentMessages: () => readonly JainaUIMessage[],
    private readonly onResumeChecked: (chatId: string) => void,
  ) {
    super(init);
  }

  override async sendMessages(options: SendOptions): Promise<ReadableStream<UIMessageChunk>> {
    // In Live, the turn is timed against the 6 s rule (src/lib/liveVitals/chatTiming.ts).
    const timing = startLiveChatTurn('jaina');
    try {
      const stream = dropOrphanToolChunks(
        await super.sendMessages(options),
        continuedToolCallIds(options.messages),
        reportOrphan,
      );
      return timing ? tapLiveChatStream(stream, timing) : stream;
    } catch (error) {
      timing?.complete('error');
      throw error;
    }
  }

  override async reconnectToStream(
    options: ReconnectOptions,
  ): Promise<ReadableStream<UIMessageChunk> | null> {
    try {
      const stream = await super.reconnectToStream(options);
      if (!stream) return null;
      return dropOrphanToolChunks(
        stream,
        continuedToolCallIds(this.currentMessages()),
        reportOrphan,
      );
    } finally {
      this.onResumeChecked(options.chatId);
    }
  }
}

/** What the composer hands over for one turn. `query` is what goes on the wire. */
export type JainaTurnInput = Omit<JainaChatInput, 'onDispatchError'> & {
  /**
   * The sentence to show in the transcript, when it differs from what is sent. The canvas graph
   * is folded into `query` so Jaina can read it; the reader typed a request, not a wall of nodes.
   */
  displayText?: string;
  /** An approval or plan verdict: sent because the schema needs a query, never rendered. */
  silent?: boolean;
  /**
   * What the reader attached to this turn (references, images, documents). Carried on the
   * UIMessage so the live transcript renders it; the Backend persists the same shape for reload.
   */
  mentions?: AgentMentionMetadata;
  /**
   * Called when the turn fails to reach the Backend. A caller holding optimistic UI has no other
   * way to learn it was dropped — without this an approval that never arrived still reads
   * "Approved", which is the exact silence an approval gate exists to prevent.
   */
  onDispatchError?: (message: string) => void;
};

export type UseJainaChatOptions = {
  sessionId: string;
  initialMessages?: JainaUIMessage[];
  /** Transient parts — the keepalive and the session fence. Never part of the transcript. */
  onNotice?: (notice: Record<string, unknown>) => void;
  /**
   * The Backend's billing gate refused the turn with a 402 (contracts `BillingPaymentRequired`).
   * The surface renders the refusal and its control in place; without this the gate closed the
   * chat silently for two real customers (PP-L4-jaina-402-for-two-customer-accounts).
   */
  onPaymentRequired?: (body: BillingPaymentRequired) => void;
};

export function useJainaChat({
  sessionId,
  initialMessages,
  onNotice,
  onPaymentRequired,
}: UseJainaChatOptions) {
  // The failure callback of the turn currently in flight, with the conversation it was sent in.
  // `sendMessage` resolves before the fetch settles, so the only honest place to learn a turn was
  // dropped is the hook's own error path. The SDK routes every chat's callbacks through the
  // latest hook options, so a conversation the reader has left can still report an error here;
  // it must never mark a turn of the conversation on screen as failed.
  const dispatchErrorRef = useRef<PendingDispatch | null>(null);
  const sessionIdRef = useRef(sessionId);
  sessionIdRef.current = sessionId;
  // The transcript the SDK resumes onto, for the transport's reconnect (which is not handed it).
  const messagesRef = useRef<readonly JainaUIMessage[]>(initialMessages ?? []);
  // The chat whose resume check has answered. While that GET is out the SDK keeps the status
  // `ready`, so a transcript ending in the reader's question looks unanswered even when a run on
  // another tab or device is still answering it; only after this is "no answer" a fact.
  const [resumeSettledSessionId, setResumeSettledSessionId] = useState<string | null>(null);

  const transport = useMemo(() => {
    const api = `${getApiBaseUrl()}${STREAM_PATH}`;

    return new JainaChatTransport(
      {
        api,
        // A 402 is thrown as PaymentRequiredError with the contracts body, instead of the SDK's
        // Error whose message is the raw JSON text. The Backend bound applies to the headers
        // only — the resume GET at the read bound, the turn's POST at the job bound — so a hung
        // Backend ends as a named error instead of a transcript that never settles, while a
        // streaming answer keeps its connection.
        fetch: fetchWithTimeout(backendTimeoutPolicy, paymentRequiredFetch),
        // Resolved per request, not captured once: a Supabase access token expires mid-session and a
        // stale bearer would 401 the turn the reader is waiting on.
        headers: async () => {
          const token = await getBrowserAccessToken();
          return {
            // Asking for the AI SDK stream is what selects the native wire.
            Accept: 'text/event-stream',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          };
        },

        // The SDK would post `{ id, messages, trigger }`. Jaina's route takes the turn's own request
        // shape, and the composer already assembled it — this only parses it against the contract.
        prepareSendMessagesRequest: ({ body }) => {
          const input = (body as { jainaInput?: JainaTurnInput } | undefined)?.jainaInput;
          if (!input) {
            // Louder than a narrowed turn. A send with no input would otherwise reach the Backend
            // missing every optional field and come back as a plausible, smaller answer.
            throw new Error('Jaina turn dispatched without a request input.');
          }
          return { body: buildJainaChatStreamRequest(input) };
        },

        // Without this the transport would GET `${api}/${chatId}/stream`. Jaina resumes on the same
        // path with the session as a query parameter, and answers 204 when nothing is in flight.
        prepareReconnectToStreamRequest: ({ id }) => ({
          api: `${api}?session_id=${encodeURIComponent(id)}`,
        }),
      },
      () => messagesRef.current,
      setResumeSettledSessionId,
    );
  }, []);

  const chat = useChat<JainaUIMessage>({
    id: sessionId,
    transport,
    ...(initialMessages ? { messages: initialMessages } : {}),
    // Reconnect on mount. A reader who reloaded mid-answer rejoins the run instead of watching a
    // dead transcript; the run itself never stopped, because a browser disconnect does not abort it.
    resume: true,
    // At most one transcript render per 50ms while a turn streams; without it every token is a
    // render. The SDK flushes the latest messages on `ready`/`error`, so the tail is never dropped.
    throttle: 50,
    onData: (part) => {
      if (part.type === 'data-jaina-notice') {
        onNotice?.((part.data ?? {}) as Record<string, unknown>);
      }
    },
    onError: (error) => {
      const claim = claimDispatchError(dispatchErrorRef, sessionIdRef.current);
      if (claim.owner === 'elsewhere') return;
      const paymentRequired = readPaymentRequired(error);
      if (paymentRequired) onPaymentRequired?.(paymentRequired);
      claim.notify?.(error instanceof Error ? error.message : 'Jaina did not receive it.');
    },
    onFinish: () => {
      dispatchErrorRef.current = null;
    },
  });

  // Read by a reconnect only after its GET answers, which is always after this effect has run.
  useEffect(() => {
    messagesRef.current = chat.messages;
  }, [chat.messages]);

  const { sendMessage } = chat;

  const sendTurn = useCallback(
    (input: JainaTurnInput) => {
      const { displayText, silent, mentions, onDispatchError, ...request } = input;
      dispatchErrorRef.current = { sessionId: sessionIdRef.current, notify: onDispatchError };

      return sendMessage(
        {
          role: 'user',
          parts: [{ type: 'text', text: displayText ?? request.query }],
          ...(silent || mentions
            ? {
                metadata: {
                  ...(silent ? { silent: true } : {}),
                  ...(mentions ? { mentions } : {}),
                },
              }
            : {}),
        },
        { body: { jainaInput: request } },
      );
    },
    [sendMessage],
  );

  return { ...chat, sendTurn, resumeSettledSessionId };
}
