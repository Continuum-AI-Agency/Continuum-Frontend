// How a part of an answer on its way is said (owner pick 5A), in the chat and on the canvas: what
// it is doing ("Leyendo campañas de Meta") and how long it should still take ("~40 s", rounded as
// people say it; "en un momento" once its time is up).

import { type JainaProgressItem, jainaProgressRoundSeconds } from '@continuum/contracts';
import type { ChatLocale } from '../composer/copy';
import { stepDoing } from '../composer/steps';

const WORDS = {
  es: {
    readingModule: 'Leyendo sus datos',
    analysing: 'Comparando lo que leí',
    about: (seconds: number) => `~${seconds} s`,
    moment: 'en un momento',
    inProgress: (left: number) =>
      left === 1
        ? 'Respuesta en curso · falta 1 parte'
        : `Respuesta en curso · faltan ${left} partes`,
  },
  en: {
    readingModule: 'Reading its data',
    analysing: 'Comparing what I read',
    about: (seconds: number) => `~${seconds} s`,
    moment: 'any moment',
    inProgress: (left: number) =>
      left === 1 ? 'Answer in progress · 1 part to go' : `Answer in progress · ${left} parts to go`,
  },
} as const;

export function progressWords(locale: ChatLocale) {
  return WORDS[locale];
}

/** What a part is doing now, in words. */
export function partDoing(item: JainaProgressItem, locale: ChatLocale): string {
  if (item.tool) return stepDoing(item.tool, locale);
  return item.kind === 'analysis' ? WORDS[locale].analysing : WORDS[locale].readingModule;
}

/** How long a part should still take, from `nowMs` (ms from the turn's start); null when unknown. */
export function partWait(
  item: JainaProgressItem,
  nowMs: number,
  locale: ChatLocale,
): string | null {
  if (item.etaMs === undefined) return null;
  const left = item.etaMs - nowMs;
  if (left <= 0) return WORDS[locale].moment;
  return WORDS[locale].about(jainaProgressRoundSeconds(left));
}
