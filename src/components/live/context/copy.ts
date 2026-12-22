// The words the context meter and drawer say, in the two languages Live ships in. Everything the
// Backend writes (questions, options, why, what it found) arrives already in the request locale.

import type { LearnedFactSource } from '@continuum/contracts';
import { useLocale } from 'next-intl';

export type ContextLocale = 'es' | 'en';

export function contextLocaleOf(locale: string | null | undefined): ContextLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useContextLocale(): ContextLocale {
  return contextLocaleOf(useLocale());
}

type ContextCopy = {
  button: string;
  buttonAria: (score: number) => string;
  buttonUnavailable: string;
  title: string;
  description: string;
  criteriaMet: (met: number, total: number) => string;
  tabComplete: string;
  tabToday: string;
  tabAll: string;
  intro: (sources: string[]) => string;
  sources: {
    connections: string;
    ads: string;
    optimizer: string;
    knowledge: string;
    analysis: string;
    profile: string;
  };
  why: string;
  found: string;
  freeTextPlaceholder: string;
  save: string;
  /** Closes a question without an answer: it does not matter for this brand. */
  notImportant: string;
  notImportantHint: string;
  skipped: string;
  saving: string;
  saved: string;
  connect: string;
  allAnswered: string;
  allAnsweredBody: string;
  alsoMissing: string;
  moreQuestions: (count: number) => string;
  open: string;
  loading: string;
  failed: string;
  retry: string;
  notEnabled: string;
  emptyToday: string;
  emptyTodayBody: string;
  emptyAll: string;
  emptyAllBody: string;
  edit: string;
  cancel: string;
  remove: string;
  removeConfirm: string;
  removeConfirmBody: string;
  editAria: string;
  removeAria: string;
  source: Record<LearnedFactSource, string>;
  answerFailed: string;
};

const ES: ContextCopy = {
  button: 'Contexto',
  buttonAria: (score) => `Contexto de la marca: ${score}% completo. Abrir “Completa tu contexto”.`,
  buttonUnavailable: 'Contexto no disponible',
  title: 'Completa tu contexto',
  description: 'Lo que Continuum sabe de la marca, y lo que todavía necesita saber.',
  criteriaMet: (met, total) => `${met} de ${total} criterios cumplidos`,
  tabComplete: 'Completar',
  tabToday: 'Aprendido hoy',
  tabAll: 'Todo',
  intro: (sources) =>
    `Leí ${sources.join(', ').replace(/, ([^,]*)$/, ' y $1')}. Estas preguntas son lo que no pude encontrar; cada respuesta se guarda en el conocimiento de marca y la usan todos los agentes.`,
  sources: {
    connections: 'tus conexiones',
    ads: 'tus anuncios de Meta',
    optimizer: 'el Optimizador',
    knowledge: 'tu conocimiento de marca',
    analysis: 'el análisis de tu marca',
    profile: 'el perfil de la marca',
  },
  why: 'Por qué pregunto',
  found: 'Lo que encontré',
  freeTextPlaceholder: 'O escribe tu respuesta',
  save: 'Guardar',
  notImportant: 'No es importante',
  notImportantHint: 'Cierra la pregunta: no hace falta contestarla',
  skipped: 'No se vuelve a preguntar',
  saving: 'Guardando…',
  saved: 'Guardado en el conocimiento de marca',
  connect: 'Conectar',
  allAnswered: 'No hay preguntas pendientes',
  allAnsweredBody: 'Con lo que leí, no me falta nada que puedas responder aquí.',
  alsoMissing: 'También falta',
  moreQuestions: (count) =>
    count === 1 ? 'Queda 1 pregunta más.' : `Quedan ${count} preguntas más.`,
  open: 'Abrir',
  loading: 'Leyendo tus plataformas…',
  failed: 'No pude leer el contexto.',
  retry: 'Reintentar',
  notEnabled: 'Live todavía no está activo para esta marca.',
  emptyToday: 'Nada aprendido hoy',
  emptyTodayBody: 'Las respuestas y lo que aprendan los agentes hoy aparecerán aquí.',
  emptyAll: 'Todavía no hay nada aprendido',
  emptyAllBody: 'Responde una pregunta en “Completar” para empezar.',
  edit: 'Editar',
  cancel: 'Cancelar',
  remove: 'Borrar',
  removeConfirm: '¿Borrar este dato?',
  removeConfirmBody: 'También se quita del conocimiento de marca; los agentes dejan de usarlo.',
  editAria: 'Editar este dato',
  removeAria: 'Borrar este dato',
  source: {
    answer: 'Tu respuesta',
    jaina: 'Jaina',
    organic: 'Agente orgánico',
    mcp: 'Claude (MCP)',
    onboarding: 'Onboarding',
    user: 'Editado',
    call: 'De una llamada (aprobado)',
  },
  answerFailed: 'No se pudo guardar. Inténtalo de nuevo.',
};

const EN: ContextCopy = {
  button: 'Context',
  buttonAria: (score) => `Brand context: ${score}% complete. Open “Complete your context”.`,
  buttonUnavailable: 'Context unavailable',
  title: 'Complete your context',
  description: 'What Continuum knows about the brand, and what it still needs to know.',
  criteriaMet: (met, total) => `${met} of ${total} criteria met`,
  tabComplete: 'Complete',
  tabToday: 'Learned today',
  tabAll: 'Everything',
  intro: (sources) =>
    `I read ${sources.join(', ').replace(/, ([^,]*)$/, ' and $1')}. These questions are what I could not find; every answer is saved to brand knowledge and every agent uses it.`,
  sources: {
    connections: 'your connections',
    ads: 'your Meta ads',
    optimizer: 'the Optimizer',
    knowledge: 'your brand knowledge',
    analysis: 'your brand analysis',
    profile: 'the brand profile',
  },
  why: 'Why I ask',
  found: 'What I found',
  freeTextPlaceholder: 'Or type your answer',
  save: 'Save',
  notImportant: 'Not important',
  notImportantHint: 'Closes the question: no need to answer it',
  skipped: 'Will not be asked again',
  saving: 'Saving…',
  saved: 'Saved to brand knowledge',
  connect: 'Connect',
  allAnswered: 'No open questions',
  allAnsweredBody: 'From what I read, nothing is missing that you can answer here.',
  alsoMissing: 'Also missing',
  moreQuestions: (count) =>
    count === 1 ? '1 more question after this one.' : `${count} more questions after this one.`,
  open: 'Open',
  loading: 'Reading your platforms…',
  failed: 'I could not read the context.',
  retry: 'Retry',
  notEnabled: 'Live is not enabled for this brand yet.',
  emptyToday: 'Nothing learned today',
  emptyTodayBody: 'Answers and what the agents learn today will show up here.',
  emptyAll: 'Nothing learned yet',
  emptyAllBody: 'Answer a question under “Complete” to start.',
  edit: 'Edit',
  cancel: 'Cancel',
  remove: 'Delete',
  removeConfirm: 'Delete this fact?',
  removeConfirmBody: 'It is also taken out of brand knowledge; agents stop using it.',
  editAria: 'Edit this fact',
  removeAria: 'Delete this fact',
  source: {
    answer: 'Your answer',
    jaina: 'Jaina',
    organic: 'Organic agent',
    mcp: 'Claude (MCP)',
    onboarding: 'Onboarding',
    user: 'Edited',
    call: 'From a call (approved)',
  },
  answerFailed: 'Could not save. Try again.',
};

export function contextCopy(locale: ContextLocale): ContextCopy {
  return locale === 'es' ? ES : EN;
}

export function useContextCopy(): ContextCopy {
  return contextCopy(useContextLocale());
}
