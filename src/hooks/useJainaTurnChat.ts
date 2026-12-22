'use client';

// Jaina's one stream client: every chat that talks to Jaina (Live's drawer, the /jaina page) reads
// her through this hook, over the facade's one route (`POST /api/jaina/chat/stream`, contracts
// `jaina-turn.ts`). The facade sends each turn to the paid runtime, the organic one or both, and
// streams ONE AI SDK message back: the paid runtime's chunks as they are, the organic runtime's
// text and tools adapted into the same chunks, and its cards as `data-jaina-organic` parts. So
// there is no second transport and no router call before the turn: the request goes out at once
// and the facade's first part (`data-jaina-route`) is on screen a few hundred milliseconds later.
//
// It is `useJainaChat` (the AI SDK owns the transcript, a dropped stream resumes, a stop is not an
// error) pointed at the facade. The resume GET stays the paid runtime's own route while the
// facade has none: the paid leg writes under the thread id, so `?session_id=<thread>` finds it.

import { useChat } from '@ai-sdk/react';
import {
  type BillingPaymentRequired,
  JAINA_TURN_STREAM_PATH,
  type JainaTurnDataTypes,
  type JainaTurnMessageMetadata,
  type JainaUITools,
} from '@continuum/contracts';
import { DefaultChatTransport, type UIMessage, type UIMessageChunk } from 'ai';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { claimDispatchError, type PendingDispatch } from '@/components/chat/sessionScope';
import { getApiBaseUrl } from '@/lib/api/config';
import { backendTimeoutPolicy, fetchWithTimeout } from '@/lib/api/timeout';
import { getBrowserAccessToken } from '@/lib/auth/getBrowserAccessToken';
import { paymentRequiredFetch, readPaymentRequired } from '@/lib/billing/paymentRequired';
import {
  continuedToolCallIds,
  dropOrphanToolChunks,
  type OrphanToolChunk,
} from '@/lib/jaina/orphanToolChunks';
import { buildJainaTurnRequest, type JainaTurnInput } from '@/lib/jaina/turnRequest';

/** The paid runtime's resume route: the facade has none of its own yet (contract §2). */
const PAID_RESUME_PATH = '/api/agents/jaina/chat/stream';

export type JainaTurnUIMessage = UIMessage<
  JainaTurnMessageMetadata,
  JainaTurnDataTypes,
  JainaUITools
>;

type SendOptions = Parameters<DefaultChatTransport<JainaTurnUIMessage>['sendMessages']>[0];
type ReconnectOptions = Parameters<
  DefaultChatTransport<JainaTurnUIMessage>['reconnectToStream']
>[0];
type TransportInit = ConstructorParameters<typeof DefaultChatTransport<JainaTurnUIMessage>>[0];

const reportOrphan = (orphan: OrphanToolChunk): void => {
  console.warn('jaina_orphan_tool_chunk_dropped', orphan);
};

/** The SDK transport, with every stream passed through `dropOrphanToolChunks` (see useJainaChat). */
class JainaTurnTransport extends DefaultChatTransport<JainaTurnUIMessage> {
  constructor(
    init: TransportInit,
    private readonly currentMessages: () => readonly JainaTurnUIMessage[],
    private readonly onResumeChecked: (chatId: string) => void,
  ) {
    super(init);
  }

  override async sendMessages(options: SendOptions): Promise<ReadableStream<UIMessageChunk>> {
    const stream = await super.sendMessages(options);
    return dropOrphanToolChunks(stream, continuedToolCallIds(options.messages), reportOrphan);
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

/** One turn as the composer hands it over. `query` is what goes on the wire. */
export type JainaTurnSend = JainaTurnInput & {
  /** The sentence shown in the transcript, when it differs from what is sent. */
  displayText?: string;
  /** A card's answer (an approval, a plan verdict): sent because the schema needs a query. */
  silent?: boolean;
  /** The turn never reached the facade: the caller marks it failed. */
  onDispatchError?: (message: string) => void;
};

export type UseJainaTurnChatOptions = {
  sessionId: string;
  initialMessages?: JainaTurnUIMessage[];
  /** Transient parts (keepalive, resume cursor, retry). Never part of the transcript. */
  onNotice?: (notice: Record<string, unknown>) => void;
  /** A 402 the facade should never send (a missing plan is an answer); handled in place if so. */
  onPaymentRequired?: (body: BillingPaymentRequired) => void;
};

export function useJainaTurnChat({
  sessionId,
  initialMessages,
  onNotice,
  onPaymentRequired,
}: UseJainaTurnChatOptions) {
  const dispatchErrorRef = useRef<PendingDispatch | null>(null);
  const sessionIdRef = useRef(sessionId);
  sessionIdRef.current = sessionId;
  const messagesRef = useRef<readonly JainaTurnUIMessage[]>(initialMessages ?? []);
  const [resumeSettledSessionId, setResumeSettledSessionId] = useState<string | null>(null);

  const transport = useMemo(() => {
    const base = getApiBaseUrl();
    return new JainaTurnTransport(
      {
        api: `${base}${JAINA_TURN_STREAM_PATH}`,
        fetch: fetchWithTimeout(backendTimeoutPolicy, paymentRequiredFetch),
        // Per request: an access token expires mid-session.
        headers: async () => {
          const token = await getBrowserAccessToken();
          return {
            Accept: 'text/event-stream',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          };
        },
        prepareSendMessagesRequest: ({ body }) => {
          const input = (body as { jainaTurn?: JainaTurnInput } | undefined)?.jainaTurn;
          if (!input) throw new Error('Jaina turn dispatched without a request input.');
          return { body: buildJainaTurnRequest(input) };
        },
        prepareReconnectToStreamRequest: ({ id }) => ({
          api: `${base}${PAID_RESUME_PATH}?session_id=${encodeURIComponent(id)}`,
        }),
      },
      () => messagesRef.current,
      setResumeSettledSessionId,
    );
  }, []);

  const chat = useChat<JainaTurnUIMessage>({
    id: sessionId,
    transport,
    ...(initialMessages ? { messages: initialMessages } : {}),
    resume: true,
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

  useEffect(() => {
    messagesRef.current = chat.messages;
  }, [chat.messages]);

  const { sendMessage } = chat;

  const sendTurn = useCallback(
    (input: JainaTurnSend) => {
      const { displayText, silent, onDispatchError, ...request } = input;
      dispatchErrorRef.current = { sessionId: sessionIdRef.current, notify: onDispatchError };
      return sendMessage(
        {
          role: 'user',
          parts: [{ type: 'text', text: displayText ?? request.query }],
          ...(silent ? { metadata: { silent: true } as JainaTurnMessageMetadata } : {}),
        },
        { body: { jainaTurn: request } },
      );
    },
    [sendMessage],
  );

  return { ...chat, sendTurn, resumeSettledSessionId };
}
