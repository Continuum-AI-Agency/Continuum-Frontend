'use client';

// The browser's own speech recognition (Web Speech API), where it has one. Feature-detected: Chrome
// and Edge expose `webkitSpeechRecognition`, some browsers `SpeechRecognition`, others neither — then
// the panel offers only the paste box. The recognizer is driven by the call session (session.ts):
// each FINAL result is one chunk of the call, interim words are shown and never sent.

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
