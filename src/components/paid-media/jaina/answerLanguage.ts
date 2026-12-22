// Which language a finished answer is in, so the labels around it can follow.
//
// One language per answer. The 2026-09-27 MarcaUno summary was Spanish from the first word,
// and the Frontend headed its evidence "Justification · The data behind the answer" — the
// chrome was English because the chrome never asked. The Backend's `answerShape.ts` makes
// the same decision for the justification block's title (`justificationTitle`); this is the
// Frontend half, and it decides the same way: the report's own `language` when it states
// one, else the executive sentence itself.
//
// `language` cannot simply be trusted: `checkpointReportV2Schema` defaults it to `'en'`, so
// a report that never said which language it is in arrives saying English. A non-default
// value is a statement; the default is silence, and silence is read from the sentence.

import type { MetricRead } from '@continuum/contracts';

export type AnswerLanguage = 'es' | 'en';

/** The words the report's chrome is set in, per language, in the order they appear. */
export const SECTION_LABELS: Record<
  AnswerLanguage,
  {
    why: string;
    action: string;
    evidence: string;
    evidenceDetail: string;
    /** The three boxes of a J2 narrative, in reading order. */
    what: string;
    soWhat: string;
    nowWhat: string;
    /** Set before a tile's prior-period figure: "vs 24,214 · Sep 14–20". */
    versus: string;
    /** Set before an insight item's impact line. */
    impact: string;
    /** The data-scope line's lead word. */
    scope: string;
  }
> = {
  es: {
    why: 'Por qué',
    action: 'Acción',
    evidence: 'Evidencia',
    evidenceDetail: 'Los datos detrás de la respuesta',
    what: 'Qué pasó',
    soWhat: 'Qué significa',
    nowWhat: 'Qué hacer',
    versus: 'vs',
    impact: 'Impacto',
    scope: 'Alcance',
  },
  en: {
    why: 'Why',
    action: 'Action',
    evidence: 'Evidence',
    evidenceDetail: 'The data behind the answer',
    what: 'What',
    soWhat: 'So what',
    nowWhat: 'Now what',
    versus: 'vs',
    impact: 'Impact',
    scope: 'Scope',
  },
};

/**
 * An insight item's priority as the reader says it. The contract defaults it to `now`, so every
 * item code composes printed the raw "NOW" beside Spanish text (gate-p3); a value with no word
 * here (a model's "P1") is shown as written.
 */
export const ITEM_PRIORITY_LABEL: Record<AnswerLanguage, Record<string, string>> = {
  es: { now: 'Ahora', next: 'Después', later: 'Más adelante' },
  en: { now: 'Now', next: 'Next', later: 'Later' },
};

/** Where a report's figures came from, in the answer's language (the data-scope line). */
export const SCOPE_SOURCE_LABEL: Record<AnswerLanguage, Record<string, string>> = {
  es: {
    db: 'datos sincronizados',
    api: 'lectura en vivo de la plataforma',
    sheet: 'hoja del cliente',
    mixed: 'datos sincronizados + hoja del cliente',
  },
  en: {
    db: 'synced data',
    api: 'live platform read',
    sheet: 'client sheet',
    mixed: 'synced data + client sheet',
  },
};

/** The data-provenance tooltip (`EvidenceTooltip`), in the answer's language. */
export const PROVENANCE_TEXT: Record<
  AnswerLanguage,
  {
    trigger: string;
    computed: string;
    computedDetail: string;
    model: string;
    modelDetail: string;
    source: string;
    period: string;
    entity: string;
    records: string;
    references: string;
  }
> = {
  es: {
    trigger: 'Origen de los datos',
    computed: 'Datos verificados',
    computedDetail:
      'Los valores se llenaron en el servidor con el conjunto de datos leído. Las métricas de entrega, la segmentación configurada y las clasificaciones derivadas siguen identificadas por separado en sus referencias de evidencia.',
    model: 'Escrito por el modelo',
    modelDetail:
      'La IA escribió este bloque con la evidencia que reunió. Contrasta las cifras importantes con los datos de origen.',
    source: 'Fuente',
    period: 'Periodo de datos',
    entity: 'Entidad',
    records: 'Registros',
    references: 'Referencias de evidencia',
  },
  en: {
    trigger: 'Data provenance',
    computed: 'Verified data',
    computedDetail:
      'Values were filled server-side from the registered dataset. Delivery metrics, configured targeting, and derived classifications remain separately identified in its evidence references.',
    model: 'Model-authored',
    modelDetail:
      'This block was written by the AI from the evidence it gathered. Cross-check important figures against the source data.',
    source: 'Source',
    period: 'Data period',
    entity: 'Entity',
    records: 'Records',
    references: 'Evidence references',
  },
};

/**
 * The one-word read of a metric against its target or its prior, in the answer's language.
 * The contract carries the read as a language-neutral key (`mejor` / `peor` / `igual` /
 * `sin_comparacion`, derived on the Backend); the word the reader sees follows the answer.
 */
export const METRIC_READ_LABEL: Record<AnswerLanguage, Record<MetricRead, string>> = {
  es: {
    mejor: 'mejor',
    peor: 'peor',
    igual: 'igual',
    sin_comparacion: 'sin comparación',
  },
  en: {
    mejor: 'better',
    peor: 'worse',
    igual: 'same',
    sin_comparacion: 'no comparison',
  },
};

const SPANISH_TAG = /^(?:es|spa|spanish|español)/iu;
const ENGLISH_TAG = /^(?:en|eng|english)/iu;

// Function words a Spanish sentence about an ad account cannot avoid, against their English
// counterparts. Accented vowels, ñ and the inverted marks settle it on their own — no
// English sentence carries them — so the word list is ASCII only, where `\b` is reliable.
const SPANISH_MARKS = /[¿¡áéíóúñ]/u;
const SPANISH_WORDS =
  /\b(?:el|la|los|las|del|una|por|para|con|que|cual|esta|este|semana|mes|gasto|cuenta|conversaciones|anuncios?|resultados)\b/giu;
const ENGLISH_WORDS =
  /\b(?:the|of|and|in|for|with|is|are|was|were|this|that|week|month|spend|campaigns?|account|conversations|ads?|results)\b/giu;

const count = (text: string, pattern: RegExp): number => text.match(pattern)?.length ?? 0;

/** A small deterministic check on one sentence: Spanish marks, or more Spanish than English words. */
export function readsAsSpanish(text: string): boolean {
  const sentence = text.trim();
  if (sentence.length === 0) return false;
  if (SPANISH_MARKS.test(sentence)) return true;
  const spanish = count(sentence, SPANISH_WORDS);
  const english = count(sentence, ENGLISH_WORDS);
  return spanish >= 2 && spanish > english;
}

/**
 * The report's language when it states one other than the schema default, else the
 * language the executive sentence reads as. English is the floor: a report that states
 * nothing and says nothing is English, because the chrome has to say something.
 */
export function answerLanguage(report: {
  language?: string | null;
  executive_summary?: string | null;
}): AnswerLanguage {
  const declared = (report.language ?? '').trim();
  if (SPANISH_TAG.test(declared)) return 'es';
  if (declared && !ENGLISH_TAG.test(declared)) return 'en';
  return readsAsSpanish(report.executive_summary ?? '') ? 'es' : 'en';
}

// A `[window: …]` mark is meant to hold words in the answer's language ("últimos 30 días"),
// but the model sometimes copies the API's date preset into it, or writes the English phrase
// inside a Spanish answer: `this_year` reached the reader verbatim, and a live bench run printed
// "registradas en this year". A value that names a preset — as a token or as English words — is
// translated; anything else is the model's own wording and passes untouched.
const PRESET_TOKEN = /^[a-z0-9]+(?:_[a-z0-9]+)+$|^(?:today|yesterday|maximum|lifetime)$/u;
const LAST_N_DAYS = /^last_(\d+)_?d(?:ays)?$/u;

const WINDOW_PRESET_LABEL: Record<AnswerLanguage, Record<string, string>> = {
  es: {
    today: 'hoy',
    yesterday: 'ayer',
    this_week: 'esta semana',
    last_week: 'la semana pasada',
    this_week_mon_today: 'esta semana',
    this_week_sun_today: 'esta semana',
    last_week_mon_sun: 'la semana pasada',
    last_week_sun_sat: 'la semana pasada',
    this_month: 'este mes',
    last_month: 'el mes pasado',
    this_quarter: 'este trimestre',
    last_quarter: 'el trimestre pasado',
    this_year: 'este año',
    last_year: 'el año pasado',
    maximum: 'todo el historial',
    data_maximum: 'todo el historial',
    lifetime: 'todo el historial',
  },
  en: {
    today: 'today',
    yesterday: 'yesterday',
    this_week: 'this week',
    last_week: 'last week',
    this_week_mon_today: 'this week',
    this_week_sun_today: 'this week',
    last_week_mon_sun: 'last week',
    last_week_sun_sat: 'last week',
    this_month: 'this month',
    last_month: 'last month',
    this_quarter: 'this quarter',
    last_quarter: 'last quarter',
    this_year: 'this year',
    last_year: 'last year',
    maximum: 'all time',
    data_maximum: 'all time',
    lifetime: 'all time',
  },
};

/** A window mark's value as words in the answer's language. */
export function windowLabel(value: string, language: AnswerLanguage): string {
  const token = value.trim().toLowerCase().replace(/\s+/gu, '_');
  if (!PRESET_TOKEN.test(token)) return value;
  const known = WINDOW_PRESET_LABEL[language][token];
  if (known) return known;
  const days = LAST_N_DAYS.exec(token)?.[1];
  if (days) return language === 'es' ? `últimos ${days} días` : `last ${days} days`;
  // English words with no known preset behind them ("last 3 months") are the model's own.
  return token === value.trim() ? token.replaceAll('_', ' ') : value;
}
