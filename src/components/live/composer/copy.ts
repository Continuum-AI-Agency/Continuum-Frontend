// The words Live's one chat box says, in the two languages Live ships in. The router's own reasons
// and chip labels arrive from the Backend in both languages and are picked here by locale.

import type { LiveLocalized, LiveRoutedAgent } from '@continuum/contracts';
import { useLocale } from 'next-intl';

export type ChatLocale = 'es' | 'en';

export function chatLocaleOf(locale: string | null | undefined): ChatLocale {
  return locale?.toLowerCase().startsWith('en') ? 'en' : 'es';
}

export function useChatLocale(): ChatLocale {
  return chatLocaleOf(useLocale());
}

export const say = (text: LiveLocalized, locale: ChatLocale): string => text[locale];

type ChatCopy = {
  placeholder: string;
  send: string;
  /** Clears the conversation and the canvas being viewed (the drawer's header button). */
  startFresh: string;
  startFreshHint: string;
  freshCleared: (modules: number) => string;
  freshUndo: string;
  freshLocked: string;
  freshFailed: string;
  freshUndoFailed: string;
  panel: string;
  close: string;
  empty: string;
  emptyHint: string;
  routing: string;
  asking: string;
  agent: Record<LiveRoutedAgent, string>;
  answeredBy: (agent: string) => string;
  switchTo: (agent: string) => string;
  why: string;
  confidence: (percent: number) => string;
  pickedByYou: string;
  thinking: string;
  reads: string;
  openFull: (agent: string) => string;
  needsAccount: string;
  failed: string;
  routeFailed: string;
  notEnabled: string;
  about: string;
  recipeNote: string;
  /** A finished Jaina turn: its answer shaped the canvas; the full text stays in Jaina. */
  jainaReceipt: string;
  jainaReceiptNone: string;
  jainaBuilding: string;
  jainaReceiptModules: string;
  openJainaAnswer: string;
  /** The chat drawer's width handle. */
  resizeChat: string;
};

const ES: ChatCopy = {
  placeholder: 'Pregunta sobre pauta u orgánico — Live elige quién responde',
  send: 'Enviar',
  startFresh: 'Empezar de cero',
  startFreshHint: 'Conversación nueva y lienzo despejado: lo fijado y lo bloqueado se queda',
  freshCleared: (modules) =>
    modules === 1
      ? 'Empezaste de cero: 1 módulo salió del lienzo'
      : `Empezaste de cero: ${modules} módulos salieron del lienzo`,
  freshUndo: 'Deshacer',
  freshLocked:
    'Este lienzo está bloqueado: la conversación empieza de cero y los módulos se quedan.',
  freshFailed: 'No se pudo despejar el lienzo. Inténtalo de nuevo.',
  freshUndoFailed: 'No se pudieron devolver los módulos al lienzo.',
  panel: 'Conversación',
  close: 'Cerrar el chat',
  empty: 'Una sola conversación para todo',
  emptyHint:
    'Lo de pauta lo responde Jaina; lo orgánico, el agente orgánico. Lo que lean aparece en Now.',
  routing: 'Eligiendo quién responde…',
  asking: '¿Quién responde?',
  agent: { jaina: 'Jaina', organic: 'Agente orgánico' },
  answeredBy: (agent) => `Respondió ${agent}`,
  switchTo: (agent) => `Preguntar a ${agent}`,
  why: 'Por qué',
  confidence: (percent) => `${percent}% de seguridad`,
  pickedByYou: 'Lo elegiste tú',
  thinking: 'Leyendo…',
  reads: 'Leyó',
  openFull: (agent) => `Abrir en ${agent}`,
  needsAccount: 'Elige una cuenta publicitaria para preguntarle a Jaina.',
  failed: 'No llegó la pregunta. Intenta de nuevo.',
  routeFailed: 'No pude elegir agente; sigue con el anterior.',
  notEnabled: 'Live todavía no está activo para esta marca.',
  about: 'Sobre',
  recipeNote: 'Cambio en Live',
  jainaReceipt: 'Jaina respondió en el lienzo',
  jainaReceiptNone: 'Jaina respondió sin módulos nuevos',
  jainaBuilding: 'Jaina está armando el lienzo…',
  jainaReceiptModules: 'Módulos de esta respuesta',
  openJainaAnswer: 'Ver respuesta completa en Jaina',
  resizeChat: 'Ancho del chat',
};

const EN: ChatCopy = {
  placeholder: 'Ask about paid or organic — Live picks who answers',
  send: 'Send',
  startFresh: 'Start fresh',
  startFreshHint: 'A new conversation and a clear canvas: pinned and locked modules stay',
  freshCleared: (modules) =>
    modules === 1
      ? 'Started fresh: 1 module left the canvas'
      : `Started fresh: ${modules} modules left the canvas`,
  freshUndo: 'Undo',
  freshLocked: 'This canvas is locked: the conversation starts fresh and the modules stay.',
  freshFailed: 'The canvas could not be cleared. Try again.',
  freshUndoFailed: 'The modules could not be put back on the canvas.',
  panel: 'Conversation',
  close: 'Close the chat',
  empty: 'One conversation for everything',
  emptyHint:
    'Paid questions go to Jaina; organic ones to the Organic agent. What they read lands on Now.',
  routing: 'Picking who answers…',
  asking: 'Who should answer?',
  agent: { jaina: 'Jaina', organic: 'Organic agent' },
  answeredBy: (agent) => `Answered by ${agent}`,
  switchTo: (agent) => `Ask ${agent} instead`,
  why: 'Why',
  confidence: (percent) => `${percent}% sure`,
  pickedByYou: 'You picked it',
  thinking: 'Reading…',
  reads: 'Read',
  openFull: (agent) => `Open in ${agent}`,
  needsAccount: 'Pick an ad account to ask Jaina.',
  failed: 'The question did not arrive. Try again.',
  routeFailed: 'Could not pick an agent; continuing with the previous one.',
  notEnabled: 'Live is not enabled for this brand yet.',
  about: 'About',
  recipeNote: 'Live change',
  jainaReceipt: 'Jaina answered on the canvas',
  jainaReceiptNone: 'Jaina answered without new modules',
  jainaBuilding: 'Jaina is building the canvas…',
  jainaReceiptModules: 'Modules from this answer',
  openJainaAnswer: 'See the full answer in Jaina',
  resizeChat: 'Chat width',
};

export function chatCopy(locale: ChatLocale): ChatCopy {
  return locale === 'en' ? EN : ES;
}

export function useChatCopy(): ChatCopy {
  return chatCopy(useChatLocale());
}
