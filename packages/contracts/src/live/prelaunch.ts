// Continuum Live — "Revisión antes de lanzar" (F16). The checklist that runs before a campaign or
// a post is approved: brand voice and banned words, account naming, budget against the month's
// pace, the piece's format and measures, accessibility, hashtags. Each check is green, yellow or
// red with its reason; a red blocks the approve button until it is fixed or an exception note is
// left. Shared by the Backend (POST /api/live/prelaunch) and the Frontend checklist. Byte-identical
// in both contracts copies.
import { z } from 'zod';
import type { ExecutableFormData } from './archetypes';
import { liveLocalizedSchema } from './catalog';

export const LIVE_PRELAUNCH_PATH = '/api/live/prelaunch';

/** An exception note shorter than this is a click, not a reason. */
export const PRELAUNCH_EXCEPTION_MIN_LENGTH = 10;
export const PRELAUNCH_EXCEPTION_MAX_LENGTH = 1000;

export const PRELAUNCH_CHECK_KEYS = [
  'voice',
  'naming',
  'pacing',
  'format',
  'accessibility',
  'hashtags',
] as const;
export const prelaunchCheckKeySchema = z.enum(PRELAUNCH_CHECK_KEYS);
export type PrelaunchCheckKey = z.infer<typeof prelaunchCheckKeySchema>;

/** `skipped` is a check that could not run (its input is absent or its read failed): never green. */
export const prelaunchStatusSchema = z.enum(['green', 'yellow', 'red', 'skipped']);
export type PrelaunchStatus = z.infer<typeof prelaunchStatusSchema>;

// ── The target: the write being approved ─────────────────────────────────────────────────────

export const prelaunchMediaSchema = z.object({
  kind: z.enum(['image', 'video']),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  /** Where the piece lives; a piece with no source cannot be sent. */
  url: z.string().max(2000).optional(),
  /** The alternative text written for this piece, when there is one. */
  alt: z.string().max(1000).optional(),
});
export type PrelaunchMedia = z.infer<typeof prelaunchMediaSchema>;

export const prelaunchBudgetSchema = z.object({
  amount: z.number().positive(),
  type: z.enum(['daily', 'lifetime']),
  /** The budget the entity runs on today; absent for a create. */
  currentAmount: z.number().nonnegative().optional(),
  /** A lifetime budget is spread over its flight (ISO dates). */
  flightStart: z.string().optional(),
  flightEnd: z.string().optional(),
});
export type PrelaunchBudget = z.infer<typeof prelaunchBudgetSchema>;

/** A proposed paid write: a campaign / ad set / ad create, a budget change or a copy edit, with its fields. */
export const prelaunchPaidTargetSchema = z.object({
  kind: z.literal('paid'),
  level: z.enum(['campaign', 'adset', 'ad']),
  /** `edit` changes what an existing entity says (its copy) without touching its budget. */
  intent: z.enum(['create', 'budget_change', 'edit']),
  /** The name the entity will carry. */
  name: z.string().min(1).max(500).optional(),
  /** Meta ad account (`act_…`); defaults to the account the brand's Optimizer reads. */
  adAccountId: z.string().min(1).optional(),
  /** The existing campaign a budget change touches, for its own pacing read. */
  campaignId: z.string().min(1).optional(),
  /** Every text the audience will read (primary text, headline, description). */
  copy: z.array(z.string().min(1).max(5000)).max(20).optional(),
  budget: prelaunchBudgetSchema.optional(),
  media: z.array(prelaunchMediaSchema).max(10).optional(),
});
export type PrelaunchPaidTarget = z.infer<typeof prelaunchPaidTargetSchema>;

/**
 * An organic draft: by id (the real draft is read, and it names its own platform) or inline
 * (caption, media, hashtags — which need the platform to be judged against).
 */
export const prelaunchOrganicTargetSchema = z.object({
  kind: z.literal('organic'),
  platform: z.enum(['instagram', 'facebook', 'linkedin', 'tiktok', 'youtube', 'x']).optional(),
  format: z.enum(['POST', 'REEL', 'CAROUSEL', 'STORY']).optional(),
  draftId: z.string().uuid().optional(),
  caption: z.string().max(10000).optional(),
  hashtags: z.array(z.string().min(1).max(200)).max(100).optional(),
  media: z.array(prelaunchMediaSchema).max(40).optional(),
});
export type PrelaunchOrganicTarget = z.infer<typeof prelaunchOrganicTargetSchema>;

export const prelaunchTargetSchema = z.discriminatedUnion('kind', [
  prelaunchPaidTargetSchema,
  prelaunchOrganicTargetSchema,
]);
export type PrelaunchTarget = z.infer<typeof prelaunchTargetSchema>;

// ── The checks ───────────────────────────────────────────────────────────────────────────────

export const prelaunchEvidenceSchema = z.object({
  label: liveLocalizedSchema,
  value: z.string(),
});
export type PrelaunchEvidence = z.infer<typeof prelaunchEvidenceSchema>;

export const prelaunchSourceSchema = z.object({
  /** The MCP tool (or contract rule) whose answer the verdict rests on. */
  tool: z.string().min(1),
  action: z.string().optional(),
});
export type PrelaunchSource = z.infer<typeof prelaunchSourceSchema>;

export const prelaunchCheckSchema = z.object({
  key: prelaunchCheckKeySchema,
  status: prelaunchStatusSchema,
  reason: liveLocalizedSchema,
  source: prelaunchSourceSchema,
  evidence: z.array(prelaunchEvidenceSchema).max(12).optional(),
});
export type PrelaunchCheck = z.infer<typeof prelaunchCheckSchema>;

// ── Request and result ───────────────────────────────────────────────────────────────────────

/** The note that lets a red through. One note covers the reds the checklist shows when it is written. */
export const prelaunchExceptionSchema = z.object({
  note: z.string().trim().min(PRELAUNCH_EXCEPTION_MIN_LENGTH).max(PRELAUNCH_EXCEPTION_MAX_LENGTH),
});
export type PrelaunchException = z.infer<typeof prelaunchExceptionSchema>;

export const prelaunchRequestSchema = z.object({
  brandId: z.string().uuid(),
  target: prelaunchTargetSchema,
  exception: prelaunchExceptionSchema.optional(),
});
export type PrelaunchRequest = z.infer<typeof prelaunchRequestSchema>;

export const prelaunchCountsSchema = z.object({
  green: z.number().int().nonnegative(),
  yellow: z.number().int().nonnegative(),
  red: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
});
export type PrelaunchCounts = z.infer<typeof prelaunchCountsSchema>;

/** The exception that was accepted: what the receipt keeps next to the approval. */
export const prelaunchAcceptedExceptionSchema = z.object({
  note: z.string(),
  redKeys: z.array(prelaunchCheckKeySchema).min(1),
});
export type PrelaunchAcceptedException = z.infer<typeof prelaunchAcceptedExceptionSchema>;

export const prelaunchResultSchema = z.object({
  brandId: z.string().uuid(),
  /** Digest of the target that was reviewed: an approval can prove it approved this one. */
  targetHash: z.string().min(1),
  ranAt: z.string(),
  checks: z.array(prelaunchCheckSchema).min(1),
  counts: prelaunchCountsSchema,
  /** The keys of the checks that are red, whether or not an exception covers them. */
  redKeys: z.array(prelaunchCheckKeySchema),
  /** True while a red stands and no exception note covers it: the approve button stays off. */
  blocked: z.boolean(),
  exception: prelaunchAcceptedExceptionSchema.nullable(),
});
export type PrelaunchResult = z.infer<typeof prelaunchResultSchema>;

// ── The rule the button obeys (same function on both sides) ──────────────────────────────────

export function prelaunchCounts(
  checks: readonly Pick<PrelaunchCheck, 'status'>[],
): PrelaunchCounts {
  const counts: PrelaunchCounts = { green: 0, yellow: 0, red: 0, skipped: 0 };
  for (const check of checks) counts[check.status] += 1;
  return counts;
}

export function prelaunchRedKeys(checks: readonly PrelaunchCheck[]): PrelaunchCheckKey[] {
  return checks.filter((check) => check.status === 'red').map((check) => check.key);
}

/** A note counts when it says something: trimmed length within the contract's bounds. */
export function isPrelaunchExceptionNote(note: string | null | undefined): note is string {
  return prelaunchExceptionSchema.safeParse({ note }).success;
}

/**
 * Reds block the approve button until they are resolved (a re-run with no red left) or an
 * exception note is left. Yellow and skipped never block.
 */
export function prelaunchBlocked(
  checks: readonly PrelaunchCheck[],
  exceptionNote?: string | null,
): boolean {
  if (prelaunchRedKeys(checks).length === 0) return false;
  return !isPrelaunchExceptionNote(exceptionNote);
}

// ── Which write an executable form is about to confirm (same function on both sides) ──────────
//
// The form holds strings keyed by the tool's own places (`campaign.name`, `changes.daily_budget`).
// This reads them into the target the review judges, for the executable types whose confirm
// creates or changes something the audience will see or spend; any other type (pause, audiences,
// rules…) is null, because there is nothing for this review to judge — never an empty "all green".
// The Frontend runs it on the values being edited; the Backend on the values the preview bound.

type PrelaunchFormValues = Record<string, string | null | undefined>;

const formText = (values: PrelaunchFormValues, key: string): string | undefined => {
  const value = values[key]?.trim();
  return value ? value : undefined;
};

const formAmount = (raw: string | null | undefined): number | undefined => {
  if (raw === null || raw === undefined || raw.trim() === '') return undefined;
  const value = Number(raw.replace(/,/g, ''));
  return Number.isFinite(value) && value > 0 ? value : undefined;
};

const formDailyBudget = (
  values: PrelaunchFormValues,
  key: string,
  current?: string | null,
): PrelaunchBudget | undefined => {
  const next = formAmount(values[key]);
  if (next === undefined) return undefined;
  const before = formAmount(current);
  return {
    amount: next,
    type: 'daily',
    ...(before === undefined ? {} : { currentAmount: before }),
  };
};

const formCopies = (values: PrelaunchFormValues, keys: readonly string[]): string[] | undefined => {
  const found = keys.flatMap((key) => formText(values, key) ?? []);
  return found.length > 0 ? found : undefined;
};

/** What the field held before the person edited it. */
const formBefore = (data: ExecutableFormData, key: string): string | null | undefined => {
  const field = data.fields.find((f) => f.key === key);
  return field ? (field.current !== undefined ? field.current : field.value) : undefined;
};

const PRELAUNCH_ENTITY_LEVELS = ['campaign', 'adset', 'ad'] as const;

export function prelaunchTargetFromForm(
  type: string,
  data: ExecutableFormData,
  values: PrelaunchFormValues,
): PrelaunchTarget | null {
  const adAccountId = formText(values, 'ad_account_id');
  switch (type) {
    case 'paid-campaign-draft': {
      const budget = formDailyBudget(values, 'campaign.daily_budget');
      return {
        kind: 'paid',
        level: 'campaign',
        intent: 'create',
        name: formText(values, 'campaign.name'),
        ...(adAccountId ? { adAccountId } : {}),
        ...(budget ? { budget } : {}),
      };
    }
    case 'paid-adset-draft': {
      const budget = formDailyBudget(values, 'adset.daily_budget');
      const campaignId = formText(values, 'campaign_id');
      return {
        kind: 'paid',
        level: 'adset',
        intent: 'create',
        name: formText(values, 'adset.name'),
        ...(adAccountId ? { adAccountId } : {}),
        ...(campaignId ? { campaignId } : {}),
        ...(budget ? { budget } : {}),
      };
    }
    case 'paid-ad-draft': {
      const copy = formCopies(values, ['ad.primary_text', 'ad.headline']);
      return {
        kind: 'paid',
        level: 'ad',
        intent: 'create',
        name: formText(values, 'ad.name'),
        ...(adAccountId ? { adAccountId } : {}),
        ...(copy ? { copy } : {}),
      };
    }
    case 'paid-ad-copy': {
      const copy = formCopies(values, ['changes.primary_text', 'changes.headline']);
      return copy ? { kind: 'paid', level: 'ad', intent: 'edit', copy } : null;
    }
    case 'paid-entity-budget': {
      const level = PRELAUNCH_ENTITY_LEVELS.find((l) => l === formText(values, 'entity_type'));
      const budget = formDailyBudget(
        values,
        'changes.daily_budget',
        formBefore(data, 'changes.daily_budget'),
      );
      const entityId = formText(values, 'entity_id');
      if (!level || !budget) return null;
      return {
        kind: 'paid',
        level,
        intent: 'budget_change',
        ...(adAccountId ? { adAccountId } : {}),
        ...(level === 'campaign' && entityId ? { campaignId: entityId } : {}),
        budget,
      };
    }
    case 'approve-draft':
    case 'publish-now': {
      const draftId = formText(values, 'draftId');
      return draftId ? { kind: 'organic', draftId } : null;
    }
    default:
      return null;
  }
}

/** The values an executable form's preview bound: each field as the preview left it. */
export function prelaunchValuesOfForm(data: ExecutableFormData): PrelaunchFormValues {
  return Object.fromEntries(data.fields.map((field) => [field.key, field.value]));
}
