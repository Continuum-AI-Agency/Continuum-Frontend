// Continuum Live — the client copy of the catalog (V2, lane S: F11 explanation level, F40 the
// agency / client view, F39 presentation). Byte-identical in both contracts copies.
//
// One deterministic rewrite, used by the Frontend's per-module toggle and by the Backend when it
// freezes a client snapshot, so the client never reads one wording in the app and another in the
// link. No model is in the loop: the same module always rewrites the same way.
//
//   title      the catalog entry's `question` (already in the business's words), else the
//              module's own title, both through the jargon list.
//   reading    the module's reading sentence ("frase de lectura"): built from the headline figure
//              the payload carries, in plain words; else the module's reason through the jargon
//              list. Never a figure the payload does not hold.
//   figures    every label, sentence and note in the payload goes through the jargon list;
//              technical metrics (frequency, CPM, CPC, CTR, quality rankings) and internal costs
//              (fees, margins, commissions, credits) are taken out. A module that IS one of them
//              (its headline is technical) reads as `technical`: the client view leaves it out.
//   who sees   the client view (F40) never shows the agency's own surfaces: executable modules
//              (Actions), context modules (team notes, the questionnaire), and the inbox /
//              approvals / credits types listed below. Since 2026-12-13 (one writing mode) a
//              module's own `client` / `agency` mark no longer filters, and the client view keeps
//              the expert copy (trade names); the plain-words level stays for callers that ask.

import {
  type ArchetypeData,
  type LiveArchetype,
  type LiveFigure,
  type LiveTableColumn,
  type LiveUnit,
  parseArchetypeData,
} from '../archetypes';
import type { LiveLocale, LiveLocalized } from '../catalog';
import type { LiveEnvelope } from '../envelope';
import type { LiveModule } from '../module';
import type { LiveExplainLevel } from '../visibility';
import { getLiveCatalogEntry } from './index';

// --- the jargon list -----------------------------------------------------------------------------

/** One trade term and the plain words the client view says instead. */
export type LiveJargonTerm = {
  /** The term as the trade writes it, for docs and tests. */
  term: string;
  /** Whole-word, case-insensitive match (es and en spellings). */
  match: RegExp;
  plain: LiveLocalized;
};

/** Longest terms first, so "costo por adquisición" wins over "adquisición". */
export const LIVE_CLIENT_JARGON: readonly LiveJargonTerm[] = [
  {
    term: 'CPA',
    match: /\b(?:CPA|cost per acquisition|costo por adquisici[oó]n)\b/gi,
    plain: { es: 'costo por resultado', en: 'cost per result' },
  },
  {
    term: 'CPL',
    match: /\b(?:CPL|cost per lead|costo por lead)\b/gi,
    plain: { es: 'costo por contacto', en: 'cost per contact' },
  },
  {
    term: 'CPC',
    match: /\b(?:CPC|cost per click|costo por clic)\b/gi,
    plain: { es: 'costo por clic', en: 'cost per click' },
  },
  {
    term: 'CPM',
    match: /\bCPM\b/gi,
    plain: { es: 'costo por mil vistas', en: 'cost per thousand views' },
  },
  {
    term: 'CTR',
    match: /\b(?:CTR|click-through rate)\b/gi,
    plain: { es: '% de clics', en: 'click rate' },
  },
  {
    term: 'CVR',
    match: /\b(?:CVR|conversion rate|tasa de conversi[oó]n)\b/gi,
    plain: { es: '% que se convierte en cliente', en: 'share who become customers' },
  },
  {
    term: 'ROAS',
    match: /\b(?:ROAS|return on ad spend)\b/gi,
    plain: { es: 'ventas por cada peso invertido', en: 'sales per dollar spent' },
  },
  { term: 'ROI', match: /\bROI\b/gi, plain: { es: 'retorno', en: 'return' } },
  { term: 'KPI', match: /\bKPIs?\b/gi, plain: { es: 'indicador', en: 'key figure' } },
  {
    term: 'frequency',
    match: /\b(?:frequency|frecuencia)\b/gi,
    plain: { es: 'veces que cada persona vio el anuncio', en: 'times each person saw the ad' },
  },
  {
    term: 'ad set',
    match: /\b(?:ad ?sets?|conjuntos? de anuncios)\b/gi,
    plain: { es: 'grupo de anuncios', en: 'ad group' },
  },
  {
    term: 'impressions',
    match: /\b(?:impressions|impresiones)\b/gi,
    plain: { es: 'veces que se mostró', en: 'times shown' },
  },
  {
    term: 'reach',
    match: /\breach\b/gi,
    plain: { es: 'personas alcanzadas', en: 'people reached' },
  },
  {
    term: 'engagement',
    match: /\bengagement\b/gi,
    plain: { es: 'interacciones', en: 'interactions' },
  },
  {
    term: 'lookalike',
    match: /\blookalikes?\b/gi,
    plain: { es: 'audiencia parecida a tus clientes', en: 'audience like your customers' },
  },
  {
    term: 'retargeting',
    match: /\b(?:retargeting|remarketing)\b/gi,
    plain: { es: 'personas que ya te conocen', en: 'people who already know you' },
  },
  {
    term: 'ThruPlay',
    match: /\bthru ?plays?\b/gi,
    plain: { es: 'reproducciones completas', en: 'full views' },
  },
  {
    term: 'hook rate',
    match: /\bhook rate\b/gi,
    plain: { es: '% que se queda los primeros segundos', en: 'share who stay the first seconds' },
  },
  {
    term: 'pixel',
    match: /\bp[ií]xel\b/gi,
    plain: { es: 'medición del sitio', en: 'site tracking' },
  },
];

/** Rewrites one sentence through the jargon list. Idempotent; never empties a non-empty string. */
export function liveClientText(text: string, locale: LiveLocale): string {
  let out = text;
  for (const term of LIVE_CLIENT_JARGON) out = out.replace(term.match, term.plain[locale]);
  out = out.replace(/\s{2,}/g, ' ').trim();
  if (out.length === 0) return text;
  return out.charAt(0) === text.charAt(0) ? out : out.charAt(0).toUpperCase() + out.slice(1);
}

// --- what the client view never shows ------------------------------------------------------------

/** Technical metrics (F11): a client reads results and money, not delivery mechanics. */
export const LIVE_TECHNICAL_METRIC =
  /\b(?:frequency|frecuencia|CPM|CPC|CTR|cost per (?:thousand|click)|costo por (?:mil|clic)|click-through|quality ranking|engagement rate ranking|conversion rate ranking|relevance score|calidad del anuncio)\b/i;

/** Internal costs (F40): what the agency charges or spends to run the account, never the client's. */
export const LIVE_INTERNAL_COST =
  /\b(?:fee|fees|honorarios?|comisi[oó]n|commission|margin|margen|markup|internal cost|costo interno|cr[eé]ditos?|credits?|billing|facturaci[oó]n interna)\b/i;

const hiddenLabel = (label: string) =>
  LIVE_TECHNICAL_METRIC.test(label) || LIVE_INTERNAL_COST.test(label);

/** Catalog types that are the agency's own surfaces: the inbox and approvals, credits and
 *  billing, team notes, what was said on a call (verbatim quotes and speaker names). Never in the
 *  client view, whatever their visibility says. */
export const LIVE_AGENCY_ONLY_TYPES: ReadonlySet<string> = new Set([
  'opt-decisions',
  'paid-decisions-waiting',
  'paid-pending-moves',
  'paid-decisions-queue',
  'paid-decision-card',
  'paid-recommendation-mix',
  'paid-rule-approvals',
  'paid-portfolio-lanes',
  'paid-renewal-tasks',
  'organic-review-queue',
  'watchman-tasks',
  'asset-comments',
  'plan-and-credits',
  'credit-runway',
  'spend-statement',
  'credit-spend-summary',
  'model-price-sheet',
  'notification-inbox',
  'inbox-feed',
  'listening-live',
  // F42: the network band is the agency's until legal signs off. It is not a catalog module yet
  // (docs/live/specs/v3.md, Closing state); listed here so a later registration starts agency-only.
  'network-benchmark',
  'context-questions',
  'call-question',
]);

/**
 * Whether a module may ever appear in the client view or a client snapshot (F40): not an Action
 * (executable), not a context or team-notes module, not an inbox / approvals / credits type, not
 * an account-product module.
 */
export function liveIsClientSafe(module: Pick<LiveModule, 'type' | 'archetype'>): boolean {
  if (module.archetype === 'executable_form' || module.archetype === 'questionnaire') return false;
  if (LIVE_AGENCY_ONLY_TYPES.has(module.type)) return false;
  const entry = getLiveCatalogEntry(module.type);
  // A type the catalog does not know is not client-safe: a frozen snapshot can outlive a catalog
  // change, and an agency-only type registered in one repo before the other must not leak meanwhile.
  if (!entry) return false;
  // The account product is the agency's own administration: team and invite emails, recipients,
  // connections, billing. None of it is the client's to read.
  if (entry.product === 'account') return false;
  if (entry.kind === 'executable' || entry.kind === 'context') return false;
  return true;
}

/** The modules the client view shows: the client-safe ones (a module's deprecated `visibility`
 *  mark no longer filters, 2026-12-13). */
export function liveClientVisible<T extends Pick<LiveModule, 'type' | 'archetype'>>(
  modules: readonly T[],
): T[] {
  return modules.filter((module) => liveIsClientSafe(module));
}

// --- figures in words ----------------------------------------------------------------------------

const NUMBER_LOCALE: Record<LiveLocale, string> = { es: 'es-MX', en: 'en-US' };

/** A figure's value as a client reads it ("$1,234", "12.5%", "3.2×"); null when not measured. */
export function liveFigureText(
  figure: Pick<LiveFigure, 'value' | 'unit' | 'currency'>,
  locale: LiveLocale,
): string | null {
  const { value } = figure;
  if (value === null || !Number.isFinite(value)) return null;
  const lang = NUMBER_LOCALE[locale];
  const number = (n: number, digits: number) =>
    new Intl.NumberFormat(lang, { maximumFractionDigits: digits }).format(n);
  const units: Record<LiveUnit, () => string> = {
    currency: () =>
      figure.currency
        ? new Intl.NumberFormat(lang, {
            style: 'currency',
            currency: figure.currency,
            maximumFractionDigits: Math.abs(value) >= 100 ? 0 : 2,
          }).format(value)
        : number(value, 2),
    percent: () => `${number(value, 1)}%`,
    ratio: () => `${number(value * 100, 1)}%`,
    multiplier: () => `${number(value, 2)}×`,
    seconds: () => `${number(value, 1)} s`,
    days: () => `${number(value, 0)} ${locale === 'es' ? 'días' : 'days'}`,
    score: () => number(value, 1),
    count: () => number(value, 0),
  };
  return units[figure.unit]();
}

function deltaText(figure: LiveFigure, locale: LiveLocale): string | null {
  const delta = figure.delta;
  if (!delta || delta.direction === 'flat') return null;
  const size =
    delta.kind === 'percent'
      ? `${new Intl.NumberFormat(NUMBER_LOCALE[locale], { maximumFractionDigits: 1 }).format(Math.abs(delta.value))}%`
      : liveFigureText(
          { value: Math.abs(delta.value), unit: figure.unit, currency: figure.currency },
          locale,
        );
  if (!size) return null;
  const verb =
    delta.direction === 'up'
      ? locale === 'es'
        ? 'sube'
        : 'up'
      : locale === 'es'
        ? 'baja'
        : 'down';
  const versus = delta.versus ? ` ${liveClientText(delta.versus, locale)}` : '';
  const verdict =
    delta.good === true
      ? locale === 'es'
        ? ' (bien)'
        : ' (good)'
      : delta.good === false
        ? locale === 'es'
          ? ' (a vigilar)'
          : ' (to watch)'
        : '';
  return `${verb} ${size}${versus}${verdict}`;
}

function figureSentence(figure: LiveFigure, locale: LiveLocale): string | null {
  const value = liveFigureText(figure, locale);
  if (value === null) return null;
  const delta = deltaText(figure, locale);
  return `${liveClientText(figure.label, locale)}: ${value}${delta ? `, ${delta}` : ''}.`;
}

// --- per-archetype rewrite -----------------------------------------------------------------------

type Rewrite<A extends LiveArchetype> = {
  data: ArchetypeData[A];
  /** Labels taken out because they are technical or internal. */
  removed: string[];
  /** The module's headline is itself technical or internal: the client view leaves it out. */
  technical: boolean;
};

const TEXT_KEYS: ReadonlySet<string> = new Set([
  'label',
  'title',
  'headline',
  'body',
  'context',
  'verdict',
  'basis',
  'rankedBy',
  'dimension',
  'sublabel',
  'note',
  'caption',
  'window',
  'orderedBy',
  'versus',
  'attribution',
  'sizeLabel',
  'lowLabel',
  'highLabel',
  'topLeft',
  'topRight',
  'bottomLeft',
  'bottomRight',
  'reason',
  'question',
  'why',
]);

/** Every sentence in a payload through the jargon list; ids, keys, dates, enums and URLs untouched. */
export function liveClientDeep<T>(value: T, locale: LiveLocale, key?: string): T {
  if (typeof value === 'string') {
    return (key && TEXT_KEYS.has(key) ? liveClientText(value, locale) : value) as T;
  }
  if (Array.isArray(value)) {
    return (
      key === 'paragraphs'
        ? value.map((item) =>
            typeof item === 'string' ? liveClientText(item, locale) : liveClientDeep(item, locale),
          )
        : value.map((item) => liveClientDeep(item, locale, key))
    ) as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>))
      out[k] = liveClientDeep(v, locale, k);
    return out as T;
  }
  return value;
}

function keepFigures(figures: readonly LiveFigure[], removed: string[]): LiveFigure[] {
  return figures.filter((figure) => {
    if (!hiddenLabel(figure.label)) return true;
    removed.push(figure.label);
    return false;
  });
}

function rewriteData<A extends LiveArchetype>(archetype: A, data: ArchetypeData[A]): Rewrite<A> {
  const removed: string[] = [];
  const done = (next: unknown, technical = false): Rewrite<A> => ({
    data: next as ArchetypeData[A],
    removed,
    technical,
  });
  switch (archetype) {
    case 'metric_hero': {
      const d = data as ArchetypeData['metric_hero'];
      return done(d, hiddenLabel(d.figure.label));
    }
    case 'gauge': {
      const d = data as ArchetypeData['gauge'];
      return done(d, hiddenLabel(d.figure.label));
    }
    case 'kpi_strip': {
      const d = data as ArchetypeData['kpi_strip'];
      const figures = keepFigures(d.figures, removed);
      return figures.length === 0 ? done(d, true) : done({ ...d, figures });
    }
    case 'timeseries': {
      const d = data as ArchetypeData['timeseries'];
      const headline = d.summary?.label ?? d.series[0]?.label ?? '';
      if (hiddenLabel(headline)) return done(d, true);
      const series = d.series.filter((series) => {
        if (!hiddenLabel(series.label)) return true;
        removed.push(series.label);
        return false;
      });
      if (series.length === 0) return done(d, true);
      const { reference, ...rest } = d;
      const keepReference = reference && !hiddenLabel(reference.label);
      if (reference && !keepReference) removed.push(reference.label);
      return done({ ...rest, series, ...(keepReference ? { reference } : {}) });
    }
    case 'comparison': {
      const d = data as ArchetypeData['comparison'];
      const subjects = d.subjects.map((subject) => ({
        ...subject,
        figures: subject.figures.filter((figure) => !hiddenLabel(figure.label)),
      }));
      for (const figure of d.subjects[0]?.figures ?? [])
        if (hiddenLabel(figure.label)) removed.push(figure.label);
      return subjects.some((subject) => subject.figures.length === 0)
        ? done(d, true)
        : done({ ...d, subjects });
    }
    case 'ranked_list': {
      const d = data as ArchetypeData['ranked_list'];
      if (d.items[0] && hiddenLabel(d.items[0].figure.label)) return done(d, true);
      const items = d.items.map((item) => {
        if (!item.secondary) return item;
        const secondary = keepFigures(item.secondary, removed);
        const { secondary: _drop, ...rest } = item;
        return secondary.length > 0 ? { ...rest, secondary } : rest;
      });
      return done({ ...d, items });
    }
    case 'table': {
      const d = data as ArchetypeData['table'];
      const dropped = new Set<string>();
      const columns: LiveTableColumn[] = d.columns.filter((column) => {
        if (column.kind === 'figure' && hiddenLabel(column.label)) {
          dropped.add(column.key);
          removed.push(column.label);
          return false;
        }
        return true;
      });
      if (!columns.some((column) => column.kind === 'figure') && dropped.size > 0)
        return done(d, true);
      const rows = d.rows.map((row) => ({
        ...row,
        cells: Object.fromEntries(Object.entries(row.cells).filter(([key]) => !dropped.has(key))),
      }));
      return done({ ...d, columns, rows });
    }
    case 'breakdown': {
      const d = data as ArchetypeData['breakdown'];
      const headline = d.total?.label ?? d.slices[0]?.figure.label ?? '';
      return done(d, hiddenLabel(headline));
    }
    case 'feed': {
      const d = data as ArchetypeData['feed'];
      const items = d.items.map((item) => {
        if (!item.figure || !hiddenLabel(item.figure.label)) return item;
        removed.push(item.figure.label);
        const { figure: _drop, ...rest } = item;
        return rest;
      });
      return done({ ...d, items });
    }
    case 'media_grid': {
      const d = data as ArchetypeData['media_grid'];
      const items = d.items.map((item) => {
        if (!item.figures) return item;
        const figures = keepFigures(item.figures, removed);
        const { figures: _drop, ...rest } = item;
        return figures.length > 0 ? { ...rest, figures } : rest;
      });
      return done({ ...d, items });
    }
    case 'narrative': {
      const d = data as ArchetypeData['narrative'];
      if (!d.figures) return done(d);
      const figures = keepFigures(d.figures, removed);
      const { figures: _drop, ...rest } = d;
      return done(figures.length > 0 ? { ...rest, figures } : rest);
    }
    case 'alert': {
      const d = data as ArchetypeData['alert'];
      // An alert stays (it says something happened); what it offers to do is the agency's.
      const { actions: _actions, ...rest } = d;
      return done(rest);
    }
    default:
      return done(data);
  }
}

// --- the module ----------------------------------------------------------------------------------

/** The headline figure a payload carries, for the reading sentence. */
function headlineSentence(
  archetype: LiveArchetype,
  data: unknown,
  locale: LiveLocale,
): string | null {
  const parsed = parseArchetypeData(archetype, data);
  if (!parsed.ok) return null;
  switch (archetype) {
    case 'metric_hero':
      return figureSentence((parsed.data as ArchetypeData['metric_hero']).figure, locale);
    case 'gauge':
      return figureSentence((parsed.data as ArchetypeData['gauge']).figure, locale);
    case 'kpi_strip': {
      const first = (parsed.data as ArchetypeData['kpi_strip']).figures[0];
      return first ? figureSentence(first, locale) : null;
    }
    case 'timeseries': {
      const d = parsed.data as ArchetypeData['timeseries'];
      if (d.summary) return figureSentence(d.summary, locale);
      const series = d.series[0];
      const last = series
        ? [...series.points].reverse().find((point) => point.value !== null)
        : undefined;
      if (!series || !last) return null;
      return figureSentence(
        {
          label: series.label,
          value: last.value,
          unit: d.unit,
          ...(d.currency ? { currency: d.currency } : {}),
        },
        locale,
      );
    }
    case 'comparison': {
      const d = parsed.data as ArchetypeData['comparison'];
      if (d.verdict) return liveClientText(d.verdict, locale);
      const label = d.subjects[0]?.figures[0]?.label;
      if (!label) return null;
      const parts = d.subjects.flatMap((subject) => {
        const figure = subject.figures.find((candidate) => candidate.label === label);
        const value = figure ? liveFigureText(figure, locale) : null;
        return value ? [`${subject.label} ${value}`] : [];
      });
      return parts.length > 0 ? `${liveClientText(label, locale)}: ${parts.join(' · ')}.` : null;
    }
    case 'ranked_list': {
      const first = (parsed.data as ArchetypeData['ranked_list']).items[0];
      if (!first) return null;
      const value = liveFigureText(first.figure, locale);
      if (!value) return null;
      return locale === 'es'
        ? `Primero: ${first.label}, con ${value} (${liveClientText(first.figure.label, locale)}).`
        : `First: ${first.label}, at ${value} (${liveClientText(first.figure.label, locale)}).`;
    }
    case 'breakdown': {
      const d = parsed.data as ArchetypeData['breakdown'];
      const top = [...d.slices].sort(
        (a, b) => (b.figure.value ?? -Infinity) - (a.figure.value ?? -Infinity),
      )[0];
      if (!top || top.share === null) return null;
      const share = liveFigureText({ value: top.share, unit: 'ratio' }, locale);
      return locale === 'es'
        ? `${top.label} se lleva la mayor parte: ${share}.`
        : `${top.label} takes the largest share: ${share}.`;
    }
    case 'funnel': {
      const stages = (parsed.data as ArchetypeData['funnel']).stages;
      const last = stages[stages.length - 1];
      return last ? figureSentence(last.figure, locale) : null;
    }
    case 'table': {
      // The first row (the mapper's own order: biggest first) by its first figure column.
      const d = parsed.data as ArchetypeData['table'];
      const figureColumn = d.columns.find((column) => column.kind === 'figure');
      const nameColumn = d.columns.find(
        (column) => column.kind === 'text' || column.kind === 'entity',
      );
      const row = d.rows[0];
      if (!figureColumn || !row) return null;
      const figure = row.cells[figureColumn.key]?.figure;
      if (!figure) return null;
      const nameCell = nameColumn ? row.cells[nameColumn.key] : undefined;
      const name = nameCell?.text ?? nameCell?.entity?.name;
      const value = liveFigureText(figure, locale);
      if (!value) return null;
      const label = liveClientText(figureColumn.label, locale);
      if (!name) return `${label}: ${value}.`;
      return locale === 'es'
        ? `Primero: ${name}, con ${value} (${label}).`
        : `First: ${name}, at ${value} (${label}).`;
    }
    case 'alert':
      return liveClientText((parsed.data as ArchetypeData['alert']).headline, locale);
    case 'narrative': {
      const d = parsed.data as ArchetypeData['narrative'];
      return liveClientText(d.headline ?? d.paragraphs[0] ?? '', locale) || null;
    }
    default:
      return null;
  }
}

/** The module's reading sentence at a level: the headline in plain words, else its reason. */
/**
 * The headline sentence a ready payload carries, in plain words, or null. Never the module's
 * reason: what a snapshot shows outside the agency (the reason can quote an agent's turn).
 */
export function liveHeadlineSentence(
  module: Pick<LiveModule, 'archetype' | 'envelope'>,
  locale: LiveLocale,
): string | null {
  return module.envelope.status === 'ready'
    ? headlineSentence(module.archetype, module.envelope.data, locale)
    : null;
}

export function liveReadingSentence(
  module: LiveModule,
  level: LiveExplainLevel,
  locale: LiveLocale,
): string {
  if (level === 'expert') return module.reason;
  const fromData =
    module.envelope.status === 'ready'
      ? headlineSentence(module.archetype, module.envelope.data, locale)
      : null;
  return fromData ?? (module.reason ? liveClientText(module.reason, locale) : '');
}

/** The title at a level: the catalog question in plain words for the client. */
export function liveClientTitle(
  module: Pick<LiveModule, 'type' | 'title'>,
  locale: LiveLocale,
): string {
  const entry = getLiveCatalogEntry(module.type);
  return liveClientText(entry ? entry.question[locale] : module.title, locale);
}

export type LiveExplained = {
  module: LiveModule;
  /** Figure / column labels the client view took out (technical or internal). */
  removed: string[];
  /** The module's headline is technical or internal: the client view leaves the whole module out. */
  technical: boolean;
};

/**
 * A module at an explanation level (F11). `expert` returns it untouched. `client` rewrites the
 * title and the reading sentence without jargon, takes technical metrics and internal costs out of
 * the payload, and drops what the payload offers to do (row actions, the missing envelope's fix).
 */
export function liveExplainModule(
  module: LiveModule,
  level: LiveExplainLevel,
  locale: LiveLocale,
): LiveExplained {
  if (level === 'expert') return { module, removed: [], technical: false };
  const title = liveClientTitle(module, locale);
  const reason = liveReadingSentence(module, 'client', locale);
  const { fix: _fix, ...envelopeRest } = module.envelope;
  const envelope: LiveEnvelope<unknown> = {
    ...envelopeRest,
    ...(envelopeRest.reason ? { reason: liveClientText(envelopeRest.reason, locale) } : {}),
  };
  if (module.envelope.status !== 'ready') {
    return { module: { ...module, title, reason, envelope }, removed: [], technical: false };
  }
  const parsed = parseArchetypeData(module.archetype, module.envelope.data);
  if (!parsed.ok)
    return { module: { ...module, title, reason, envelope }, removed: [], technical: false };
  const rewritten = rewriteData(module.archetype, parsed.data);
  const data = stripActions(liveClientDeep(rewritten.data, locale));
  return {
    module: { ...module, title, reason, envelope: { ...envelope, data } },
    removed: rewritten.removed,
    technical: rewritten.technical,
  };
}

/** Row and card actions are the agency's (they open the inbox, a route, the chat). */
function stripActions<T>(value: T): T {
  if (Array.isArray(value)) return value.map(stripActions) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      if (key === 'action' || key === 'actions') continue;
      out[key] = stripActions(inner);
    }
    return out as T;
  }
  return value;
}

/** The client view of a canvas (F40): its client-safe modules in the one writing (the expert
 *  copy, 2026-12-13). Order kept. */
export function liveClientView(
  modules: readonly LiveModule[],
  locale: LiveLocale,
): LiveExplained[] {
  return liveClientVisible(modules).map((module) => liveExplainModule(module, 'expert', locale));
}
