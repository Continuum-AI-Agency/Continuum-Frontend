// The words the call import and review say, in the two languages Live ships in. Every question,
// request, decision and quote arrives from the Backend's extraction of the transcript.

import { useLocale } from 'next-intl';

export type CallsLocale = 'es' | 'en';

export function callsLocaleOf(locale: string | null | undefined): CallsLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export type CallsCopy = {
  title: string;
  description: string;
  callTitle: string;
  callTitlePlaceholder: string;
  occurredAt: string;
  paste: string;
  pastePlaceholder: string;
  upload: string;
  uploadHint: string;
  fileRead: (name: string) => string;
  fileUnsupported: string;
  submit: string;
  submitting: string;
  failed: string;
  extractionFailed: string;
  summary: string;
  questions: (n: number) => string;
  requests: (n: number) => string;
  decisions: (n: number) => string;
  questionModule: string;
  requestInbox: string;
  decisionEvent: string;
  openSession: string;
  reviewed: string;
  share: string;
  shareHint: string;
  at: (clock: string) => string;
  none: string;
  recentTitle: string;
  fromGranola: string;
  buildCanvas: string;
  building: string;
  buildFailed: string;
  noCanvasYet: string;
};

const ES: CallsCopy = {
  title: 'Sesión desde una llamada',
  description:
    'Pega o sube la transcripción. Live arma la sesión: un módulo por pregunta, un pedido en la Bandeja por cada pedido y un evento por cada decisión. Nada se ejecuta sin la Bandeja.',
  callTitle: 'Nombre de la llamada',
  callTitlePlaceholder: 'Revisión semanal',
  occurredAt: 'Cuándo fue',
  paste: 'Transcripción',
  pastePlaceholder: 'Pega aquí el texto, un VTT o un SRT…',
  upload: 'Subir archivo',
  uploadHint: '.txt, .vtt, .srt o .docx',
  fileRead: (name) => `Leído: ${name}`,
  fileUnsupported: 'Ese archivo no es .txt, .vtt, .srt ni .docx.',
  submit: 'Armar la sesión',
  submitting: 'Leyendo la llamada…',
  failed: 'No pudimos armar la sesión.',
  extractionFailed: 'La llamada se guardó pero no se pudo leer:',
  summary: 'Resumen',
  questions: (n) => (n === 1 ? '1 pregunta' : `${n} preguntas`),
  requests: (n) => (n === 1 ? '1 pedido' : `${n} pedidos`),
  decisions: (n) => (n === 1 ? '1 decisión' : `${n} decisiones`),
  questionModule: 'Módulo en la sesión',
  requestInbox: 'Propuesta en la Bandeja',
  decisionEvent: 'Evento en la línea de tiempo',
  openSession: 'Abrir la sesión',
  reviewed: 'Revisé la sesión',
  share: 'Compartir',
  shareHint: 'Revisa la sesión antes de compartirla.',
  at: (clock) => `min ${clock}`,
  none: 'Nada en esta llamada.',
  recentTitle: 'Llamadas recientes',
  fromGranola: 'Granola',
  buildCanvas: 'Armar el lienzo',
  building: 'Armando el lienzo…',
  buildFailed: 'No pudimos armar el lienzo. Un operador o un admin de la marca lo arma.',
  noCanvasYet: 'El equipo de Continuum importó esta llamada; su lienzo todavía no está armado.',
};

const EN: CallsCopy = {
  title: 'Session from a call',
  description:
    'Paste or upload the transcript. Live builds the session: a module per question, a request in the Inbox per request and an event per decision. Nothing runs without the Inbox.',
  callTitle: 'Call name',
  callTitlePlaceholder: 'Weekly review',
  occurredAt: 'When it happened',
  paste: 'Transcript',
  pastePlaceholder: 'Paste the text, a VTT or an SRT here…',
  upload: 'Upload a file',
  uploadHint: '.txt, .vtt, .srt or .docx',
  fileRead: (name) => `Read: ${name}`,
  fileUnsupported: 'That file is not .txt, .vtt, .srt or .docx.',
  submit: 'Build the session',
  submitting: 'Reading the call…',
  failed: 'We could not build the session.',
  extractionFailed: 'The call was saved but could not be read:',
  summary: 'Summary',
  questions: (n) => (n === 1 ? '1 question' : `${n} questions`),
  requests: (n) => (n === 1 ? '1 request' : `${n} requests`),
  decisions: (n) => (n === 1 ? '1 decision' : `${n} decisions`),
  questionModule: 'Module in the session',
  requestInbox: 'Proposal in the Inbox',
  decisionEvent: 'Event on the timeline',
  openSession: 'Open the session',
  reviewed: 'I reviewed the session',
  share: 'Share',
  shareHint: 'Review the session before sharing it.',
  at: (clock) => `min ${clock}`,
  none: 'Nothing on this call.',
  recentTitle: 'Recent calls',
  fromGranola: 'Granola',
  buildCanvas: 'Build the canvas',
  building: 'Building the canvas…',
  buildFailed: 'We could not build the canvas. A brand operator or admin builds it.',
  noCanvasYet: 'The Continuum team imported this call; its canvas is not built yet.',
};

export function callsCopy(locale: CallsLocale): CallsCopy {
  return locale === 'es' ? ES : EN;
}

export function useCallsLocale(): CallsLocale {
  return callsLocaleOf(useLocale());
}

export function useCallsCopy(): CallsCopy {
  return callsCopy(useCallsLocale());
}
