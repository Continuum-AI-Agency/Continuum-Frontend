'use client';

import {
  AGENT_CHAT_STARTED,
  AGENT_RUN_QUEUED,
  type AgentRunEventDto,
  type AgentRunStatus,
  type CreativeProposalFrameData,
  isTerminalAgentRunStatus,
  JAINA_STUDIO_TURN_QUERY_MAX,
  JAINA_TURN_STREAM_PATH,
  type JainaLeg,
  organicAccountScopeSchema,
  runStatusFromFrameType,
} from '@continuum/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AGENT_NOTICE_TEXT,
  refusedTurnNotice,
} from '@/components/organic/agent/agentNotices';
import {
  applyOrganicFrame,
  type OrganicFrameHandlers,
} from '@/components/organic/agent/applyOrganicFrame';
import type { AgentChatInput, ResumableRun } from '@/components/organic/agent/types';
import type { PanelAction } from '@/components/organic/agent/useOrganicAgentReducer';
import { useAgentRunStore } from '@/lib/agents/runStore';
import { getApiBaseUrl } from '@/lib/api/config';
import { backendTimeoutPolicy, fetchWithTimeout } from '@/lib/api/timeout';
import { getBrowserAccessToken } from '@/lib/auth/getBrowserAccessToken';
import { paymentRequiredFetch } from '@/lib/billing/paymentRequired';
import { startLiveChatTurn } from '@/lib/liveVitals';
import { confirmOrganicRunCancellation } from '@/lib/organic/agent-cancellation';
import { invalidateMessageCache } from '@/lib/organic/agent-sessions';
import {
  buildStudioJainaTurn,
  createStudioFrameReader,
  type StudioFrameReader,
  sseChunkOf,
} from '@/lib/organic/jainaStudioTurn';
import { trackOrganicChatMessageSent } from '@/lib/organic/telemetry';
import { readNdjsonStream } from '@/lib/streaming/readNdjsonStream';

const RECONNECT_BACKOFF_MS = 750;
/**
 * The facade request for a studio turn. A question longer than the studio's cap is refused here,
 * with the notice the row words for the reader, before anything is sent.
 */
function studioTurnOf(body: AgentChatInput, lastLeg: JainaLeg | undefined) {
  const question = body.messages.findLast((m) => m.role === 'user')?.content.trim() ?? '';
  if (question.length > JAINA_STUDIO_TURN_QUERY_MAX) {
    throw new Error(AGENT_NOTICE_TEXT.turn_too_long);
  }
  return buildStudioJainaTurn(body, { lastLeg });
}

/** Consecutive transport failures (a fetch that throws or answers non-OK) before giving up. */
const MAX_RECONNECT_ATTEMPTS = 5;
/** Longest wait between replay polls of a run that is still going but has nothing new yet. */
const RESUME_POLL_MAX_MS = 5_000;
// 5 minutes of total silence — matches useRunEventStream's watchdog budget. Reset on
// every frame, so a long-but-progressing turn is never cut short; only a genuinely idle
// stream trips it.
const STREAM_IDLE_TIMEOUT_MS = 5 * 60 * 1000;

/** What the error row says while a run that is still going cannot be reached. */
export const CONNECTION_LOST_MESSAGE =
  'Connection lost while the answer was still being written. Retry to pick it up where it left off.';

/** The replay endpoint refused the run (404/403): there is nothing to re-attach to. */
class RunNotResumableError extends Error {
  constructor(status: number) {
    super(`This answer can no longer be resumed (status ${status}).`);
    this.name = 'RunNotResumableError';
  }
}

/**
 * How to settle a run the idle watchdog had to end. A run that emitted at least one
 * frame produced real work (drafts landed, jobs were enqueued) and its missing terminal
 * frame is a backend gap, not a user-facing failure — settle it `completed` so the panel
 * unlocks without claiming the turn broke. A run that emitted nothing at all never
 * started, so `failed` is the honest report.
 *
 * Mirrors resolveWatchdogStatus in useRunEventStream; kept separate because that hook
 * speaks RunStreamStatus and this one speaks AgentRunStatus.
 */
export function resolveIdleRunStatus(receivedAnyFrame: boolean): AgentRunStatus {
  return receivedAnyFrame ? 'completed' : 'failed';
}

/**
 * Lift a raw NDJSON frame into the store's log shape, or null when it cannot be logged.
 *
 * `seq` is the only required field: it is the dedupe key the two producers share, so a
 * frame without one (the unenveloped `agent.run_queued` notice) has no safe place in the
 * log. `eventId`/`ts` are only identity and display, so they are substituted rather than
 * treated as fatal.
 */
export function toAgentRunEvent(frame: Record<string, unknown>): AgentRunEventDto | null {
  const seq = typeof frame.seq === 'number' ? frame.seq : null;
  const type = typeof frame.type === 'string' ? frame.type : null;
  if (seq === null || !type) return null;
  return {
    eventId: typeof frame.eventId === 'string' ? frame.eventId : `evt_${seq}`,
    seq,
    ts: typeof frame.ts === 'string' ? frame.ts : new Date().toISOString(),
    type,
    data:
      frame.data && typeof frame.data === 'object'
        ? (frame.data as Record<string, unknown>)
        : ({} as Record<string, unknown>),
  };
}

/**
 * The chat POST body. The account scope is parsed through the shared schema and spread as its
 * top-level keys (`platformAccountIds`, `postingAccountIds`, `accountLabels`), so a turn can never
 * leave without `postingAccountIds` — `{}` is "no destination", which the Backend refuses to place.
 */
export function buildOrganicChatBody(input: AgentChatInput) {
  // References travel once, top-level. The backend reads body.references first (see
  // organic/agent/src/runtime/server.ts), so duplicate copies under context/message_metadata
  // were dead weight.
  return {
    brandId: input.brandId,
    sessionId: input.sessionId,
    messages: input.messages,
    references: input.references,
    approvals: input.approvals,
    weekStart: input.weekStart,
    selectedDates: input.selectedDates,
    timezone: input.timezone,
    ...organicAccountScopeSchema.parse(input.accountScope),
    images: input.images,
    documents: input.documents,
    documentScopeKey: input.documentScopeKey,
    ...(input.assignmentId ? { assignmentId: input.assignmentId } : {}),
    locale: input.locale,
    live: input.live,
  };
}

/** A turn is either sent (a POST carrying its whole input) or re-attached (nothing re-sent). */
type StreamTurn = { send: AgentChatInput } | { resume: ResumableRun };
type StreamTarget = { brandId: string; sessionId: string };

type OrganicAgentStreamOptions = {
  onRunStarted?: (runId: string) => void;
  onCalendarDraftSignal?: (event: Record<string, unknown>) => void;
  /** A Canvas proposal was filed in the thread's room during the turn. */
  onCreativeProposal?: (proposal: CreativeProposalFrameData) => void;
  /**
   * Who a sent turn goes to. `jaina`: Jaina's facade, which routes it to the organic runtime,
   * the paid one or both, in the same thread (the Organic studio). Absent: the organic route.
   * A re-attach always reads the organic run's own log.
   */
  via?: 'jaina';
};

const facadeFetch = fetchWithTimeout(backendTimeoutPolicy, paymentRequiredFetch);

type StreamMode = 'chat' | 'control';

export function useOrganicAgentStream(
  dispatch: React.Dispatch<PanelAction>,
  opts?: OrganicAgentStreamOptions,
) {
  const [isStreaming, setIsStreaming] = useState(false);
  const flushTextRef = useRef<((deliver?: boolean) => void) | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const controlAbortRefs = useRef<Set<AbortController>>(new Set());

  const runIdRef = useRef<string | null>(null);
  // Reactive twin of runIdRef: the store projection is an effect, so it needs the owned
  // runId to be state, not a ref, or it never re-evaluates when the run changes.
  const [liveRunId, setLiveRunId] = useState<string | null>(null);

  // The latest options: the stream callback below is created once.
  const optsRef = useRef(opts);
  optsRef.current = opts;
  // The leg that answered each session's last Jaina turn: a bare follow-up stays there.
  const lastLegRef = useRef(new Map<string, JainaLeg>());

  const frameHandlers: OrganicFrameHandlers = {
    onCalendarDraftSignal: (event) => opts?.onCalendarDraftSignal?.(event),
    onJobRunStarted: (runId) => opts?.onRunStarted?.(runId),
    onCreativeProposal: (proposal) => optsRef.current?.onCreativeProposal?.(proposal),
  };

  /**
   * Tear down the LOCAL view of the run — the NDJSON reader — without stopping the run.
   *
   * This is the whole point of the detached model: the socket is one view, not the run.
   * The app-level store keeps tailing the durable log over Realtime, so a closed reader
   * (an unmount, a navigation) loses nothing.
   */
  const releaseReader = useCallback((deliver: boolean) => {
    // A replacement turn may already own the panel. The previous run still owns its log.
    flushTextRef.current?.(deliver);
    flushTextRef.current = null;
    abortRef.current?.abort();
    readerRef.current?.cancel().catch(() => {});
    abortRef.current = null;
    readerRef.current = null;
    setIsStreaming(false);
    // Release ownership: the run lives on, and the store projection takes over rendering it.
    runIdRef.current = null;
    setLiveRunId(null);
  }, []);

  const detach = useCallback(() => releaseReader(true), [releaseReader]);

  /**
   * Actually STOP the run — what the user means by pressing stop. Aborting the local reader
   * alone would just hide a run that keeps burning tokens, which is exactly the bug the old
   * DB-only cancel had on the Backend.
   *
   * `targetRunId` lets a caller stop a run this reader does NOT own — the projected run you
   * returned to after switching away. It defaults to the locally-owned run. When the target
   * is not the owned run, `isCurrent` is false and the caller is responsible for clearing its
   * own transcript (the store status still flips to `cancelled` via `acknowledge`).
   */
  const cancel = useCallback(
    async (targetRunId?: string) => {
      const runId = targetRunId ?? runIdRef.current;
      if (!runId) return { ok: false as const, error: 'No active run to stop.' };

      return confirmOrganicRunCancellation({
        runId,
        acknowledge: (cancelledRunId) => {
          const record = useAgentRunStore.getState().runs[cancelledRunId];
          if (record) {
            useAgentRunStore.getState().upsertRun({ ...record.run, status: 'cancelled' });
          }
        },
        isCurrent: (cancelledRunId) => runIdRef.current === cancelledRunId,
        reconcileCurrent: () => {
          detach();
          dispatch({ type: 'STREAM_COMPLETE', cancelled: true });
        },
      });
    },
    [detach, dispatch],
  );

  // Unmount detaches the view. It does NOT cancel: this cleanup used to abort the run's
  // only reader, which — together with the Backend aborting on socket close — is why
  // navigating away silently killed a turn mid-sentence.
  useEffect(
    () => () => {
      releaseReader(false);
      for (const controller of controlAbortRefs.current) controller.abort();
      controlAbortRefs.current.clear();
    },
    [releaseReader],
  );

  const runStream = useCallback(
    async (
      input: StreamTarget,
      mode: StreamMode,
      turn: StreamTurn,
    ): Promise<{ error?: string }> => {
      const resume = 'resume' in turn ? turn.resume : undefined;
      const sent = 'send' in turn ? turn.send : null;
      if (mode === 'chat') {
        // Detach any previous view; do not cancel the run behind it.
        releaseReader(false);
        setIsStreaming(true);
        // The cached first page of this transcript predates the turn about to run. A remount
        // that reads it (the panel's error boundary, a navigation back) would restore the
        // conversation as it was BEFORE this message — question gone, previous answer last.
        invalidateMessageCache(input.sessionId);
      }

      const controller = new AbortController();
      // In Live, a new chat turn is timed against the 6 s rule (src/lib/liveVitals/chatTiming.ts);
      // a re-attach is not: its turn started earlier.
      const timing = mode === 'chat' && !resume ? startLiveChatTurn('organic') : null;
      let turnEnd: 'done' | 'error' | 'cancelled' | null = null;
      if (mode === 'chat') {
        abortRef.current = controller;
      } else {
        controlAbortRefs.current.add(controller);
      }

      // Re-attaching to a run whose connection was lost starts where the bubble left off.
      let chatRunId: string | null = resume?.runId ?? null;
      let lastSeq = resume?.afterSeq ?? -1;
      let terminal = false;
      let receivedAnyFrame = resume !== undefined;
      if (resume && mode === 'chat') {
        runIdRef.current = resume.runId;
        setLiveRunId(resume.runId);
      }
      // The status the LAST terminal frame implies, mirroring how the store derives it.
      // Organic emits a non-fatal `response.error` when a background-job drain times out and
      // then still finishes the turn, so a later `completed` has to be allowed to win.
      let terminalStatus: AgentRunStatus | null = null;

      // Paint the first token immediately. Thereafter one paint carries all adjacent
      // deltas, but every original envelope remains available for replay and dedupe.
      let startedText = false;
      let pendingText = '';
      let pendingLog: AgentRunEventDto[] = [];
      let paint: number | undefined;
      let fallback: ReturnType<typeof setTimeout> | undefined;
      const flushText = (deliver = true) => {
        if (paint !== undefined) cancelAnimationFrame(paint);
        if (fallback !== undefined) clearTimeout(fallback);
        paint = fallback = undefined;
        const delta = pendingText;
        pendingText = '';
        if (chatRunId && pendingLog.length) {
          const events = pendingLog;
          pendingLog = [];
          useAgentRunStore.getState().appendEvents(chatRunId, events);
        }
        if (delta && deliver && abortRef.current === controller) {
          startedText = true;
          dispatch({ type: 'STREAM_DELTA', delta });
        }
      };
      const queueText = (action: PanelAction) => {
        if (action.type !== 'STREAM_DELTA') return;
        pendingText += action.delta;
        if ((!startedText && pendingText) || pendingLog.length >= 256) {
          flushText();
        } else if (fallback === undefined) {
          // A hidden tab can suspend animation frames indefinitely.
          if (typeof requestAnimationFrame === 'function')
            paint = requestAnimationFrame(() => flushText());
          fallback = setTimeout(flushText, 80);
        }
      };
      if (mode === 'chat') flushTextRef.current = flushText;

      /**
       * Idle watchdog. `composerBusy` is `isStreaming || viewedSessionStreaming`, and BOTH
       * halves hang on a terminal frame that a stalled backend never sends: the local flag
       * clears only in this function's `finally`, and the store derives status from the last
       * terminal frame in the log. A run that goes silent therefore locks the composer and
       * every action on the panel — permanently, and across reloads — which is the
       * "can't make anything" half of the frozen-planner report.
       *
       * So the watchdog settles both: abort the reader (which runs the `finally`) and stamp
       * a terminal status on the store record. Aborting alone would leave the store record
       * "running" forever.
       */
      let idleHandle: ReturnType<typeof setTimeout> | null = null;
      let idleTimedOut = false;
      const clearIdleWatchdog = () => {
        if (idleHandle) clearTimeout(idleHandle);
        idleHandle = null;
      };
      const settleIdleRun = () => {
        if (terminal || controller.signal.aborted) return;
        flushText();
        idleTimedOut = true;
        const store = useAgentRunStore.getState();
        const record = chatRunId ? store.runs[chatRunId] : undefined;
        if (record) {
          store.upsertRun({ ...record.run, status: resolveIdleRunStatus(receivedAnyFrame) });
        }
        // Settling the composer and the run record is not enough: in-flight cards, jobs,
        // and plan items live in the panel reducer and had NO terminal state of last
        // resort — a silent stream left them spinning forever. Later terminal summaries
        // (Realtime / recovery poll) still override this settlement.
        dispatch({ type: 'STREAM_STALLED' });
        controller.abort();
        // Abort alone is not enough to unblock the read loop: the pending `reader.read()`
        // resolves only if the body stream is torn down, so cancel it explicitly rather
        // than trusting the fetch signal to propagate. Without this the `finally` (which
        // clears isStreaming) never runs and the panel stays locked.
        readerRef.current?.cancel().catch(() => {});
      };
      const armIdleWatchdog = () => {
        if (mode !== 'chat') return;
        clearIdleWatchdog();
        idleHandle = setTimeout(settleIdleRun, STREAM_IDLE_TIMEOUT_MS);
      };

      /**
       * The reader is the SECOND producer into the run's durable log — the store's
       * "TWO PRODUCERS, ONE LOG" design. Without this the log had exactly one producer, the
       * Realtime tailer, so a dropped postgres-changes subscription left the store record
       * `running` forever: `isSessionStreaming` stayed true, "Continuum is working…" never
       * cleared and the composer stayed disabled until the idle watchdog fired minutes later.
       *
       * Appending here makes the terminal frame settle the run the instant the stream ends,
       * with no dependence on Realtime. Both producers dedupe by seq inside the store, so
       * the tailer re-appending the same frame is a no-op.
       */
      const recordFrame = (event: Record<string, unknown>): void => {
        if (!chatRunId) return;
        // Jaina ends a turn with an unsequenced terminal frame (its own finish): it still
        // settles the run, it just has no place in the log.
        if (typeof event.type === 'string') {
          terminalStatus = runStatusFromFrameType(event.type) ?? terminalStatus;
        }
        const logged = toAgentRunEvent(event);
        if (!logged) return;
        useAgentRunStore.getState().appendEvents(chatRunId, [logged]);
      };

      /**
       * Belt and braces for the composer lock. `recordFrame` already settles the run through
       * the log, but a status derived from a log is one indirection away from the flag that
       * disables the composer — so if the stream ended terminally and the record is somehow
       * still non-terminal, stamp it directly. There is nothing else left to unlock it.
       */
      const settleTerminalRun = (): void => {
        if (!terminalStatus || !chatRunId) return;
        const store = useAgentRunStore.getState();
        const record = store.runs[chatRunId];
        if (!record || isTerminalAgentRunStatus(record.run.status)) return;
        store.upsertRun({ ...record.run, status: terminalStatus });
      };

      const dispatchParsed = (event: Record<string, unknown>): void => {
        const type = typeof event.type === 'string' ? event.type : undefined;
        // Any frame proves the stream is alive, so every frame re-arms the watchdog. Only
        // frames that carry actual output count as WORK though: agent.chat_started merely
        // names the run and agent.run_queued says the turn has not begun, so a run that
        // sent nothing else produced nothing and should not settle as completed.
        armIdleWatchdog();
        if (type !== AGENT_CHAT_STARTED && type !== AGENT_RUN_QUEUED) receivedAnyFrame = true;

        if (mode === 'chat' && type === 'response.output_text.delta') {
          const logged = chatRunId && toAgentRunEvent(event);
          if (logged) pendingLog.push(logged);
          applyOrganicFrame(event, queueText, mode);
          return;
        }
        // A card, tool, retry or terminal action must never overtake preceding text.
        flushText();

        // The seq-0 frame that names the durable run this stream is a view of. Registering
        // it in the app-level store is what lets the run outlive this component: the store
        // tails it over Realtime from here on, so unmounting the panel (or navigating away
        // entirely) no longer ends the run's client side.
        if (type === AGENT_CHAT_STARTED && !chatRunId) {
          const data = event.data as
            | { runId?: unknown; sessionId?: unknown; userMessageId?: unknown }
            | undefined;
          const runIdFromEvent = typeof data?.runId === 'string' ? data.runId : null;
          const sessionIdFromEvent =
            typeof data?.sessionId === 'string' ? data.sessionId : input.sessionId;
          // The server stored the question before starting the run; the bubble becomes that row.
          const sentUserMessage = sent?.messages.findLast((m) => m.role === 'user');
          if (mode === 'chat' && typeof data?.userMessageId === 'string' && sentUserMessage) {
            dispatch({
              type: 'ADOPT_USER_MESSAGE_ID',
              clientId: sentUserMessage.id,
              serverId: data.userMessageId,
            });
          }
          if (runIdFromEvent) {
            chatRunId = runIdFromEvent;
            if (mode === 'chat') {
              runIdRef.current = runIdFromEvent;
              setLiveRunId(runIdFromEvent);
            }
            useAgentRunStore.getState().upsertRun({
              runId: runIdFromEvent,
              agent: 'organic',
              sessionId: sessionIdFromEvent ?? '',
              brandId: input.brandId,
              status: 'running',
              createdAt: new Date().toISOString(),
            });
            opts?.onRunStarted?.(runIdFromEvent);
            recordFrame(event);
          }
          return;
        }

        // Fenced behind another run on this session. Unenveloped (no seq) by design, so it
        // cannot collide with the seq-0 run-started frame.
        if (type === AGENT_RUN_QUEUED) {
          const data = event.data as { aheadOf?: unknown } | undefined;
          dispatch({
            type: 'STREAM_QUEUED',
            aheadOf: typeof data?.aheadOf === 'number' ? data.aheadOf : 1,
          });
          return;
        }

        recordFrame(event);
        if (type === 'response.output_text.delta') timing?.content();
        if (applyOrganicFrame(event, dispatch, mode, frameHandlers)) {
          terminal = true;
          turnEnd ??=
            type === 'response.done' ? 'done' : type?.includes('cancel') ? 'cancelled' : 'error';
        }
      };

      /**
       * `facade`: the reader is Jaina's SSE stream, read back into organic frames. Each frame
       * arrives once there, but a mixed turn can hold the organic text behind the other side's
       * answer while its cards go out, so its seqs are not in order: they are not deduped, only
       * remembered, so a re-attach starts after the last one folded.
       */
      const consumeReader = async (
        reader: ReadableStreamDefaultReader<Uint8Array>,
        facade?: StudioFrameReader,
      ): Promise<void> => {
        await readNdjsonStream({
          reader,
          onLine: (line) => {
            if (controller.signal.aborted) return;
            let events: Record<string, unknown>[];
            if (facade) {
              const chunk = sseChunkOf(line);
              events = chunk ? facade.frames(chunk) : [];
            } else {
              try {
                events = [JSON.parse(line) as Record<string, unknown>];
              } catch {
                return;
              }
            }

            for (const event of events) {
              const seq = typeof event.seq === 'number' ? event.seq : null;
              // Dedupe across the initial POST stream and any reconnect
              // GETs — both sources may overlap on the boundary frame.
              if (seq !== null && facade) {
                lastSeq = Math.max(lastSeq, seq);
              } else if (seq !== null) {
                if (seq <= lastSeq) continue;
                lastSeq = seq;
              }

              dispatchParsed(event);
            }
          },
        }).finally(flushText);
      };

      /** Send the turn to Jaina and fold its answer until it ends or drops. */
      const openJainaTurn = async (body: AgentChatInput): Promise<void> => {
        const turn = studioTurnOf(body, lastLegRef.current.get(body.sessionId));
        const token = await getBrowserAccessToken();
        // What the old Next proxy sent server-side for every studio POST (lib/organic/telemetry).
        trackOrganicChatMessageSent(body);
        const response = await facadeFetch(`${getApiBaseUrl()}${JAINA_TURN_STREAM_PATH}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(turn),
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;
        if (!response.ok || !response.body) {
          // The facade's body is a diagnostic: logged with its status, never shown. The reader
          // gets a notice the row says in their language (agentNotices).
          const detail = await response.text().catch(() => '');
          console.warn('[organic-agent] Jaina refused the studio turn', {
            status: response.status,
            detail: detail.slice(0, 500),
          });
          throw new Error(AGENT_NOTICE_TEXT[refusedTurnNotice(response.status, detail)]);
        }

        const facade = createStudioFrameReader();
        const initialReader = response.body.getReader();
        if (mode === 'chat') readerRef.current = initialReader;
        try {
          await consumeReader(initialReader, facade);
        } catch (error) {
          // As below: a dropped stream of a named run re-attaches to the organic run's log.
          if (terminal || !chatRunId || controller.signal.aborted) throw error;
        }
        const leg = facade.lastLeg();
        if (leg) lastLegRef.current.set(body.sessionId, leg);
        // Refused before the organic run started: what the organic route said with an HTTP error.
        const refusal = facade.refusal();
        if (refusal) throw new Error(refusal);
      };

      /** Send the turn and fold its live stream until it ends or drops. */
      const openTurn = async (body: AgentChatInput): Promise<void> => {
        // Proxied through the Next.js route at /api/organic/agent/chat
        // (mirrors the Jaina chat-stream pattern). The proxy attaches the
        // Supabase access token server-side from the request cookie and
        // emits the PostHog `organic_agent_chat_message_sent` event before
        // forwarding to the Backend.
        const response = await fetch('/api/organic/agent/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/x-ndjson',
          },
          body: JSON.stringify(buildOrganicChatBody(body)),
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;
        if (!response.ok || !response.body) {
          const detail = await response.text().catch(() => 'Failed to start stream.');
          throw new Error(detail || 'Failed to start stream.');
        }

        const initialReader = response.body.getReader();
        if (mode === 'chat') readerRef.current = initialReader;
        try {
          await consumeReader(initialReader);
        } catch (error) {
          // A mid-stream throw on a NAMED run is a dropped connection, not a failed
          // turn — fall into the resume loop (GET replay from after_seq, no re-billing)
          // instead of surfacing STREAM_ERROR. Without a runId there is nothing to
          // resume, so the throw propagates to the outer catch.
          if (terminal || !chatRunId || controller.signal.aborted) throw error;
        }
      };

      // Armed before the request: a backend that accepts the POST and then never writes
      // a byte is exactly the stall this guards.
      armIdleWatchdog();

      try {
        if (sent && optsRef.current?.via === 'jaina') await openJainaTurn(sent);
        else if (sent) await openTurn(sent);

        // Stream closed or broke mid-turn, or this is a re-attach. Until a terminal frame
        // arrives, replay the run's durable log from the last seq this view folded.
        //
        // The replay endpoint answers with what is stored SO FAR and closes; it does not
        // tail. So a run that is still working is POLLED, and a poll that returns nothing
        // new is not a failure — it used to be, which spent all five attempts in ~11 s and
        // told the user the connection was lost while the run was still going. Only
        // transport failures count against MAX_RECONNECT_ATTEMPTS; total silence is bounded
        // by the idle watchdog, which no poll re-arms.
        let failures = 0;
        let quietPolls = 0;
        while (!terminal && !controller.signal.aborted && chatRunId) {
          const delayMs = Math.min(
            RECONNECT_BACKOFF_MS * (failures + quietPolls + 1),
            RESUME_POLL_MAX_MS,
          );
          await new Promise<void>((resolve) => {
            const timeout = setTimeout(resolve, delayMs);
            controller.signal.addEventListener('abort', () => {
              clearTimeout(timeout);
              resolve();
            });
          });
          if (controller.signal.aborted) break;

          const seqBefore = lastSeq;
          try {
            // Proxied through /api/organic/agent/runs/[runId]/events — the server-side route
            // attaches the Supabase token from the cookie. `after_seq` is exclusive (the
            // Backend returns seq > after_seq), so it is the last seq ALREADY folded: passing
            // lastSeq + 1 skipped a frame on every resume, and when that frame was the
            // terminal one the turn could never finish.
            const resumeUrl = `/api/organic/agent/runs/${chatRunId}/events?after_seq=${lastSeq}`;
            const resumeResponse = await fetch(resumeUrl, {
              headers: {
                Accept: 'application/x-ndjson',
              },
              signal: controller.signal,
            });

            if (controller.signal.aborted) break;
            if (resumeResponse.status === 403 || resumeResponse.status === 404) {
              // Not a blip: this run cannot be read back (an older deployment without
              // chat-run persistence, or not this user's run). Polling would never end.
              throw new RunNotResumableError(resumeResponse.status);
            }
            if (!resumeResponse.ok || !resumeResponse.body) {
              throw new Error(`Stream reconnect failed (status ${resumeResponse.status}).`);
            }

            const resumeReader = resumeResponse.body.getReader();
            if (mode === 'chat') readerRef.current = resumeReader;
            await consumeReader(resumeReader);
            failures = 0;
            quietPolls = lastSeq > seqBefore ? 0 : quietPolls + 1;
          } catch (error) {
            if (controller.signal.aborted) break;
            if (error instanceof RunNotResumableError) throw error;
            failures += 1;
            if (failures >= MAX_RECONNECT_ATTEMPTS) throw error;
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Stream failed';
        if (mode === 'chat' && !controller.signal.aborted) {
          // A named run that is merely unreachable is still running server-side. The error
          // row offers to re-attach, and the first one does so silently — never a re-send,
          // which would run the question a second time.
          const resumable = chatRunId !== null && !(error instanceof RunNotResumableError);
          dispatch({
            type: 'STREAM_ERROR',
            error: resumable ? CONNECTION_LOST_MESSAGE : message,
            ...(resumable && chatRunId
              ? { transient: true, resumeRun: { runId: chatRunId, afterSeq: lastSeq } }
              : {}),
          });
        }
        return { error: message };
      } finally {
        timing?.complete(turnEnd ?? (controller.signal.aborted ? 'cancelled' : 'closed'));
        clearIdleWatchdog();
        settleTerminalRun();
        if (mode === 'chat') {
          // The turn is over (or detached): whatever the cache held is stale again.
          invalidateMessageCache(input.sessionId);
          // An aborted controller means an INTENTIONAL detach (session switch / unmount), not
          // a finished turn — the run lives on and the projection owns it now. Dispatching
          // STREAM_COMPLETE here would clear the streaming state of whatever session is now on
          // screen. A natural end already dispatched STREAM_COMPLETE via the terminal frame.
          //
          // The watchdog is the exception: it aborts precisely BECAUSE the turn will never
          // end on its own, so its abort must settle the transcript rather than leave the
          // assistant bubble rendering as streaming forever.
          if (abortRef.current === controller) {
            flushTextRef.current = null;
            readerRef.current = null;
            if (!controller.signal.aborted || idleTimedOut) dispatch({ type: 'STREAM_COMPLETE' });
            setIsStreaming(false);
          }
        } else {
          controlAbortRefs.current.delete(controller);
        }
      }

      return {};
    },
    // Match original hook contract: opts is captured by closure rather than
    // listed as a dep so consumers don't have to memoize the options object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dispatch, releaseReader],
  );

  const start = useCallback(
    (input: AgentChatInput) => runStream(input, 'chat', { send: input }),
    [runStream],
  );
  // Pick a run back up after its connection was lost. Only the run's identity is needed: the
  // turn was already sent, and nothing is re-sent.
  const reattach = useCallback(
    (target: { brandId: string; sessionId: string; run: ResumableRun }) =>
      runStream({ brandId: target.brandId, sessionId: target.sessionId }, 'chat', {
        resume: target.run,
      }),
    [runStream],
  );
  const startControl = useCallback(
    (input: AgentChatInput) => runStream(input, 'control', { send: input }),
    [runStream],
  );

  // The run THIS reader owns. The store projection uses it to stay off the run we are already
  // folding — exactly one folder per run, or every delta lands twice.
  //
  // `detach` is exported so the panel can release the local reader when the user switches
  // sessions mid-run: the run keeps executing (Backend + app-level store), and the projection
  // reattaches when they come back. Without this, the reader would keep dispatching the old
  // session's frames into a reducer that has already switched to a different transcript.
  return { start, startControl, reattach, cancel, detach, isStreaming, liveRunId };
}
