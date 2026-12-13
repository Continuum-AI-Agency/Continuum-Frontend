'use client';

// Picking a Jaina answer back up after its connection dropped (Live chat).
//
// The stream sends a transient cursor notice after every frame (contracts streaming/resume.ts).
// This keeps the latest one, and when the answer breaks off — the network dropped it, or the tab
// came back to a stream that went silent while it was hidden — it reconnects with that cursor as
// `Last-Event-ID`, so the Backend sends what came after it and nothing twice. A turn that already
// ended has nothing to resume. When the reconnect answers with nothing at all (another server ran
// the turn and it has finished since), the caller re-reads the history to show the final answer.
//
// Bounded: a few tries with backoff per drop, and none while the page is offline or hidden; it
// tries again the moment either comes back. An error the Backend SENT (an error frame, a 402) is
// an answer, not a drop, and is never retried.
//
// Plain object and injected effects, so the whole policy is testable without a browser.

import {
  formatResumeCursor,
  STREAM_RESUME_HEADER,
  type StreamResumeCursor,
  streamCursorNoticeSchema,
} from '@continuum/contracts';
import { useEffect, useRef, useState } from 'react';

export type ChatStreamStatus = 'submitted' | 'streaming' | 'ready' | 'error';

/** How a dropped stream reconnects: the SDK's `resumeStream` with the cursor header. */
export type ResumeStream = (options: { headers: Record<string, string> }) => Promise<void>;

export type TurnResumeEnv = {
  isOnline: () => boolean;
  isVisible: () => boolean;
  now: () => number;
  setTimer: (run: () => void, ms: number) => () => void;
};

export const RESUME_BACKOFF_MS = [500, 1_500, 4_000] as const;
/** Longer than the stream's 15 s keepalive: a stream this quiet is gone, not thinking. */
export const STALL_AFTER_MS = 35_000;

const DROP_PATTERN =
  /network|failed to fetch|fetch failed|load failed|terminated|connection|socket|aborted|err_/i;

/** A transport failure (the bytes stopped), as opposed to an error the Backend sent. */
export function isConnectionDrop(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error instanceof TypeError) return true;
  return DROP_PATTERN.test(`${error.name} ${error.message}`);
}

export type TurnResumeController = ReturnType<typeof createTurnResumeController>;

export function createTurnResumeController(params: {
  resume: ResumeStream;
  /** Stops the stream on screen without failing it (the SDK's `stop`). */
  detach: () => Promise<void> | void;
  /** The reconnect answered with nothing: the turn ended where this page could not see it. */
  onNothingToResume: () => void;
  env: TurnResumeEnv;
}) {
  const { env } = params;
  let cursor: StreamResumeCursor | null = null;
  let terminal = false;
  let lastNoticeAt = env.now();
  let attempts = 0;
  let pending = false;
  let inFlight = false;
  let droppedWhileInFlight = false;
  let cancelTimer: (() => void) | null = null;

  const clearTimer = () => {
    cancelTimer?.();
    cancelTimer = null;
  };

  const attempt = async () => {
    clearTimer();
    if (!cursor || terminal || inFlight) return;
    if (!env.isOnline() || !env.isVisible()) return; // `wake` tries again when either returns.
    pending = false;
    inFlight = true;
    droppedWhileInFlight = false;
    attempts += 1;
    const before = cursor;
    try {
      await params.resume({ headers: { [STREAM_RESUME_HEADER]: formatResumeCursor(before) } });
    } finally {
      inFlight = false;
    }
    const progressed = cursor !== before;
    // A resume that moved the answer forward earns the next drop a fresh set of tries.
    if (progressed) attempts = 0;
    if (droppedWhileInFlight) schedule();
    else if (!progressed && !terminal) params.onNothingToResume();
  };

  const schedule = () => {
    if (!cursor || terminal) return;
    if (attempts >= RESUME_BACKOFF_MS.length) return;
    pending = true;
    clearTimer();
    cancelTimer = env.setTimer(() => void attempt(), RESUME_BACKOFF_MS[attempts] ?? 0);
  };

  return {
    /** Every transient notice the stream delivers; only cursor notices count. */
    onNotice(notice: Record<string, unknown>) {
      lastNoticeAt = env.now();
      const parsed = streamCursorNoticeSchema.safeParse(notice);
      if (!parsed.success) return;
      if (cursor?.runId !== parsed.data.run_id) attempts = 0;
      cursor = { runId: parsed.data.run_id, seq: parsed.data.seq };
      terminal = parsed.data.terminal;
    },

    /** The chat's status changed. A drop schedules a resume; a new turn resets the policy. */
    onStatus(status: ChatStreamStatus, error: unknown) {
      if (status === 'submitted' && !inFlight) {
        // A new turn of the reader's own: its cursor arrives with its first frame.
        cursor = null;
        terminal = false;
        attempts = 0;
        pending = false;
        clearTimer();
        return;
      }
      if (status !== 'error' || !isConnectionDrop(error)) return;
      if (inFlight) droppedWhileInFlight = true;
      else schedule();
    },

    /**
     * The page is visible or online again. A resume that was waiting runs now, and a stream that
     * stayed "streaming" but went silent while the tab was away is detached and resumed.
     */
    async wake(status: ChatStreamStatus) {
      if (pending) {
        await attempt();
        return;
      }
      const stalled =
        status === 'streaming' && !terminal && env.now() - lastNoticeAt >= STALL_AFTER_MS;
      if (stalled && cursor && !inFlight) {
        await params.detach();
        await attempt();
      }
    },

    /** A different conversation: nothing of the last one may be resumed into it. */
    reset() {
      cursor = null;
      terminal = false;
      attempts = 0;
      pending = false;
      clearTimer();
    },

    cursor: () => cursor,
  };
}

const browserEnv: TurnResumeEnv = {
  isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
  isVisible: () => typeof document === 'undefined' || document.visibilityState !== 'hidden',
  now: () => Date.now(),
  setTimer: (run, ms) => {
    const id = setTimeout(run, ms);
    return () => clearTimeout(id);
  },
};

type ResumableChat = {
  status: ChatStreamStatus;
  error: Error | undefined;
  resumeStream: ResumeStream;
  stop: () => Promise<void>;
};

/**
 * The controller for one chat, before the chat exists: its `onNotice` goes into `useJainaChat`,
 * and `useTurnResume` binds the chat that hook returns.
 */
export function useTurnResumeController(onNothingToResume: () => void) {
  const chatRef = useRef<ResumableChat | null>(null);
  const nothingRef = useRef(onNothingToResume);
  nothingRef.current = onNothingToResume;
  const [controller] = useState(() =>
    createTurnResumeController({
      resume: (options) => chatRef.current?.resumeStream(options) ?? Promise.resolve(),
      detach: () => chatRef.current?.stop(),
      onNothingToResume: () => nothingRef.current(),
      env: browserEnv,
    }),
  );
  return { controller, chatRef };
}

/** Feeds the chat's status to the controller and wakes it when the tab or the network returns. */
export function useTurnResume(
  bound: ReturnType<typeof useTurnResumeController>,
  chat: ResumableChat,
  sessionId: string,
): void {
  const { controller, chatRef } = bound;
  chatRef.current = chat;
  const { status, error } = chat;

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new session id is what resets it.
  useEffect(() => {
    controller.reset();
  }, [controller, sessionId]);

  useEffect(() => {
    controller.onStatus(status, error);
  }, [controller, status, error]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const wake = () => {
      if (!browserEnv.isVisible() || !browserEnv.isOnline()) return;
      void controller.wake(chatRef.current?.status ?? 'ready');
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
    };
  }, [controller, chatRef]);
}
