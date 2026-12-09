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
  newSession: string;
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
};

const ES: ChatCopy = {
  placeholder: 'Pregunta sobre pauta u orgánico — Live elige quién responde',
  send: 'Enviar',
  newSession: 'Nueva sesión',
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
};

const EN: ChatCopy = {
  placeholder: 'Ask about paid or organic — Live picks who answers',
  send: 'Send',
  newSession: 'New session',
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
};

export function chatCopy(locale: ChatLocale): ChatCopy {
  return locale === 'en' ? EN : ES;
}

export function useChatCopy(): ChatCopy {
  return chatCopy(useChatLocale());
}
