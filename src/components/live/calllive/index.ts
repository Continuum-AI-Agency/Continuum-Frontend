// Continuum Live V3 — «Live escucha la llamada» (calllive, screens approved 2026-12-28). Live hears
// the call from its Chrome tab and the microphone, proposes grey cards on the board, and anyone on
// the call with access to the brand approves them; a board can be kept for the next call.
export { type CallLiveApi, callLiveApi, callLiveQueryKeys } from './api';
export { CallBoardLayer } from './CallBoardLayer';
export { CallListenRow, CallStartHost, useCallListenState } from './CallListenRow';
export { callLiveCopy, useCallLiveLocale } from './copy';
export { CallLiveDeps, useCallTabMarks } from './hooks';
export { type CallLiveSession, createCallLiveSession, sharedCallLiveSession } from './session';
export { recognitionLang, speechRecognitionCtor } from './speech';
