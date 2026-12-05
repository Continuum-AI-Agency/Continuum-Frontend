'use client';

// The browser's own speech recognition (Web Speech API), where it has one. Feature-detected: Chrome
// and Edge expose `webkitSpeechRecognition`, some browsers `SpeechRecognition`, others neither — then
// the panel offers only the paste box. Each FINAL result is one chunk of the call; interim words are
// shown while they are still being heard and never sent. Recognition stops by itself after a
// silence, so it is restarted for as long as the person keeps the microphone on.

import { useCallback, useEffect, useRef, useState } from 'react';

type SpeechAlternative = { transcript: string };
type SpeechResult = { isFinal: boolean; length: number; [index: number]: SpeechAlternative };
export type SpeechResultEvent = {
  resultIndex: number;
  results: { length: number; [index: number]: SpeechResult };
};
export type SpeechErrorEvent = { error: string };

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

export type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

type SpeechWindow = {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
};

/** The browser's speech recognition constructor, or null when it has none. */
export function speechRecognitionCtor(
  win: unknown = globalThis.window,
): SpeechRecognitionCtor | null {
  if (!win || typeof win !== 'object') return null;
  const w = win as SpeechWindow;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** The recognition language: the browser's own when it speaks the page's language, else a default. */
export function recognitionLang(locale: 'es' | 'en', browser?: string): string {
  if (browser?.toLowerCase().startsWith(locale)) return browser;
  return locale === 'es' ? 'es-419' : 'en-US';
}

export type SpeechChunks = {
  supported: boolean;
  listening: boolean;
  interim: string;
  denied: boolean;
  start(): void;
  stop(): void;
};

export function useSpeechChunks(params: {
  ctor: SpeechRecognitionCtor | null;
  lang: string;
  onFinal: (text: string) => void;
}): SpeechChunks {
  const { ctor, lang } = params;
  const onFinal = useRef(params.onFinal);
  onFinal.current = params.onFinal;
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const wanted = useRef(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [denied, setDenied] = useState(false);

  const stop = useCallback(() => {
    wanted.current = false;
    recognition.current?.stop();
    recognition.current = null;
    setListening(false);
    setInterim('');
  }, []);

  const start = useCallback(() => {
    if (!ctor || recognition.current) return;
    const r = new ctor();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (event) => {
      let heard = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result?.[0]?.transcript.trim() ?? '';
        if (!result || !text) continue;
        if (result.isFinal) onFinal.current(text);
        else heard = `${heard} ${text}`.trim();
      }
      setInterim(heard);
    };
    r.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setDenied(true);
        wanted.current = false;
      }
    };
    r.onend = () => {
      if (wanted.current && recognition.current === r) {
        r.start();
        return;
      }
      if (recognition.current === r) recognition.current = null;
      setListening(false);
    };
    wanted.current = true;
    recognition.current = r;
    setDenied(false);
    r.start();
    setListening(true);
  }, [ctor, lang]);

  useEffect(() => stop, [stop]);

  return { supported: ctor !== null, listening, interim, denied, start, stop };
}
