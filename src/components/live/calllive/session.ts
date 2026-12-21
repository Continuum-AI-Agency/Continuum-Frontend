'use client';

// A call in progress, held outside React. The live-call panel sits in the Agency sheet, and the
// sheet closes the moment the person opens the call's canvas to share it — which unmounted the
// panel and, with it, the microphone: the call went quiet exactly when it was meant to be heard
// (the demo regression). The stream, the chunk queue and the recognizer now live here, one call
// at a time for the whole app; the panel and the header's live indicator are views over it.
//
// Chunks go one at a time, in order, each retried under the same number when it does not arrive
// (the Backend never appends a chunk twice). Words that could not be sent go back to the paste box.

import type { CallLiveCloseResponse, CallLiveVia, LiveCallStream } from '@continuum/contracts';
import { useSyncExternalStore } from 'react';
import { ApiError } from '@/lib/api/errors';
import { type CallLiveApi, callLiveApi } from './api';
import {
  type SpeechRecognitionCtor,
  type SpeechRecognitionLike,
  speechRecognitionCtor,
} from './speech';

export type CallLiveProblem =
  | 'startFailed'
  | 'notDeployed'
  | 'readOnly'
  | 'chunkFailed'
  | 'endFailed';

/** Why the microphone stopped by itself: the person said no, there is no microphone, or the
 *  browser's recognition service does not answer (it needs Google's servers in Chrome/Edge). */
export type MicProblem = 'denied' | 'noDevice' | 'unavailable';

export type CallLiveSnapshot = {
  brandId: string | null;
  stream: LiveCallStream | null;
  starting: boolean;
  ending: boolean;
  closed: CallLiveCloseResponse | null;
  capped: boolean;
  problem: CallLiveProblem | null;
  paste: string;
  listening: boolean;
  interim: string;
  micProblem: MicProblem | null;
};

const IDLE: CallLiveSnapshot = {
  brandId: null,
  stream: null,
  starting: false,
  ending: false,
  closed: null,
  capped: false,
  problem: null,
  paste: '',
  listening: false,
  interim: '',
  micProblem: null,
};

const RETRIES = 2;
/** More restarts than this inside the window with nothing heard: the recognizer is not working. */
const RESTARTS_MAX = 5;
const RESTART_WINDOW_MS = 10_000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const refusedAsNotDeployed = (err: unknown) =>
  err instanceof ApiError && err.status === 502 && err.payload?.error === 'calllive_not_deployed';
const isConflict = (err: unknown) => err instanceof ApiError && err.status === 409;
/** Starting, streaming and closing a call need an operator or above (the Backend says read_only;
 *  to a brand's client, who sees no calls, client_forbidden): either reads as the role's answer. */
const refusedAsReadOnly = (err: unknown) =>
  err instanceof ApiError &&
  err.status === 403 &&
  (err.payload?.error === 'read_only' || err.payload?.error === 'client_forbidden');

function micProblemOf(error: string): MicProblem | null {
  if (error === 'not-allowed' || error === 'service-not-allowed') return 'denied';
  if (error === 'audio-capture') return 'noDevice';
  if (error === 'network' || error === 'language-not-supported') return 'unavailable';
  // 'no-speech' and 'aborted' are a pause, not a failure: the recognizer restarts on its end.
  return null;
}

export type CallLiveSession = ReturnType<typeof createCallLiveSession>;

export function createCallLiveSession(
  deps: { api?: CallLiveApi; speech?: SpeechRecognitionCtor | null } = {},
) {
  const api = deps.api ?? callLiveApi;
  let state: CallLiveSnapshot = IDLE;
  const listeners = new Set<() => void>();
  let queue: Promise<void> = Promise.resolve();
  let nextSeq = 0;
  let recognition: SpeechRecognitionLike | null = null;
  let wanted = false;
  let restarts: number[] = [];

  const set = (patch: Partial<CallLiveSnapshot>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const handBack = (words: string) =>
    set({ paste: state.paste ? `${words}\n${state.paste}` : words });

  const speechCtor = () => (deps.speech === undefined ? speechRecognitionCtor() : deps.speech);

  function stopMic() {
    wanted = false;
    const r = recognition;
    recognition = null;
    r?.stop();
    set({ listening: false, interim: '' });
  }

  function adopt(brandId: string, next: LiveCallStream) {
    if (state.brandId !== brandId) stopMic();
    nextSeq = Math.max(state.brandId === brandId ? nextSeq : 0, next.chunks);
    set({ brandId, stream: next, closed: null, problem: null });
  }

  function send(text: string, via: CallLiveVia, locale: 'es' | 'en') {
    const current = state.stream;
    const brandId = state.brandId;
    const words = text.trim();
    if (!current || !brandId || !words) return;
    nextSeq += 1;
    const seq = nextSeq;
    queue = queue.then(async () => {
      for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
        try {
          const taken = await api.chunk(current.id, { brandId, seq, text: words, via, locale });
          const prev = state.stream;
          set({
            stream: prev && prev.chunks > taken.stream.chunks ? prev : taken.stream,
            capped: taken.capped,
            problem: null,
          });
          return;
        } catch (err) {
          if (refusedAsReadOnly(err)) {
            handBack(words);
            set({ problem: 'readOnly' });
            return;
          }
          if (isConflict(err) || attempt === RETRIES) {
            // Back in step with the Backend's count; the words wait in the box to be sent again.
            const fresh = await api.get(brandId, current.id).catch(() => null);
            if (fresh) {
              nextSeq = fresh.stream.chunks;
              set({ stream: fresh.stream });
            }
            handBack(words);
            set({ problem: 'chunkFailed' });
            return;
          }
          await wait(600 * (attempt + 1));
        }
      }
    });
  }

  function startMic(lang: string, locale: 'es' | 'en') {
    const ctor = speechCtor();
    if (!ctor || recognition || !state.stream) return;
    const r = new ctor();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (event) => {
      restarts = [];
      let heard = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result?.[0]?.transcript.trim() ?? '';
        if (!result || !text) continue;
        if (result.isFinal) send(text, 'speech', locale);
        else heard = `${heard} ${text}`.trim();
      }
      set({ interim: heard });
    };
    r.onerror = (event) => {
      const problem = micProblemOf(event.error);
      if (!problem) return;
      wanted = false;
      set({ micProblem: problem });
    };
    r.onend = () => {
      if (wanted && recognition === r) {
        const now = Date.now();
        restarts = [...restarts.filter((at) => now - at < RESTART_WINDOW_MS), now];
        if (restarts.length <= RESTARTS_MAX) {
          try {
            r.start();
            return;
          } catch {
            // The recognizer would not start again; it is reported as unavailable just below.
          }
        }
        set({ micProblem: 'unavailable' });
      }
      if (recognition === r) recognition = null;
      wanted = false;
      set({ listening: false, interim: '' });
    };
    wanted = true;
    restarts = [];
    recognition = r;
    set({ micProblem: null });
    try {
      r.start();
      set({ listening: true });
    } catch {
      recognition = null;
      wanted = false;
      set({ listening: false, micProblem: 'unavailable' });
    }
  }

  return {
    get: () => state,
    /** The snapshot of no call, one stable object (a view of another brand's call shows it). */
    idle: IDLE,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Whether this browser can transcribe speech at all. */
    speechSupported: () => speechCtor() !== null,
    setPaste: (paste: string) => set({ paste }),
    adopt,
    send,
    startMic,
    stopMic,
    async start(brandId: string, title: string, locale: 'es' | 'en') {
      stopMic();
      set({ ...IDLE, brandId, starting: true });
      try {
        const started = await api.start(brandId, title, locale);
        nextSeq = 0;
        queue = Promise.resolve();
        adopt(brandId, started.stream);
      } catch (err) {
        set({
          problem: refusedAsNotDeployed(err)
            ? 'notDeployed'
            : refusedAsReadOnly(err)
              ? 'readOnly'
              : 'startFailed',
        });
      } finally {
        set({ starting: false });
      }
    },
    async end(locale: 'es' | 'en') {
      const stream = state.stream;
      const brandId = state.brandId;
      if (!stream || !brandId) return;
      stopMic();
      set({ ending: true, problem: null });
      try {
        await queue;
        const result = await api.close(brandId, stream.id, locale);
        set({ closed: result, stream: result.stream });
      } catch (err) {
        set({ problem: refusedAsReadOnly(err) ? 'readOnly' : 'endFailed' });
      } finally {
        set({ ending: false });
      }
    },
    /** Back to no call (after its review was seen). */
    reset() {
      stopMic();
      nextSeq = 0;
      queue = Promise.resolve();
      set(IDLE);
    },
  };
}

let shared: CallLiveSession | null = null;

/** The app's one call in progress. */
export function sharedCallLiveSession(): CallLiveSession {
  shared ??= createCallLiveSession();
  return shared;
}

/** The call as this brand sees it: another brand's call is not this brand's. */
export function useCallLiveSnapshot(session: CallLiveSession, brandId: string): CallLiveSnapshot {
  const shared = useSyncExternalStore(session.subscribe, session.get, session.get);
  if (shared.brandId === null || shared.brandId === brandId) return shared;
  return session.idle;
}
