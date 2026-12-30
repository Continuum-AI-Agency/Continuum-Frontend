// What an agent read for a turn, said in words: "Leyó campañas de Google". The chat shows these
// steps live while the turn works and folds them into one line when it is done (owner,
// 2026-12-16). Jaina's tools are snake_case and the Organic agent's camelCase; both are read the
// same way, by the words in the name, so a new tool gets a sensible line without a table entry.

import type { ChatLocale } from './copy';

type Words = { es: string; en: string };

const PLATFORMS: readonly [string, string][] = [
  ['google', 'Google'],
  ['youtube', 'YouTube'],
  ['tiktok', 'TikTok'],
  ['facebook', 'Facebook'],
  ['instagram', 'Instagram'],
  ['meta', 'Meta'],
  ['openai', 'OpenAI Ads'],
  ['linkedin', 'LinkedIn'],
];

/** The first subject whose words a name carries; order matters ("ad sets" before "ads"). */
const SUBJECTS: readonly [(words: readonly string[]) => boolean, Words][] = [
  [(w) => w.includes('call') || w.includes('calls'), { es: 'llamadas', en: 'calls' }],
  [(w) => w.includes('competitor'), { es: 'la competencia', en: 'competitors' }],
  [
    (w) => w.includes('keyword') || w.includes('keywords') || w.includes('search'),
    { es: 'palabras clave', en: 'keywords' },
  ],
  [
    (w) =>
      w.includes('adset') ||
      w.includes('adsets') ||
      w.includes('sets') ||
      w.includes('group') ||
      w.includes('groups'),
    { es: 'conjuntos de anuncios', en: 'ad sets' },
  ],
  [(w) => w.includes('campaign') || w.includes('campaigns'), { es: 'campañas', en: 'campaigns' }],
  [
    (w) => w.includes('creative') || w.includes('creativos') || w.includes('creatives'),
    { es: 'creativos', en: 'creatives' },
  ],
  [
    (w) =>
      w.some((word) =>
        ['metrics', 'analytics', 'kpi', 'overview', 'insights', 'report', 'performance'].includes(
          word,
        ),
      ),
    { es: 'métricas', en: 'metrics' },
  ],
  [(w) => w.includes('ad') || w.includes('ads'), { es: 'anuncios', en: 'ads' }],
  [
    (w) => w.some((word) => ['audience', 'audiences', 'demographics', 'personas'].includes(word)),
    { es: 'audiencias', en: 'audiences' },
  ],
  [
    (w) => w.includes('change') && w.includes('history'),
    { es: 'el historial de cambios', en: 'change history' },
  ],
  [
    (w) => w.includes('breakdown') || w.includes('placement'),
    { es: 'desgloses', en: 'breakdowns' },
  ],
  [
    (w) => w.some((word) => ['trend', 'trends', 'daily', 'series', 'time'].includes(word)),
    { es: 'tendencias', en: 'trends' },
  ],
  [(w) => w.includes('optimizer'), { es: 'el optimizador', en: 'the optimizer' }],
  [
    (w) =>
      w.some((word) => ['post', 'posts', 'draft', 'drafts', 'calendar', 'content'].includes(word)),
    { es: 'publicaciones', en: 'posts' },
  ],
];

const wordsOf = (tool: string): string[] =>
  tool
    .replace(/TikTok/g, 'Tiktok')
    .replace(/YouTube/g, 'Youtube')
    .replace(/LinkedIn/g, 'Linkedin')
    .replace(/OpenAI/g, 'Openai')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_\-.]+/g, ' ')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

/** One tool as a step the person can read, in the reader's language. */
export function stepLabel(tool: string, locale: ChatLocale): string {
  const words = wordsOf(tool);
  if (words.includes('canvas') && (words.includes('manage') || words.includes('move'))) {
    return locale === 'es' ? 'Ordenó el lienzo' : 'Arranged the canvas';
  }
  if (words.includes('module') || words.includes('modules') || words.includes('visualization')) {
    return locale === 'es' ? 'Armó los módulos' : 'Built the modules';
  }
  if (words.some((word) => ['create', 'generate', 'schedule', 'propose'].includes(word))) {
    return locale === 'es' ? 'Preparó publicaciones' : 'Prepared posts';
  }
  const platform = PLATFORMS.find(([key]) => words.includes(key))?.[1];
  const subject = SUBJECTS.find(([matches]) => matches(words))?.[1];
  const what = subject ? subject[locale] : locale === 'es' ? 'datos' : 'data';
  const where = platform ? (locale === 'es' ? ` de ${platform}` : ` from ${platform}`) : '';
  return `${locale === 'es' ? 'Leyó' : 'Read'} ${what}${where}`;
}

/**
 * A read of the brand's calls that names them (L6): «Leyó 1 llamada: Revisión mensual de
 * noviembre». Two are named; more are counted.
 */
export function callsStepLabel(titles: readonly string[], locale: ChatLocale): string {
  const n = titles.length;
  const named = titles.slice(0, 2).join(' · ');
  const more = n > 2 ? (locale === 'es' ? ` y ${n - 2} más` : ` and ${n - 2} more`) : '';
  if (locale === 'es') return `Leyó ${n} ${n === 1 ? 'llamada' : 'llamadas'}: ${named}${more}`;
  return `Read ${n} ${n === 1 ? 'call' : 'calls'}: ${named}${more}`;
}

const isCallsTool = (tool: string) => {
  const words = wordsOf(tool);
  return words.includes('call') || words.includes('calls');
};

/** The verb of a finished step, as the step still running ("Leyó" → "Leyendo"). */
const DOING: Record<string, string> = {
  Leyó: 'Leyendo',
  Armó: 'Armando',
  Ordenó: 'Ordenando',
  Preparó: 'Preparando',
  Read: 'Reading',
  Built: 'Building',
  Arranged: 'Arranging',
  Prepared: 'Preparing',
};

/** One tool as what it is doing right now ("Leyendo campañas de Google"). */
export function stepDoing(tool: string, locale: ChatLocale): string {
  const done = stepLabel(tool, locale);
  const space = done.indexOf(' ');
  const verb = space < 0 ? done : done.slice(0, space);
  const doing = DOING[verb];
  return doing ? `${doing}${done.slice(verb.length)}` : done;
}

export type TurnStep = { label: string; done: boolean };

/** The turn's tools as steps, one per distinct line, a line still running while any of its tools is. */
export function turnSteps(
  tools: readonly string[],
  pending: readonly string[],
  locale: ChatLocale,
  /** The calls the turn read, by title (`call_library` read): the step names them. */
  callTitles: readonly string[] = [],
): TurnStep[] {
  const running = new Set(pending);
  const steps = new Map<string, boolean>();
  for (const tool of tools) {
    const label =
      callTitles.length > 0 && isCallsTool(tool)
        ? callsStepLabel(callTitles, locale)
        : stepLabel(tool, locale);
    const done = !running.has(tool);
    steps.set(label, (steps.get(label) ?? true) && done);
  }
  return [...steps].map(([label, done]) => ({ label, done }));
}
