'use client';

// The Scale › Campaigns tab's data and actions, as plain functions.
//
// Reads go through the same `paid-media-reporting` routes the dashboard uses, with the same
// request shape and error parsing. Writes do NOT live here: a row action only BUILDS the
// operator action (`buildEntityStatusAction`); the one path to Meta is the approval gate that
// `useJainaOperatorAction` opens and a person answers.

import {
  type JainaMetaEntityStatusReadBack,
  type JainaOperatorAction,
  jainaMetaEntityStatusReadBackSchema,
} from '@continuum/contracts';
import type { useTranslations as ScaleTranslationHook } from 'next-intl';
import { z } from 'zod';
import type { OperatorActionResult } from '@/hooks/useJainaOperatorAction';
import { LocalizedUiError } from '@/i18n/errorMessages';
import { type LoadFailureCause, loadFailureCause, loadFailureWhy } from '@/lib/api/loadFailure';
import { createConversationSessionResponseSchema } from '@/lib/jaina/conversations';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

type ScaleCopy = ReturnType<typeof ScaleTranslationHook<'scale'>>;

export type EntityLevel = 'campaign' | 'adset' | 'ad';

export type ScaleEntityRow = {
  id: string;
  name: string;
  /** The configured status as read, upper-cased (ACTIVE, PAUSED, ARCHIVED, DELETED, ...). */
  status: string;
  /** Meta's delivery status, when the route returns it (e.g. CAMPAIGN_PAUSED). */
  effectiveStatus: string | null;
  /** Minor units of the account currency, as Meta sends them. */
  dailyBudget: string | null;
  lifetimeBudget: string | null;
};

export type ScaleEntityPage = {
  rows: ScaleEntityRow[];
  /** When the rows were read from Meta. Null when the route does not say (older functions). */
  fetchedAt: string | null;
};

export type ScaleScope = { brandId: string; adAccountId: string };

/** The tab's status filter: which configured statuses a campaign row is shown under. */
export type CampaignStatusBucket = 'active' | 'paused' | 'archived';

export const CAMPAIGN_STATUS_BUCKETS: readonly CampaignStatusBucket[] = [
  'active',
  'paused',
  'archived',
];

/** Archived and deleted rest together; every other configured status still delivers or can. */
export function campaignStatusBucket(status: string): CampaignStatusBucket {
  const upper = status.toUpperCase();
  if (upper === 'PAUSED' || upper === 'CAMPAIGN_PAUSED') return 'paused';
  if (upper === 'ARCHIVED' || upper === 'DELETED') return 'archived';
  return 'active';
}

export function countCampaignBuckets(
  rows: readonly Pick<ScaleEntityRow, 'status'>[],
): Record<CampaignStatusBucket, number> {
  const counts: Record<CampaignStatusBucket, number> = { active: 0, paused: 0, archived: 0 };
  for (const row of rows) counts[campaignStatusBucket(row.status)] += 1;
  return counts;
}

/**
 * What the Budget column says for a row.
 *
 * Meta keeps the budget in ONE place: on the campaign when it optimizes the budget across its
 * ad sets (CBO), otherwise on each ad set (ABO), and either daily or lifetime. A campaign read
 * with neither budget is an ABO campaign, not a campaign without money: its budget is the sum
 * of its delivering ad sets', which only the ad-set read carries.
 */
export type BudgetDisplay =
  | { kind: 'amount'; minor: number; basis: 'daily' | 'lifetime'; source: 'self' | 'adsets' }
  /** The budget lives on the ad sets and they were not read (or do not add up to one figure). */
  | { kind: 'adsets' }
  | null;

const positiveMinor = (value: string | null): number | null => {
  const minor = Number(value);
  return value && Number.isFinite(minor) && minor > 0 ? minor : null;
};

function ownBudget(row: ScaleEntityRow): BudgetDisplay {
  const daily = positiveMinor(row.dailyBudget);
  if (daily !== null) return { kind: 'amount', minor: daily, basis: 'daily', source: 'self' };
  const lifetime = positiveMinor(row.lifetimeBudget);
  if (lifetime === null) return null;
  return { kind: 'amount', minor: lifetime, basis: 'lifetime', source: 'self' };
}

/**
 * The row's budget. For a campaign without its own, `adSets` (the campaign's ad-set read, when
 * there is one) sums the ACTIVE ad sets' budgets — only when they share one basis, since a daily
 * and a lifetime figure do not add up.
 */
export function budgetDisplay(
  row: ScaleEntityRow,
  level: EntityLevel,
  adSets?: readonly ScaleEntityRow[] | null,
): BudgetDisplay {
  const own = ownBudget(row);
  if (own || level !== 'campaign') return own;
  if (!adSets) return { kind: 'adsets' };
  const budgets = adSets
    .filter((adSet) => adSet.status === 'ACTIVE')
    .flatMap((adSet) => {
      const budget = ownBudget(adSet);
      return budget?.kind === 'amount' ? [budget] : [];
    });
  const basis = budgets[0]?.basis;
  if (!basis || budgets.some((budget) => budget.basis !== basis)) return { kind: 'adsets' };
  return {
    kind: 'amount',
    minor: budgets.reduce((sum, budget) => sum + budget.minor, 0),
    basis,
    source: 'adsets',
  };
}

/**
 * Every campaign status `fetch-meta-campaigns` will list (its allow-list, `statuses.ts`): the tab
 * shows every campaign, and only the ACTIVE and PAUSED rows carry an action. Sent as a comma string
 * in both query and body; the older function ignores it (ACTIVE only).
 */
export const CAMPAIGN_STATUSES = 'ACTIVE,ARCHIVED,CAMPAIGN_PAUSED,IN_PROCESS,PAUSED,WITH_ISSUES';

export class ScaleLoadError extends Error {
  readonly errorCode?: string;
  readonly retryAfter?: number;
  /** What kind of failure the transport reported, for readers who do not get `message`. */
  readonly failure: LoadFailureCause;

  constructor(
    message: string,
    errorCode?: string,
    retryAfter?: number,
    failure: LoadFailureCause = 'unknown',
  ) {
    super(message);
    this.name = 'ScaleLoadError';
    this.errorCode = errorCode;
    this.retryAfter = retryAfter;
    this.failure = failure;
  }
}

const LOAD_FAILURE_WHY = {
  timeout: 'the_server_didn_t_answer_in_time_6d9fda3',
  offline: 'no_connection_to_the_server_b6b599e',
  server_error: 'the_service_answered_with_an_error_0727d89',
  unexpected_shape: 'the_data_came_back_in_an_unexpected_shape_3316716',
  refused: 'the_request_was_refused_c436166',
} as const satisfies Record<Exclude<LoadFailureCause, 'unknown'>, string>;

/**
 * The "why" under "Couldn't load campaigns", in the reader's language. The function writes its
 * own sentence in English, so only an English reader gets `message` word for word; anyone else
 * reads the kind of failure in their own words.
 */
export function scaleLoadFailureWhy(
  error: ScaleLoadError,
  uiTranslate: ScaleCopy,
  uiLocale: string,
): string {
  if (uiLocale === 'en') return error.message;
  return error.failure === 'unknown'
    ? uiTranslate('metaDidNotAnswer')
    : uiTranslate(LOAD_FAILURE_WHY[error.failure]);
}

/**
 * The failure as the tab may print it under "Couldn't load campaigns": the function's own
 * sentence when its body is JSON with one, else the transport's cause in words — never the
 * supabase-js constant "Edge Function returned a non-2xx status code", which is what a 500 with
 * an HTML body used to print. The raw error goes to the log.
 */
async function toLoadError(error: { message: string; context?: unknown }): Promise<ScaleLoadError> {
  const context = error.context as { json?: () => Promise<unknown> } | undefined;
  const payload = (await context?.json?.().catch(() => null)) as {
    error?: string;
    errorCode?: string;
    retryAfter?: number;
  } | null;
  console.error('[campaignsClient] paid-media-reporting read failed', error);
  const why =
    (typeof payload?.error === 'string' ? loadFailureWhy(new Error(payload.error)) : null) ??
    loadFailureWhy(error) ??
    'Meta did not answer.';
  return new ScaleLoadError(why, payload?.errorCode, payload?.retryAfter, loadFailureCause(error));
}

const budgetSchema = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((value) => (value === null || value === undefined ? null : String(value)));

const entityRowSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().nullish(),
    status: z.string().nullish(),
    effectiveStatus: z.string().nullish(),
    effective_status: z.string().nullish(),
    dailyBudget: budgetSchema,
    lifetimeBudget: budgetSchema,
  })
  .transform(
    (row): ScaleEntityRow => ({
      id: row.id,
      name: row.name?.trim() || row.id,
      status: (row.status ?? 'UNKNOWN').toUpperCase(),
      effectiveStatus: (row.effectiveStatus ?? row.effective_status ?? null)?.toUpperCase() ?? null,
      dailyBudget: row.dailyBudget,
      lifetimeBudget: row.lifetimeBudget,
    }),
  );

function toRows(value: unknown): ScaleEntityRow[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = entityRowSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

function readFetchedAt(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  for (const key of ['cachedAt', 'fetchedAt']) {
    const value = Reflect.get(data, key);
    if (typeof value === 'string' && Number.isFinite(Date.parse(value))) return value;
  }
  return null;
}

async function invokeReporting(
  route: 'campaigns' | 'adsets' | 'ads',
  query: Record<string, string>,
  body: Record<string, unknown>,
): Promise<unknown> {
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase.functions.invoke(
    `paid-media-reporting/${route}?${new URLSearchParams(query).toString()}`,
    { method: 'POST', body },
  );
  if (error) throw await toLoadError(error);
  return data;
}

type LoadOptions = { refresh?: boolean };

/** `refresh` bypasses the 12h Meta edge cache on functions that support it; older ones ignore it. */
const refreshFields = (
  refresh: boolean | undefined,
): { query: Record<string, string>; body: Record<string, unknown> } =>
  refresh ? { query: { refresh: 'true' }, body: { refresh: true } } : { query: {}, body: {} };

export async function fetchScaleCampaigns(
  scope: ScaleScope,
  options: LoadOptions = {},
): Promise<ScaleEntityPage> {
  const { brandId, adAccountId } = scope;
  const fresh = refreshFields(options.refresh);
  const data = await invokeReporting(
    'campaigns',
    { brandId, adAccountId, platform: 'meta', statuses: CAMPAIGN_STATUSES, ...fresh.query },
    { platform: 'meta', brandId, adAccountId, statuses: CAMPAIGN_STATUSES, ...fresh.body },
  );
  const campaigns = data && typeof data === 'object' ? Reflect.get(data, 'campaigns') : null;
  return { rows: toRows(campaigns), fetchedAt: readFetchedAt(data) };
}

export async function fetchScaleAdSets(
  scope: ScaleScope & { campaignId: string },
  options: LoadOptions = {},
): Promise<ScaleEntityPage> {
  const { brandId, adAccountId, campaignId } = scope;
  const fresh = refreshFields(options.refresh);
  const data = await invokeReporting(
    'adsets',
    { brandId, adAccountId, campaignId, platform: 'meta', ...fresh.query },
    { platform: 'meta', brandId, adAccountId, campaignId, ...fresh.body },
  );
  const adsets = data && typeof data === 'object' ? Reflect.get(data, 'adsets') : null;
  return { rows: toRows(adsets), fetchedAt: readFetchedAt(data) };
}

/** The dashboard's default ads request (last 7 days, daily trends), so both share one edge-cache
 *  entry instead of paying Meta twice for the same ad set. */
export async function fetchScaleAds(
  scope: ScaleScope & { adSetId: string },
  options: LoadOptions = {},
): Promise<ScaleEntityPage> {
  const { brandId, adAccountId, adSetId } = scope;
  const fresh = refreshFields(options.refresh);
  const data = await invokeReporting(
    'ads',
    {
      brandId,
      adAccountId,
      adSetId,
      platform: 'meta',
      includeTrends: 'true',
      trendResolution: 'daily',
      datePreset: 'last_7d',
      ...fresh.query,
    },
    {
      platform: 'meta',
      brandId,
      adAccountId,
      adSetId,
      includeTrends: true,
      trendResolution: 'daily',
      datePreset: 'last_7d',
      ...fresh.body,
    },
  );
  const ads = data && typeof data === 'object' ? Reflect.get(data, 'ads') : null;
  return { rows: toRows(ads), fetchedAt: readFetchedAt(data) };
}

/** One level of the tree: campaigns (no parent), a campaign's ad sets, or an ad set's ads. */
export function loadScaleEntities(
  level: EntityLevel,
  scope: ScaleScope,
  parentId: string | null,
  options: LoadOptions = {},
): Promise<ScaleEntityPage> {
  if (level === 'campaign') return fetchScaleCampaigns(scope, options);
  if (!parentId) return Promise.resolve({ rows: [], fetchedAt: null });
  return level === 'adset'
    ? fetchScaleAdSets({ ...scope, campaignId: parentId }, options)
    : fetchScaleAds({ ...scope, adSetId: parentId }, options);
}

export type ScaleEntitiesKey = readonly [
  'scale-entities',
  string,
  string,
  EntityLevel,
  string | null,
];

export const scaleEntitiesKeyPrefix = (scope: ScaleScope) =>
  ['scale-entities', scope.brandId, scope.adAccountId] as const;

export const scaleEntitiesKey = (
  level: EntityLevel,
  scope: ScaleScope,
  parentId: string | null,
): ScaleEntitiesKey => ['scale-entities', scope.brandId, scope.adAccountId, level, parentId];

export function scaleEntitiesQueryOptions(
  level: EntityLevel,
  scope: ScaleScope,
  parentId: string | null,
  options: LoadOptions = {},
) {
  return {
    queryKey: scaleEntitiesKey(level, scope, parentId),
    queryFn: () => loadScaleEntities(level, scope, parentId, options),
    staleTime: 5 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  };
}

const LEVEL_NOUN: Record<EntityLevel, string> = { campaign: 'campaign', adset: 'ad set', ad: 'ad' };

export const levelNoun = (level: EntityLevel): string => LEVEL_NOUN[level];

export const DEFAULT_PAUSE_REASON = 'Paused from Paid › Campaigns';
export const DEFAULT_UNPAUSE_REASON = 'Unpaused from Paid › Campaigns';
const REASON_MAX = 500;

/** The reason the sheet pre-fills and a blank reason falls back to, in the reader's language. */
export function defaultStatusReason(pause: boolean, uiTranslate?: ScaleCopy): string {
  if (uiTranslate) {
    return uiTranslate('entityStatusDefaultReason', { action: pause ? 'pause' : 'unpause' });
  }
  return pause ? DEFAULT_PAUSE_REASON : DEFAULT_UNPAUSE_REASON;
}

/**
 * The ONE place a row becomes an operator action. `expected_status` is the status the row was
 * READ with, so a stale row is refused by the tool rather than overwritten. Only ACTIVE rows can
 * be paused and only PAUSED rows unpaused; every other status gets no action (null).
 */
export function buildEntityStatusAction(
  row: Pick<ScaleEntityRow, 'id' | 'status'>,
  level: EntityLevel,
  reason?: string,
  uiTranslate?: ScaleCopy,
): JainaOperatorAction | null {
  const written = reason?.trim().slice(0, REASON_MAX);
  const status = row.status.toUpperCase();
  const base = { entity_id: row.id, level, dry_run: false as const };
  if (status === 'ACTIVE') {
    return {
      tool: 'pause_meta_entity',
      input: {
        ...base,
        reason: written || defaultStatusReason(true, uiTranslate),
        expected_status: 'ACTIVE',
      },
    };
  }
  if (status === 'PAUSED') {
    return {
      tool: 'activate_meta_entity',
      input: {
        ...base,
        reason: written || defaultStatusReason(false, uiTranslate),
        expected_status: 'PAUSED',
      },
    };
  }
  return null;
}

/** What the person asked, as the conversation records it: `Pause ad set "Summer Sale"`. */
export function describeEntityStatusAction(
  action: JainaOperatorAction,
  row: Pick<ScaleEntityRow, 'name'>,
  level: EntityLevel,
  uiTranslate?: ScaleCopy,
): string {
  const pause = action.tool === 'pause_meta_entity';
  if (uiTranslate) {
    return uiTranslate('entityStatusAsk', {
      action: pause ? 'pause' : 'unpause',
      level,
      name: row.name,
    });
  }
  return `${pause ? 'Pause' : 'Unpause'} ${levelNoun(level)} "${row.name}"`;
}

export type EntityStatusOutcome =
  | { kind: 'read_back'; readBack: JainaMetaEntityStatusReadBack }
  /** `message` is the tool's own words; null when it gave none. */
  | { kind: 'refused'; code: string | null; message: string | null }
  | { kind: 'unreported' };

/** Reads the tool's result honestly: Meta's read-back, the tool's refusal, or neither. */
export function readEntityStatusOutcome(result: OperatorActionResult): EntityStatusOutcome {
  if (!result.ok) return { kind: 'refused', code: null, message: result.error };
  const output =
    result.output && typeof result.output === 'object'
      ? (result.output as Record<string, unknown>)
      : {};
  const readBack = jainaMetaEntityStatusReadBackSchema.safeParse(output.read_back);
  if (readBack.success) return { kind: 'read_back', readBack: readBack.data };
  if (output.ok === false) {
    const error =
      output.error && typeof output.error === 'object'
        ? (output.error as { code?: unknown; message?: unknown })
        : {};
    return {
      kind: 'refused',
      code: typeof error.code === 'string' ? error.code : null,
      message: typeof error.message === 'string' && error.message.length > 0 ? error.message : null,
    };
  }
  return { kind: 'unreported' };
}

/**
 * Makes sure the conversation the tab's actions are recorded in exists, and returns the id the
 * server confirmed. If the Backend later owns a per-brand Operations session, only this changes.
 */
export async function ensureOperationsSession(args: {
  brandId: string;
  adAccountId: string;
  sessionId: string;
  /** When given, a failure is thrown in the reader's language. */
  uiTranslate?: ScaleCopy;
}): Promise<string> {
  const response = await fetch('/api/agents/jaina/chat/conversations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({
      context: { adAccountId: args.adAccountId, brandId: args.brandId, sessionId: args.sessionId },
    }),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    if (args.uiTranslate) {
      console.error('[campaignsClient] Jaina session failed', response.status, detail);
      throw new LocalizedUiError(args.uiTranslate('jainaSessionOpenFailed'));
    }
    throw new Error(detail || 'Could not open a Jaina session for this action.');
  }
  const parsed = createConversationSessionResponseSchema.safeParse(
    await response.json().catch(() => null),
  );
  if (!parsed.success) {
    throw args.uiTranslate
      ? new LocalizedUiError(args.uiTranslate('jainaSessionInvalid'))
      : new Error('Jaina returned an invalid session.');
  }
  return parsed.data.session_id;
}
