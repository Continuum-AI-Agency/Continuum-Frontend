// A Live chat turn's two timings for the 6 s rule (2026-12-20): from the send to the first useful
// content on screen (answer text, a module on the canvas, a report block) and to the turn's end.
// Live only: a turn asked with no Live visit open (the Jaina or Organic page) records nothing.
// The hooks that own each agent's stream call these (useJainaChat, useOrganicAgentStream); the
// clock starts at the send, after the router's call (deterministic, milliseconds).

import type { UIMessageChunk } from 'ai';
import { liveVisitOpen, recordLiveTiming } from './reporter';

export type LiveChatAgent = 'jaina' | 'organic';
export type LiveChatEnd = 'done' | 'error' | 'cancelled' | 'closed';

export type LiveChatTurnTiming = {
  /** Useful content reached the screen; only the first call counts. */
  content(): void;
  /** The turn ended; only the first call counts. Not `done` is recorded as not settled. */
  complete(end: LiveChatEnd): void;
};

export function startLiveChatTurn(
  agent: LiveChatAgent,
  now: () => number = () => performance.now(),
): LiveChatTurnTiming | null {
  if (!liveVisitOpen()) return null;
  const startedAt = now();
  let contentSeen = false;
  let ended = false;
  return {
    content() {
      if (contentSeen || ended) return;
      contentSeen = true;
      recordLiveTiming({
        name: 'live-chat-first-content',
        value: now() - startedAt,
        family: agent,
        settled: true,
      });
    },
    complete(end) {
      if (ended) return;
      ended = true;
      recordLiveTiming({
        name: 'live-chat-complete',
        value: now() - startedAt,
        family: agent,
        settled: end === 'done',
      });
    },
  };
}

/** Jaina's UI message chunks that put something the person asked for on screen. */
const USEFUL_JAINA_CHUNKS = new Set([
  'text-delta',
  'data-jaina-live-canvas',
  'data-jaina-report-block',
]);

function endOf(chunk: UIMessageChunk): LiveChatEnd | null {
  if (chunk.type === 'abort') return 'cancelled';
  if (chunk.type === 'error') return 'error';
  if (chunk.type !== 'finish') return null;
  const status = (chunk.messageMetadata as { status?: unknown } | undefined)?.status;
  return status === 'completed' ? 'done' : 'closed';
}

/** Passes Jaina's stream through unchanged, timing the turn as its chunks go by. */
export function tapLiveChatStream(
  stream: ReadableStream<UIMessageChunk>,
  timing: LiveChatTurnTiming,
): ReadableStream<UIMessageChunk> {
  let end: LiveChatEnd | null = null;
  return stream.pipeThrough(
    new TransformStream<UIMessageChunk, UIMessageChunk>({
      transform(chunk, controller) {
        if (USEFUL_JAINA_CHUNKS.has(chunk.type)) timing.content();
        end ??= endOf(chunk);
        controller.enqueue(chunk);
      },
      flush() {
        timing.complete(end ?? 'closed');
      },
    }),
  );
}
