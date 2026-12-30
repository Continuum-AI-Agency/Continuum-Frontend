'use client';

// Who turns the call's sound into phrases. One interface (CallTranscriber) so a paid provider
// (AssemblyAI, Soniox) can take Chrome's place later without the session or the screens changing;
// v1 ships Chrome's own recognizer only, listening to two tracks: the call's tab («Cliente») and
// the microphone («Agencia»).
//
// A phrase is due on the board ≤ 6 s after it was said. Chrome closes a result late (the last one
// of a test clip closed only when the recognizer stopped), so each side cuts its own phrase on
// silence: interim words that have not changed for SILENCE_MS are sent as the phrase, and the
// final result Chrome gives later sends only the words not sent yet (createPhraseCutter).

import type { CallSpeakerSide } from '@continuum/contracts';
import {
  type SpeechRecognitionCtor,
  type SpeechRecognitionLike,
  speechRecognitionCtor,
  speechTakesTrack,
} from './speech';

/** Interim words unchanged this long are a finished phrase. */
export const SILENCE_MS = 900;
/** More restarts than this inside the window with nothing heard: the recognizer is not working. */
const RESTARTS_MAX = 5;
const RESTART_WINDOW_MS = 10_000;

export type TranscriberProblem = 'denied' | 'unavailable' | 'model_missing';

export type TranscriberHandle = { stop(): void };

export type TranscriberInput = {
  track: MediaStreamTrack;
  side: CallSpeakerSide;
  lang: string;
  /** A finished phrase, its words only (never words sent before). */
  onPhrase(text: string): void;
  /** What is being said now (shown, never sent). */
  onInterim?(text: string): void;
  onProblem?(problem: TranscriberProblem): void;
};

export interface CallTranscriber {
  readonly name: string;
  /** Whether it can listen to a track (the call's tab), not only the default microphone. */
  readonly hearsTracks: boolean;
  listen(input: TranscriberInput): TranscriberHandle;
}

type Timers = {
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
};

const browserTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

const wordsOf = (text: string) => text.trim().split(/\s+/).filter(Boolean);
const fold = (word: string) =>
  word
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '');

/** The words of `full` after the ones already sent (compared word by word, accents and case aside). */
export function unsentWords(full: string, sent: string): string {
  const all = wordsOf(full);
  const before = wordsOf(sent);
  let shared = 0;
  while (shared < all.length && shared < before.length && fold(all[shared] ?? '') === fold(before[shared] ?? ''))
    shared += 1;
  // The recognizer rewrote words already sent: only what follows them is new.
  const from = shared < before.length ? Math.max(shared, before.length) : shared;
  return all.slice(Math.min(from, all.length)).join(' ');
}

/**
 * One side's phrase cutter: `interim` with what Chrome hears now, `final` with what it settled.
 * A pause of `silenceMs` in the interim words sends them; the final sends only what is left.
 */
export function createPhraseCutter(options: {
  silenceMs?: number;
  onPhrase(text: string): void;
  timers?: Timers;
}) {
  const silenceMs = options.silenceMs ?? SILENCE_MS;
  const timers = options.timers ?? browserTimers;
  let interim = '';
  let sent = '';
  let timer: unknown = null;
  const cancel = () => {
    if (timer !== null) timers.clear(timer);
    timer = null;
  };
  const flush = () => {
    timer = null;
    const words = unsentWords(interim, sent);
    if (!words) return;
    sent = interim;
    options.onPhrase(words);
  };
  return {
    interim(text: string) {
      if (text.trim() === interim.trim()) return;
      interim = text;
      cancel();
      timer = timers.set(flush, silenceMs);
    },
    final(text: string) {
      cancel();
      const words = unsentWords(text, sent);
      interim = '';
      sent = '';
      if (words) options.onPhrase(words);
    },
    /** The call stopped: whatever was being said is a phrase. */
    stop() {
      cancel();
      flush();
      interim = '';
      sent = '';
    },
  };
}

function problemOf(error: string): TranscriberProblem | null {
  if (error === 'not-allowed' || error === 'service-not-allowed') return 'denied';
  if (error === 'language-not-supported') return 'model_missing';
  if (error === 'network' || error === 'audio-capture') return 'unavailable';
  // 'no-speech' and 'aborted' are a pause, not a failure: the recognizer restarts on its end.
  return null;
}

/** Chrome's recognizer on a track: one recognizer per side, restarted on its end. */
export function chromeTranscriber(
  ctor: SpeechRecognitionCtor | null = speechRecognitionCtor(),
  timers: Timers = browserTimers,
): CallTranscriber | null {
  if (!ctor) return null;
  const hearsTracks = speechTakesTrack(ctor);
  return {
    name: 'chrome',
    hearsTracks,
    listen({ track, lang, onPhrase, onInterim, onProblem }) {
      const cutter = createPhraseCutter({ onPhrase, timers });
      let wanted = true;
      let restarts: number[] = [];
      const r: SpeechRecognitionLike = new ctor();
      r.lang = lang;
      r.continuous = true;
      r.interimResults = true;
      const begin = () => (hearsTracks ? r.start(track) : r.start());
      r.onresult = (event) => {
        restarts = [];
        let heard = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result?.[0]?.transcript.trim() ?? '';
          if (!result || !text) continue;
          if (result.isFinal) cutter.final(text);
          else heard = `${heard} ${text}`.trim();
        }
        if (heard) cutter.interim(heard);
        onInterim?.(heard);
      };
      r.onerror = (event) => {
        const problem = problemOf(event.error);
        if (!problem) return;
        wanted = false;
        onProblem?.(problem);
      };
      r.onend = () => {
        if (!wanted) return;
        const now = Date.now();
        restarts = [...restarts.filter((at) => now - at < RESTART_WINDOW_MS), now];
        if (restarts.length > RESTARTS_MAX || track.readyState === 'ended') {
          wanted = false;
          onProblem?.('unavailable');
          return;
        }
        try {
          begin();
        } catch {
          // A recognizer that will not start again is reported as unavailable.
          wanted = false;
          onProblem?.('unavailable');
        }
      };
      try {
        begin();
      } catch {
        wanted = false;
        onProblem?.('unavailable');
      }
      return {
        stop() {
          wanted = false;
          cutter.stop();
          r.stop();
        },
      };
    },
  };
}
