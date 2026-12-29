'use client';

// The browser's own speech recognition (Web Speech API), where it has one. Feature-detected: Chrome
// and Edge expose `webkitSpeechRecognition` (or `SpeechRecognition`), others neither. Chrome 159
// also takes an audio track to listen to — `start(track)` — which is how Live hears the call's tab
// and not only the microphone (llamadas-pantallas.md, «Prueba de Chrome»). A recognizer that has
// `available()` (the on-device API that came with the track argument) is taken to accept one.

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
  start(track?: MediaStreamTrack): void;
  stop(): void;
}

export type SpeechRecognitionCtor = (new () => SpeechRecognitionLike) & {
  available?: unknown;
};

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

/** Whether this recognizer listens to a track it is given (Chrome 159's `start(track)`). */
export function speechTakesTrack(ctor: SpeechRecognitionCtor | null): boolean {
  return ctor !== null && typeof ctor.available === 'function';
}

/** The recognition language: the browser's own when it speaks the page's language, else a default. */
export function recognitionLang(locale: 'es' | 'en', browser?: string): string {
  if (browser?.toLowerCase().startsWith(locale)) return browser;
  return locale === 'es' ? 'es-419' : 'en-US';
}
