'use client';

// The call being listened to on this computer, held outside React: one call at a time for the
// whole app, so switching tabs, opening the chat or closing a dialog never stops the listening.
// It owns the two sources (the call's tab and the microphone), their level meters, one
// transcriber per source, and the chunk queue to the Backend: each finished phrase is one chunk,
// labelled with its side, sent in order and retried under the same number (the Backend never
// appends a chunk twice). The cards themselves are read by useCallCards; a chunk's reply that
// already carries a card bumps `cardsSeen` so the board re-reads at once.

import type {
  CallLiveCloseResponse,
  CallSpeakerSide,
  LiveCallStream,
} from '@continuum/contracts';
import { useSyncExternalStore } from 'react';
import { ApiError } from '@/lib/api/errors';
import { type CallLiveApi, callLiveApi } from './api';
import {
  type CallMic,
  type CallTab,
  createOnlyYouWatch,
  type LevelMeter,
  levelMeter,
  type OnlyYouReason,
  pickCallTab,
  stopStream,
} from './capture';
import { type CallTranscriber, chromeTranscriber, type TranscriberHandle } from './transcriber';

export type CallProblem =
  | 'startFailed'
  | 'notDeployed'
  | 'readOnly'
  | 'chunkFailed'
  | 'endFailed'
  | 'noTranscriber'
  | 'denied'
  | 'modelMissing'
  | 'recognizerUnavailable';

export type CallPhase = 'idle' | 'starting' | 'listening' | 'ending' | 'closed';

export type CallSourceView = { label: string; hasAudio: boolean; surface?: CallTab['surface'] };

export type CallSnapshot = {
  brandId: string | null;
  stream: LiveCallStream | null;
  phase: CallPhase;
  /** When this computer started listening (Date.now()), for the banner's clock. */
  listeningSince: number | null;
  tab: CallSourceView | null;
  mic: CallSourceView | null;
  levels: { tab: number; mic: number };
  onlyYou: OnlyYouReason | null;
  /** The person chose «Seguir solo con mi micrófono». */
  micOnly: boolean;
  closed: CallLiveCloseResponse | null;
  problem: CallProblem | null;
  /** Bumped when a chunk's reply carried a card: the board re-reads the cards. */
  cardsSeen: number;
};

const IDLE: CallSnapshot = {
  brandId: null,
  stream: null,
  phase: 'idle',
  listeningSince: null,
  tab: null,
  mic: null,
  levels: { tab: 0, mic: 0 },
  onlyYou: null,
  micOnly: false,
  closed: null,
  problem: null,
  cardsSeen: 0,
};

const RETRIES = 2;
const LEVEL_EVERY_MS = 250;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const refusedAsNotDeployed = (err: unknown) =>
  err instanceof ApiError && err.status === 502 && err.payload?.error === 'calllive_not_deployed';
const isConflict = (err: unknown) => err instanceof ApiError && err.status === 409;
/** Starting, streaming and closing a call need an operator or above (read_only / client_forbidden). */
const refusedAsReadOnly = (err: unknown) =>
  err instanceof ApiError &&
  err.status === 403 &&
  (err.payload?.error === 'read_only' || err.payload?.error === 'client_forbidden');

export type StartInput = {
  brandId: string;
  title: string;
  locale: 'es' | 'en';
  /** The recognition language (es-419…). */
  lang: string;
  /** A board kept from an earlier call; none opens a new one. */
  canvasId?: string | null;
  tab: CallTab | null;
  mic: CallMic | null;
};

export type CallLiveSession = ReturnType<typeof createCallLiveSession>;

export function createCallLiveSession(
  deps: {
    api?: CallLiveApi;
    transcriber?: CallTranscriber | null;
    meter?: (track: MediaStreamTrack | null) => LevelMeter;
    pickTab?: () => Promise<CallTab | null>;
  } = {},
) {
  const api = deps.api ?? callLiveApi;
  const meterOf = deps.meter ?? levelMeter;
  const pickTab = deps.pickTab ?? (() => pickCallTab());
  let state: CallSnapshot = IDLE;
  const listeners = new Set<() => void>();
  let queue: Promise<void> = Promise.resolve();
  let nextSeq = 0;
  let locale: 'es' | 'en' = 'es';
  let lang = 'es-419';
  const sources: Record<CallSpeakerSide, { stream: MediaStream | null; meter: LevelMeter; listening: TranscriberHandle | null }> = {
    client: { stream: null, meter: meterOf(null), listening: null },
    agency: { stream: null, meter: meterOf(null), listening: null },
  };
  let ticker: ReturnType<typeof setInterval> | null = null;
  let watch = createOnlyYouWatch(true);

  const transcriber = () =>
    deps.transcriber === undefined ? chromeTranscriber() : deps.transcriber;

  const set = (patch: Partial<CallSnapshot>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };

  function send(text: string, side: CallSpeakerSide) {
    const current = state.stream;
    const brandId = state.brandId;
    const words = text.trim();
    if (!current || !brandId || !words) return;
    nextSeq += 1;
    const seq = nextSeq;
    queue = queue.then(async () => {
      for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
        try {
          const taken = await api.chunk(current.id, {
            brandId,
            seq,
            text: words,
            via: 'speech',
            side,
            locale,
          });
          const prev = state.stream;
          set({
            stream: prev && prev.chunks > taken.stream.chunks ? prev : taken.stream,
            problem: null,
            ...(taken.cards.length > 0 ? { cardsSeen: state.cardsSeen + 1 } : {}),
          });
          return;
        } catch (err) {
          if (refusedAsReadOnly(err)) {
            set({ problem: 'readOnly' });
            return;
          }
          if (isConflict(err) || attempt === RETRIES) {
            // Back in step with the Backend's count; this phrase is lost, the next ones go on.
            const fresh = await api.get(brandId, current.id).catch(() => null);
            if (fresh) {
              nextSeq = Math.max(nextSeq, fresh.stream.chunks);
              set({ stream: fresh.stream });
            }
            set({ problem: 'chunkFailed' });
            return;
          }
          await wait(600 * (attempt + 1));
        }
      }
    });
  }

  function listenTo(side: CallSpeakerSide, stream: MediaStream | null, track: MediaStreamTrack | null) {
    const source = sources[side];
    source.listening?.stop();
    source.meter.stop();
    if (source.stream && source.stream !== stream) stopStream(source.stream);
    source.stream = stream;
    source.meter = meterOf(track);
    source.listening = null;
    const hearing = transcriber();
    if (!track || !hearing) return;
    // Without track support only the microphone can be heard (the default input).
    if (side === 'client' && !hearing.hearsTracks) return;
    source.listening = hearing.listen({
      track,
      side,
      lang,
      onPhrase: (text) => send(text, side),
      onProblem: (problem) =>
        set({
          problem:
            problem === 'denied'
              ? 'denied'
              : problem === 'model_missing'
                ? 'modelMissing'
                : 'recognizerUnavailable',
        }),
    });
  }

  function tick() {
    const levels = { tab: sources.client.meter.level(), mic: sources.agency.meter.level() };
    const onlyYou = state.micOnly ? null : watch.tick(levels, LEVEL_EVERY_MS);
    set({ levels, onlyYou });
  }

  function releaseSources() {
    if (ticker) clearInterval(ticker);
    ticker = null;
    for (const side of ['client', 'agency'] as const) {
      const source = sources[side];
      source.listening?.stop();
      source.listening = null;
      source.meter.stop();
      source.meter = meterOf(null);
      stopStream(source.stream);
      source.stream = null;
    }
  }

  function adoptTab(tab: CallTab | null) {
    // A tab with sound is heard only where the recognizer takes a track; elsewhere it is «Solo te oigo a ti».
    const heard = tab?.track != null && (transcriber()?.hearsTracks ?? false);
    watch = createOnlyYouWatch(heard);
    listenTo('client', tab?.stream ?? null, tab?.track ?? null);
    // Chrome's «Dejar de compartir» ends the tab: Live keeps the microphone and says so.
    tab?.stream.getVideoTracks()[0]?.addEventListener('ended', () => {
      if (sources.client.stream === tab.stream) {
        listenTo('client', null, null);
        watch = createOnlyYouWatch(false);
        set({ tab: null });
      }
    });
    set({
      tab: tab ? { label: tab.label, hasAudio: tab.track !== null, surface: tab.surface } : null,
      onlyYou: heard ? null : state.micOnly ? null : 'no_tab_audio',
    });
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
    /** Whether this browser can transcribe at all, and whether it can hear the call's tab. */
    support() {
      const hearing = transcriber();
      return { transcribes: hearing !== null, hearsTab: hearing?.hearsTracks ?? false };
    },
    async start(input: StartInput) {
      releaseSources();
      locale = input.locale;
      lang = input.lang;
      set({ ...IDLE, brandId: input.brandId, phase: 'starting' });
      if (!transcriber()) {
        stopStream(input.tab?.stream);
        stopStream(input.mic?.stream);
        set({ phase: 'idle', problem: 'noTranscriber' });
        return false;
      }
      try {
        const started = await api.start(input.brandId, input.title, input.locale, input.canvasId);
        nextSeq = started.stream.chunks;
        queue = Promise.resolve();
        set({ stream: started.stream, phase: 'listening', listeningSince: Date.now() });
        adoptTab(input.tab);
        listenTo('agency', input.mic?.stream ?? null, input.mic?.track ?? null);
        set({ mic: input.mic ? { label: input.mic.label, hasAudio: true } : null });
        ticker = setInterval(tick, LEVEL_EVERY_MS);
        return true;
      } catch (err) {
        stopStream(input.tab?.stream);
        stopStream(input.mic?.stream);
        set({
          phase: 'idle',
          problem: refusedAsNotDeployed(err)
            ? 'notDeployed'
            : refusedAsReadOnly(err)
              ? 'readOnly'
              : 'startFailed',
        });
        return false;
      }
    },
    /** «Elegir la pestaña» (screen 8): Chrome's picker again; the microphone keeps going. */
    async chooseTabAgain() {
      if (state.phase !== 'listening') return;
      const tab = await pickTab();
      if (tab) set({ micOnly: false });
      if (tab) adoptTab(tab);
    },
    /** «Seguir solo con mi micrófono»: the warning goes away; the banner keeps saying so. */
    continueMicOnly: () => set({ micOnly: true, onlyYou: null }),
    async stop() {
      const stream = state.stream;
      const brandId = state.brandId;
      if (!stream || !brandId) return;
      // The last words being said go out before the call closes.
      for (const side of ['client', 'agency'] as const) sources[side].listening?.stop();
      set({ phase: 'ending', problem: null });
      releaseSources();
      try {
        await queue;
        const result = await api.close(brandId, stream.id, locale);
        set({ phase: 'closed', closed: result, stream: result.stream });
      } catch (err) {
        set({ phase: 'listening', problem: refusedAsReadOnly(err) ? 'readOnly' : 'endFailed' });
      }
    },
    /** Back to no call (after the close was decided). */
    reset() {
      releaseSources();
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
export function useCallLiveSnapshot(session: CallLiveSession, brandId: string): CallSnapshot {
  const snapshot = useSyncExternalStore(session.subscribe, session.get, session.get);
  if (snapshot.brandId === null || snapshot.brandId === brandId) return snapshot;
  return session.idle;
}
