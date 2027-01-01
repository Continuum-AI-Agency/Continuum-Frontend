// Continuum Live — the modules Jaina may show in an answer (`show_modules`, Jaina analyst mode).
//
// Owner, 2026-12-09: "Jaina debería usar los módulos de Continuum Live para trabajar." When an
// answer rests on a set of figures, Jaina shows the Live module that reads them; the Jaina page
// draws it after the prose and the Live canvas gets exactly the modules Jaina showed.
//
// A type Jaina may show is a paid-performance read the catalog already serves: kind read or
// alert (never an executable — Jaina's answer is a read), a plan Jaina's own plan meets
// (Performance Plus or none), and params a flat tool input can carry. The Backend pins that every
// type here has a mapper (App/live/agentShow.test.ts).
//
// The model's tool input is flat and snake_case (`JAINA_MODULE_INPUT_KEYS`); the Backend maps it
// onto the entry's params through the same synonyms a tool call's args use (toolIndex.ts
// paramsFromArgs), plus the window spellings below (`jainaModuleWindowArgs`).

import type { LiveCatalogEntry } from './catalog';
import { LIVE_CATALOG, liveCatalogOffers } from './catalog/index';

/** The flat inputs `show_modules` takes per module besides `type` and `reason`. */
export const JAINA_MODULE_INPUT_KEYS = [
  'range',
  'since',
  'until',
  'ad_account_id',
  'customer_id',
  'campaign_id',
  'adset_id',
  'object_id',
  'level',
  'portfolio_id',
  'dimension',
  'metric',
  'granularity',
  'kpi',
  'direction',
  'platform',
  'top_n',
] as const;
export type JainaModuleInputKey = (typeof JAINA_MODULE_INPUT_KEYS)[number];

/**
 * The input that carries each catalog param. `window`, `days` and `windowDays` are the same window
 * as `range` in other spellings (`jainaModuleWindowArgs`); `locale` is never the model's — a module
 * speaks the brand's language.
 */
const INPUT_OF_PARAM: Readonly<Record<string, JainaModuleInputKey | null>> = {
  range: 'range',
  since: 'since',
  until: 'until',
  adAccountId: 'ad_account_id',
  customerId: 'customer_id',
  campaignId: 'campaign_id',
  adsetId: 'adset_id',
  objectId: 'object_id',
  level: 'level',
  portfolioId: 'portfolio_id',
  dimension: 'dimension',
  metric: 'metric',
  granularity: 'granularity',
  kpi: 'kpi',
  direction: 'direction',
  platform: 'platform',
  topN: 'top_n',
  window: 'range',
  days: 'range',
  windowDays: 'range',
  // Optional filters the module reads fine without.
  status: null,
  tool: null,
  locale: null,
};

const JAINA_PLANS: ReadonlySet<string | undefined> = new Set([undefined, 'performance_plus']);

/**
 * Paid reads an answer must not stand on, because their window is not the one the answer states
 * (checked on real accounts, 2026-12-10, by reading each at 7, 14 and 30 days):
 * - the Optimizer's account frame: it holds 7 or 14 days (a 30-day ask reads 7), ends on its last
 *   snapshot rather than yesterday, and has no Meta figures for an account outside a portfolio;
 * - reads fixed to their own last 30 days, or that cap their rows before counting them;
 * - board twins of a module that does read the asked days.
 * The Live canvas and the Optimizer board still draw them: there they say their own window.
 */
const OFF_WINDOW_ENDPOINTS: ReadonlySet<string> = new Set(['optimizer_get_account_platform_metrics']);
const OFF_WINDOW_TYPES: ReadonlySet<string> = new Set([
  'opt-google-terms',
  'opt-google-quality',
  'opt-google-pmax',
  'opt-google-signal',
  'opt-decisions',
  'opt-portfolios',
  'opt-meta-events',
  'opt-meta-structure',
  'paid-cross-platform-totals',
  'paid-activity-by-actor',
  'paid-daily-spend',
  // The Optimizer's own bookkeeping: rows an answer never stands on.
  'paid-portfolio-lanes',
  'paid-autopilot-state',
  'paid-recommendation-mix',
]);

/** True when Jaina may show this entry in an answer (see the header). */
export function isJainaModuleEntry(entry: LiveCatalogEntry): boolean {
  if (entry.product !== 'performance') return false;
  // A retired type is never placed again (catalog/index.ts LIVE_RETIRED_REPLACEMENTS).
  if (!liveCatalogOffers(entry)) return false;
  if (entry.kind !== 'read' && entry.kind !== 'alert') return false;
  if (entry.executable) return false;
  if (OFF_WINDOW_TYPES.has(entry.type)) return false;
  if (OFF_WINDOW_ENDPOINTS.has(entry.source.endpoint ?? '')) return false;
  if (!JAINA_PLANS.has(entry.requires?.plan)) return false;
  return entry.params.every((param) => param in INPUT_OF_PARAM);
}

/** Every catalog type Jaina may show, in catalog order. */
export const JAINA_MODULE_TYPES: readonly string[] = LIVE_CATALOG.filter(isJainaModuleEntry).map(
  (entry) => entry.type,
);

const JAINA_MODULE_TYPE_SET: ReadonlySet<string> = new Set(JAINA_MODULE_TYPES);

export function isJainaModuleType(type: string): boolean {
  return JAINA_MODULE_TYPE_SET.has(type);
}

/** The inputs an entry reads, as the model names them, without repeats. */
export function jainaModuleInputsOf(entry: LiveCatalogEntry): JainaModuleInputKey[] {
  const inputs = entry.params
    .map((param) => INPUT_OF_PARAM[param])
    .filter((input): input is JainaModuleInputKey => typeof input === 'string');
  return [...new Set(inputs)];
}

/**
 * The form each archetype draws, as an explicit format ask names it (owner, 2026-12-09: "si se
 * pide una tabla … un gráfico … una métrica … una comparación, lo tiene que entender y dar los
 * módulos que sean eso").
 */
export const JAINA_ARCHETYPE_FORM: Readonly<Record<string, string>> = {
  table: 'table',
  ranked_list: 'ranking',
  timeseries: 'chart',
  breakdown: 'chart',
  funnel: 'chart',
  sankey: 'chart',
  scenario: 'chart',
  comparison: 'comparison',
  metric_hero: 'metric',
  kpi_strip: 'metric',
  gauge: 'metric',
  alert: 'alert',
  feed: 'list',
  calendar: 'list',
  narrative: 'text',
  media_grid: 'grid',
};

/** The form a module draws: what a "table" / "chart" / "metric" / "comparison" ask matches. */
export function jainaModuleFormOf(archetype: string): string {
  return JAINA_ARCHETYPE_FORM[archetype] ?? archetype;
}

/**
 * One line per type: `type [form] — question — inputs`. Built once from the catalog, so the
 * system prompt that carries it stays byte-identical turn to turn (Gemini's prefix cache).
 */
export const JAINA_MODULE_DIGEST: string = LIVE_CATALOG.filter(isJainaModuleEntry)
  .map((entry) => {
    const inputs = jainaModuleInputsOf(entry);
    return `${entry.type} [${jainaModuleFormOf(entry.archetype)}] — ${entry.question.es}${inputs.length > 0 ? ` — ${inputs.join(', ')}` : ''}`;
  })
  .join('\n');

/**
 * How a module reads a span of days — what `show_modules` checks so one answer holds one window
 * (judge of 2026-12-09: 40 reasons were a module on "last 7 days" beside prose about another
 * window):
 * - `calendar`: it takes `since`/`until`, so it reads exactly the days the answer states;
 * - `relative`: it reads only the last N complete days, N one of `days`;
 * - `none`: it reads the account's current state (a structure, a queue, a status), no span.
 */
export type JainaModuleWindow =
  | { kind: 'calendar' }
  | { kind: 'relative'; days: readonly number[] }
  | { kind: 'none' };

/** The windows a relative module takes (`range` chips, the Optimizer's `d<N>`, a day count). */
export const JAINA_RELATIVE_WINDOW_DAYS: readonly number[] = [7, 14, 30];

/** The Optimizer keeps a portfolio's metrics for 7 and 14 days: a 30-day ask would read 7. */
const PORTFOLIO_WINDOW_DAYS: readonly number[] = [7, 14];
const PORTFOLIO_METRICS_ENDPOINT = 'optimizer_get_portfolio_metrics';

const RELATIVE_WINDOW_PARAMS = new Set(['range', 'window', 'days', 'windowDays']);

export function jainaModuleWindowOf(entry: LiveCatalogEntry): JainaModuleWindow {
  if (entry.params.includes('since') && entry.params.includes('until')) return { kind: 'calendar' };
  if (entry.params.some((param) => RELATIVE_WINDOW_PARAMS.has(param)))
    return {
      kind: 'relative',
      days:
        entry.source.endpoint === PORTFOLIO_METRICS_ENDPOINT
          ? PORTFOLIO_WINDOW_DAYS
          : JAINA_RELATIVE_WINDOW_DAYS,
    };
  return { kind: 'none' };
}

/** The day count of a relative window token (`last_7d`, `7d`, `d7`, `7`), or null. */
const daysOfRange = (range: string): number | null => {
  const match = /^(?:last_)?d?(\d{1,3})d?$/.exec(range.trim());
  const days = match ? Number(match[1]) : Number.NaN;
  return Number.isInteger(days) && days > 0 ? days : null;
};

/**
 * The window a module reads, in every spelling a catalog param takes: `range` as given, `window`
 * as `d<N>` (the Optimizer and creative windows), `days` and `windowDays` as a count. A
 * spelling the window cannot take is left out (the module then reads its own default).
 */
export function jainaModuleWindowArgs(range: string | undefined): Record<string, string> {
  if (!range) return {};
  const days = daysOfRange(range);
  if (days === null) return { range };
  return {
    range,
    ...([3, 7, 14, 30].includes(days) ? { window: `d${days}` } : {}),
    days: String(days),
    windowDays: String(days),
  };
}
