// Continuum Live — the board filter ("solo campañas de Monterrey del último mes").
//
// A person types a filter once and the whole canvas reads through it. The Backend turns the text
// into a LiveCanvasFilter (App/live/filters/parse.ts); this file holds its shape, the chips the
// canvas draws for it (each one removable), and `applyFilterToParams`: how a filter lands on ONE
// module. A filter only ever writes params the module's catalog entry declares: a module that
// cannot honour a part of the filter keeps its own params for that part and says why
// (`skipped[].reason`), so the canvas never shows a figure that looks filtered and is not.
//
// Windows are kept relative (`last_month`, not two dates) so a filter saved with a board reads the
// right month next month; `liveFilterWindowDates` resolves them on the reader's calendar day.

import { z } from 'zod';
import {
  type LiveCatalogEntry,
  type LiveLocalized,
  type LiveSwitchableRange,
  liveEntryWindows,
  liveLocaleSchema,
  liveLocalizedSchema,
} from './catalog';
import { type LiveParams, liveModuleSchema } from './module';
import { liveMonthDates } from './ops';

/** The relative windows a filter can name. `last_Nd` = N complete days ending yesterday. */
export const LIVE_FILTER_WINDOWS = [
  'last_3d',
  'last_7d',
  'last_14d',
  'last_30d',
  'last_90d',
  'this_week',
  'last_week',
  'this_month',
  'last_month',
] as const;
export const liveFilterWindowIdSchema = z.enum(LIVE_FILTER_WINDOWS);
export type LiveFilterWindowId = z.infer<typeof liveFilterWindowIdSchema>;

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const liveFilterDatesSchema = z
  .object({ since: isoDateSchema, until: isoDateSchema })
  .refine((dates) => dates.since <= dates.until, { message: 'since must not be after until' });
export type LiveFilterDates = z.infer<typeof liveFilterDatesSchema>;

export const liveFilterWindowSchema = z.union([liveFilterWindowIdSchema, liveFilterDatesSchema]);
export type LiveFilterWindow = z.infer<typeof liveFilterWindowSchema>;

/** `meta` is the paid Meta account (Facebook + Instagram ads); `instagram` / `facebook` name the
 *  organic profile or page. */
export const LIVE_FILTER_PLATFORMS = [
  'meta',
  'google',
  'tiktok',
  'linkedin',
  'instagram',
  'facebook',
  'youtube',
] as const;
export const liveFilterPlatformSchema = z.enum(LIVE_FILTER_PLATFORMS);
export type LiveFilterPlatform = z.infer<typeof liveFilterPlatformSchema>;

export const liveFilterEntityLevelSchema = z.enum(['campaign', 'adset', 'ad']);
export type LiveFilterEntityLevel = z.infer<typeof liveFilterEntityLevelSchema>;

/** A brand entity whose name holds the text, resolved when the filter was parsed. */
export const liveFilterEntityMatchSchema = z.object({
  level: liveFilterEntityLevelSchema,
  id: z.string().min(1),
  name: z.string(),
});
export type LiveFilterEntityMatch = z.infer<typeof liveFilterEntityMatchSchema>;

export const liveFilterEntityTextSchema = z.object({
  /** Absent = campaign. */
  level: liveFilterEntityLevelSchema.optional(),
  /** Words the entity's name holds (any of them), as the person said them. */
  contains: z.array(z.string().min(1)).min(1).max(5),
  /** The brand's entities those words name. A module that reads one entity by id takes the
   *  match only when there is exactly one. */
  matches: z.array(liveFilterEntityMatchSchema).max(50).optional(),
});
export type LiveFilterEntityText = z.infer<typeof liveFilterEntityTextSchema>;

export const LIVE_FILTER_OBJECTIVES = [
  'awareness',
  'traffic',
  'engagement',
  'leads',
  'sales',
  'messages',
  'app',
] as const;
export const liveFilterObjectiveSchema = z.enum(LIVE_FILTER_OBJECTIVES);
export type LiveFilterObjective = z.infer<typeof liveFilterObjectiveSchema>;

/** One removable tag. Ids: `window`, `platform:<p>`, `entity`, `objective`. */
export const liveFilterChipSchema = z.object({ id: z.string().min(1), label: liveLocalizedSchema });
export type LiveFilterChip = z.infer<typeof liveFilterChipSchema>;

export const liveCanvasFilterSchema = z.object({
  window: liveFilterWindowSchema.optional(),
  platforms: z.array(liveFilterPlatformSchema).max(LIVE_FILTER_PLATFORMS.length).optional(),
  entityText: liveFilterEntityTextSchema.optional(),
  objective: liveFilterObjectiveSchema.optional(),
  chips: z.array(liveFilterChipSchema),
});
export type LiveCanvasFilter = z.infer<typeof liveCanvasFilterSchema>;

export type LiveFilterDimension = 'window' | 'platforms' | 'entityText' | 'objective';

// --- chips -------------------------------------------------------------------------------------

const t = (es: string, en: string): LiveLocalized => ({ es, en });

const WINDOW_LABELS: Record<LiveFilterWindowId, LiveLocalized> = {
  last_3d: t('Últimos 3 días', 'Last 3 days'),
  last_7d: t('Últimos 7 días', 'Last 7 days'),
  last_14d: t('Últimos 14 días', 'Last 14 days'),
  last_30d: t('Últimos 30 días', 'Last 30 days'),
  last_90d: t('Últimos 90 días', 'Last 90 days'),
  this_week: t('Esta semana', 'This week'),
  last_week: t('La semana pasada', 'Last week'),
  this_month: t('Este mes', 'This month'),
  last_month: t('El mes pasado', 'Last month'),
};

const PLATFORM_NAMES: Record<LiveFilterPlatform, string> = {
  meta: 'Meta',
  google: 'Google',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
  instagram: 'Instagram',
  facebook: 'Facebook',
  youtube: 'YouTube',
};

const LEVEL_NOUNS: Record<LiveFilterEntityLevel, { one: LiveLocalized; many: LiveLocalized }> = {
  campaign: { one: t('campaña', 'campaign'), many: t('Campañas', 'Campaigns') },
  adset: { one: t('conjunto de anuncios', 'ad set'), many: t('Conjuntos', 'Ad sets') },
  ad: { one: t('anuncio', 'ad'), many: t('Anuncios', 'Ads') },
};

const OBJECTIVE_LABELS: Record<LiveFilterObjective, LiveLocalized> = {
  awareness: t('Reconocimiento', 'Awareness'),
  traffic: t('Tráfico', 'Traffic'),
  engagement: t('Interacción', 'Engagement'),
  leads: t('Leads', 'Leads'),
  sales: t('Ventas', 'Sales'),
  messages: t('Mensajes', 'Messages'),
  app: t('App', 'App'),
};

export function liveFilterWindowLabel(window: LiveFilterWindow): LiveLocalized {
  if (typeof window === 'string') return WINDOW_LABELS[window];
  const span = window.since === window.until ? window.since : `${window.since} – ${window.until}`;
  return t(span, span);
}

/** The chips a filter shows, in a fixed order, one per thing it filters on. */
export function liveFilterChips(filter: Omit<LiveCanvasFilter, 'chips'>): LiveFilterChip[] {
  const chips: LiveFilterChip[] = [];
  if (filter.window) chips.push({ id: 'window', label: liveFilterWindowLabel(filter.window) });
  for (const platform of filter.platforms ?? []) {
    const name = PLATFORM_NAMES[platform];
    chips.push({ id: `platform:${platform}`, label: t(name, name) });
  }
  if (filter.entityText) {
    const nouns = LEVEL_NOUNS[filter.entityText.level ?? 'campaign'].many;
    const words = filter.entityText.contains.join(', ');
    chips.push({ id: 'entity', label: t(`${nouns.es}: ${words}`, `${nouns.en}: ${words}`) });
  }
  if (filter.objective) {
    const label = OBJECTIVE_LABELS[filter.objective];
    chips.push({
      id: 'objective',
      label: t(`Objetivo: ${label.es}`, `Objective: ${label.en}`),
    });
  }
  return chips;
}

/** A filter with its chips drawn from what it filters on. */
export function liveCanvasFilter(parts: Omit<LiveCanvasFilter, 'chips'>): LiveCanvasFilter {
  const filter: LiveCanvasFilter = { chips: [] };
  if (parts.window) filter.window = parts.window;
  if (parts.platforms && parts.platforms.length > 0)
    filter.platforms = [...new Set(parts.platforms)];
  if (parts.entityText) filter.entityText = parts.entityText;
  if (parts.objective) filter.objective = parts.objective;
  filter.chips = liveFilterChips(filter);
  return filter;
}

/** The filter after the person removes one chip. */
export function liveFilterWithoutChip(filter: LiveCanvasFilter, chipId: string): LiveCanvasFilter {
  const { chips: _chips, ...parts } = filter;
  if (chipId === 'window') delete parts.window;
  else if (chipId === 'entity') delete parts.entityText;
  else if (chipId === 'objective') delete parts.objective;
  else if (chipId.startsWith('platform:')) {
    parts.platforms = parts.platforms?.filter((platform) => `platform:${platform}` !== chipId);
  }
  return liveCanvasFilter(parts);
}

export function liveFilterIsEmpty(filter: LiveCanvasFilter): boolean {
  return (
    !filter.window &&
    !(filter.platforms && filter.platforms.length > 0) &&
    !filter.entityText &&
    !filter.objective
  );
}

// --- kept with a canvas --------------------------------------------------------------------------

/**
 * What a canvas keeps beside its modules (live_canvases.view): the filter it reads through, the
 * reader's day its windows were resolved on (so a saved board opened in a later month re-reads
 * "last month"), and when it was applied. Brand-internal: a filter can name the brand's campaigns
 * by id and name, so a share or a template never carries it as it is.
 */
export const liveCanvasViewSchema = z.object({
  filter: liveCanvasFilterSchema.nullable(),
  resolvedOn: isoDateSchema.nullable(),
  appliedAt: z.string().nullable(),
});
export type LiveCanvasView = z.infer<typeof liveCanvasViewSchema>;

// --- windows -----------------------------------------------------------------------------------

const DAY_MS = 86_400_000;
const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const dayMs = (day: string): number => Date.parse(`${day}T00:00:00Z`);

/** Days a `last_Nd` window covers; null for calendar windows and dates. */
export function liveFilterWindowDays(window: LiveFilterWindow): number | null {
  if (typeof window !== 'string') return null;
  const match = /^last_(\d+)d$/.exec(window);
  return match ? Number(match[1]) : null;
}

/**
 * The days a window covers on `today` (the reader's ISO calendar day). `last_Nd` is N complete
 * days ending yesterday; this week runs Monday to yesterday and this month its 1st to yesterday
 * (both null on their first day); last week is Monday to Sunday.
 */
export function liveFilterWindowDates(
  window: LiveFilterWindow,
  today: string,
): LiveFilterDates | null {
  if (typeof window !== 'string') return window;
  const todayMs = dayMs(today);
  if (Number.isNaN(todayMs)) return null;
  const yesterday = todayMs - DAY_MS;
  const days = liveFilterWindowDays(window);
  if (days !== null)
    return { since: isoDay(yesterday - (days - 1) * DAY_MS), until: isoDay(yesterday) };
  if (window === 'this_month' || window === 'last_month') return liveMonthDates(window, today);
  const weekday = (new Date(todayMs).getUTCDay() + 6) % 7; // Monday = 0
  const monday = todayMs - weekday * DAY_MS;
  if (window === 'this_week') {
    return weekday === 0 ? null : { since: isoDay(monday), until: isoDay(yesterday) };
  }
  return { since: isoDay(monday - 7 * DAY_MS), until: isoDay(monday - DAY_MS) };
}

// --- applying a filter to one module -----------------------------------------------------------

export type LiveFilterSkip = { dimension: LiveFilterDimension; reason: LiveLocalized };

export type LiveFilterApplication = {
  /** The module's params under the filter (its own params where a part did not apply). */
  params: LiveParams;
  /** True when every part of the filter applied. */
  applies: boolean;
  /** Why not, when a part did not apply (the parts' reasons joined). */
  reason?: LiveLocalized;
  skipped: LiveFilterSkip[];
};

/** Keys that hold the span a module reads (mirrors the Backend's LIVE_WINDOW_PARAMS). */
const SPAN_KEYS = ['range', 'since', 'until', 'days', 'windowDays'] as const;

/** Organic analytics `window` values (catalog/organic.ts). Other lanes' `window` params read
 *  their own boards (d3/d7/d14, optimizer boards) and are not switched by a filter. */
const ORGANIC_WINDOW_DAYS = new Set([7, 14, 30, 90]);

const ORGANIC_PLATFORMS: ReadonlySet<LiveFilterPlatform> = new Set([
  'instagram',
  'facebook',
  'tiktok',
  'linkedin',
  'youtube',
]);

/** The platform a module is tied to by the integration its read needs. */
const INTEGRATION_PLATFORM: Record<string, LiveFilterPlatform> = {
  meta_ads: 'meta',
  google_ads: 'google',
  linkedin_ads: 'linkedin',
  tiktok_ads: 'tiktok',
  instagram: 'instagram',
  facebook: 'facebook',
  tiktok: 'tiktok',
  youtube: 'youtube',
  linkedin: 'linkedin',
};

const ENTITY_ID_PARAM: Record<LiveFilterEntityLevel, string> = {
  campaign: 'campaignId',
  adset: 'adsetId',
  ad: 'adId',
};

/** Ids below a level, which a new id above them invalidates. */
const ENTITY_CHILDREN: Record<LiveFilterEntityLevel, string[]> = {
  campaign: ['adsetId', 'adId'],
  adset: ['adId'],
  ad: [],
};

type Step = { params: LiveParams } | { skip: LiveLocalized };

const todayUtc = (): string => new Date().toISOString().slice(0, 10);

function withoutKeys(params: LiveParams, keys: readonly string[]): LiveParams {
  const out: LiveParams = { ...params };
  for (const key of keys) delete out[key];
  return out;
}

function applyWindow(
  entry: Pick<LiveCatalogEntry, 'params' | 'windows' | 'product'>,
  params: LiveParams,
  window: LiveFilterWindow,
  today: string,
): Step {
  const takes = (key: string) => entry.params.includes(key);
  const days = liveFilterWindowDays(window);
  if (typeof window === 'string' && days !== null && takes('range')) {
    const offered = liveEntryWindows(entry) as readonly string[];
    if (offered.includes(window)) {
      return {
        params: { ...withoutKeys(params, SPAN_KEYS), range: window as LiveSwitchableRange },
      };
    }
  }
  if (takes('since') && takes('until')) {
    const dates = liveFilterWindowDates(window, today);
    if (!dates) {
      return {
        skip: t(
          'Ese periodo todavía no tiene días cerrados.',
          'That period has no complete days yet.',
        ),
      };
    }
    return {
      params: { ...withoutKeys(params, SPAN_KEYS), since: dates.since, until: dates.until },
    };
  }
  if (
    takes('window') &&
    entry.product === 'organic' &&
    days !== null &&
    ORGANIC_WINDOW_DAYS.has(days)
  ) {
    return { params: { ...params, window: `last_${days}d` } };
  }
  const label = liveFilterWindowLabel(window);
  const readsSpan = SPAN_KEYS.some(takes) || takes('window');
  return {
    skip: readsSpan
      ? t(
          `Este módulo no se puede leer en «${label.es}».`,
          `This module cannot be read over "${label.en}".`,
        )
      : t('Este módulo no se lee por periodo.', 'This module is not read over a period.'),
  };
}

function platformNames(platforms: readonly LiveFilterPlatform[]): string {
  return platforms.map((platform) => PLATFORM_NAMES[platform]).join(', ');
}

function applyPlatforms(
  entry: Pick<LiveCatalogEntry, 'params' | 'product' | 'requires'>,
  params: LiveParams,
  platforms: readonly LiveFilterPlatform[],
): Step {
  if (entry.params.includes('platform')) {
    // An organic module reads one profile: Meta names both of the brand's Meta profiles.
    const candidates = new Set(
      entry.product === 'organic'
        ? platforms.flatMap((p): LiveFilterPlatform[] =>
            p === 'meta' ? ['instagram', 'facebook'] : ORGANIC_PLATFORMS.has(p) ? [p] : [],
          )
        : platforms,
    );
    const current = params.platform as LiveFilterPlatform | undefined;
    if (current && candidates.has(current)) return { params };
    if (candidates.size === 1) {
      const [platform] = [...candidates];
      // The account id belongs to the platform it was read on.
      return { params: { ...withoutKeys(params, ['accountId']), platform: platform as string } };
    }
    return candidates.size === 0
      ? {
          skip: t(
            `Este módulo no tiene datos de ${platformNames(platforms)}.`,
            `This module has no ${platformNames(platforms)} data.`,
          ),
        }
      : {
          skip: t(
            'Este módulo muestra una plataforma a la vez.',
            'This module shows one platform at a time.',
          ),
        };
  }
  const own = entry.requires?.integration
    ? INTEGRATION_PLATFORM[entry.requires.integration]
    : undefined;
  if (!own) {
    return {
      skip: t(
        'Este módulo no se puede filtrar por plataforma.',
        'This module cannot be filtered by platform.',
      ),
    };
  }
  if (platforms.includes(own)) return { params };
  const name = PLATFORM_NAMES[own];
  return {
    skip: t(
      `Este módulo es de ${name}; el filtro pide ${platformNames(platforms)}.`,
      `This module is ${name}; the filter asks for ${platformNames(platforms)}.`,
    ),
  };
}

function applyEntity(
  entry: Pick<LiveCatalogEntry, 'params'>,
  params: LiveParams,
  entity: LiveFilterEntityText,
): Step {
  const level = entity.level ?? 'campaign';
  const noun = LEVEL_NOUNS[level].one;
  const idParam = ENTITY_ID_PARAM[level];
  const takesId = entry.params.includes(idParam);
  const takesObject = entry.params.includes('level') && entry.params.includes('objectId');
  if (!takesId && !takesObject) {
    return {
      skip: t(
        `Este módulo no se puede filtrar por ${noun.es}.`,
        `This module cannot be filtered by ${noun.en}.`,
      ),
    };
  }
  const matches = (entity.matches ?? []).filter((match) => match.level === level);
  const words = entity.contains.join(', ');
  if (matches.length === 0) {
    return {
      skip: t(
        `No encontré una ${noun.es} que diga «${words}».`,
        `No ${noun.en} name holds "${words}".`,
      ),
    };
  }
  if (matches.length > 1) {
    return {
      skip: t(
        `Este módulo lee una ${noun.es} a la vez y «${words}» coincide con ${matches.length}.`,
        `This module reads one ${noun.en} at a time and "${words}" matches ${matches.length}.`,
      ),
    };
  }
  const [match] = matches as [LiveFilterEntityMatch];
  if (takesId) {
    return { params: { ...withoutKeys(params, ENTITY_CHILDREN[level]), [idParam]: match.id } };
  }
  return { params: { ...params, level, objectId: match.id } };
}

function applyObjective(entry: Pick<LiveCatalogEntry, 'params'>, params: LiveParams): Step {
  // No catalog read takes an objective yet; the part is stated so the module says so.
  return entry.params.includes('objective')
    ? { params }
    : {
        skip: t(
          'Este módulo no se puede filtrar por objetivo.',
          'This module cannot be filtered by objective.',
        ),
      };
}

/**
 * The params a module reads under a filter. Only params the entry declares are written; a part
 * the module cannot honour leaves its own params for that part and is listed in `skipped`.
 * `today` is the reader's ISO calendar day (UTC today when absent), for the relative windows.
 */
export function applyFilterToParams(
  entry: Pick<LiveCatalogEntry, 'params' | 'windows' | 'product' | 'requires'>,
  params: LiveParams,
  filter: LiveCanvasFilter,
  today: string = todayUtc(),
): LiveFilterApplication {
  let next: LiveParams = { ...params };
  const skipped: LiveFilterSkip[] = [];
  const run = (dimension: LiveFilterDimension, step: Step) => {
    if ('skip' in step) skipped.push({ dimension, reason: step.skip });
    else next = step.params;
  };
  if (filter.window) run('window', applyWindow(entry, next, filter.window, today));
  if (filter.platforms && filter.platforms.length > 0) {
    run('platforms', applyPlatforms(entry, next, filter.platforms));
  }
  if (filter.entityText) run('entityText', applyEntity(entry, next, filter.entityText));
  if (filter.objective) run('objective', applyObjective(entry, next));
  if (skipped.length === 0) return { params: next, applies: true, skipped };
  return {
    params: next,
    applies: false,
    reason: {
      es: skipped.map((skip) => skip.reason.es).join(' '),
      en: skipped.map((skip) => skip.reason.en).join(' '),
    },
    skipped,
  };
}

// --- HTTP ---------------------------------------------------------------------------------------
//
//   POST /api/live/filters/parse  {brandId, canvasId, text, locale?, today?, timeZone?}
//                                  → {filter, question?, parsedBy}                   (member)
//   POST /api/live/filters/apply  {brandId, canvasId, filter, locale?, today?, timeZone?}
//                                  → {filter, applied[], skipped[], undoToken|null, modules[]}
//                                                                                    (operator)
//   POST /api/live/filters/undo   {brandId, canvasId, undoToken} → {undone[], modules[]} (operator)
//   GET  /api/live/filters/active?brandId=&canvasId=
//                                  → {filter|null, undoToken|null, appliedAt|null}   (member)
//
// `today` is the reader's calendar day; without it their `timeZone`'s, else UTC. Questions and
// skipped reasons come in the reader's language.

export const LIVE_FILTER_HTTP_PATHS = {
  parse: '/api/live/filters/parse',
  apply: '/api/live/filters/apply',
  undo: '/api/live/filters/undo',
  active: '/api/live/filters/active',
} as const;

const liveFilterDayFields = {
  locale: liveLocaleSchema.optional(),
  today: isoDateSchema.optional(),
  timeZone: z.string().min(1).max(64).optional(),
};

export const liveFilterParseRequestSchema = z.object({
  brandId: z.string().uuid(),
  canvasId: z.string().uuid(),
  text: z.string().min(1).max(500),
  ...liveFilterDayFields,
});
export type LiveFilterParseRequest = z.infer<typeof liveFilterParseRequestSchema>;

export const liveFilterParseResponseSchema = z.object({
  filter: liveCanvasFilterSchema,
  /** Asked when the text named something the parser could not place. */
  question: z.string().optional(),
  parsedBy: z.enum(['rules', 'model', 'none']),
});
export type LiveFilterParseResponse = z.infer<typeof liveFilterParseResponseSchema>;

export const liveFilterApplyRequestSchema = z.object({
  brandId: z.string().uuid(),
  canvasId: z.string().uuid(),
  filter: liveCanvasFilterSchema,
  ...liveFilterDayFields,
});
export type LiveFilterApplyRequest = z.infer<typeof liveFilterApplyRequestSchema>;

/** A module the filter did not (fully) reach, with why, in the reader's language. */
export const liveFilterSkippedModuleSchema = z.object({
  moduleId: z.string(),
  type: z.string(),
  reason: z.string(),
  /** True when some parts applied and only the rest were skipped. */
  partial: z.boolean(),
});
export type LiveFilterSkippedModule = z.infer<typeof liveFilterSkippedModuleSchema>;

export const liveFilterApplyResponseSchema = z.object({
  filter: liveCanvasFilterSchema,
  applied: z.array(z.string()),
  skipped: z.array(liveFilterSkippedModuleSchema),
  undoToken: z.string().nullable(),
  modules: z.array(liveModuleSchema),
});
export type LiveFilterApplyResponse = z.infer<typeof liveFilterApplyResponseSchema>;

export const liveFilterUndoRequestSchema = z.object({
  brandId: z.string().uuid(),
  canvasId: z.string().uuid(),
  undoToken: z.string().min(1).max(100),
  locale: liveLocaleSchema.optional(),
});
export type LiveFilterUndoRequest = z.infer<typeof liveFilterUndoRequestSchema>;

export const liveFilterUndoResponseSchema = z.object({
  undone: z.array(z.string()),
  modules: z.array(liveModuleSchema),
});
export type LiveFilterUndoResponse = z.infer<typeof liveFilterUndoResponseSchema>;

export const liveFilterActiveResponseSchema = z.object({
  filter: liveCanvasFilterSchema.nullable(),
  undoToken: z.string().nullable(),
  appliedAt: z.string().nullable(),
});
export type LiveFilterActiveResponse = z.infer<typeof liveFilterActiveResponseSchema>;
