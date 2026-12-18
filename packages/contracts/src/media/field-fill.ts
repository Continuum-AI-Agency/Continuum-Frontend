// AI prompt fill: a custom field that carries an `aiPrompt` has its value filled by the server
// from the asset's media — on every new upload (when `aiAutofill`) and on request through the
// library-creative-operations `fill_asset_fields` action. Each fill is one job in
// media.field_fill_jobs; callers poll `list_field_fill_jobs` (or read the values' realtime).
//
// Spend is bounded per brand twice: a daily cap on model calls (reserved when a worker claims a
// job, so concurrent workers cannot overshoot) and the brand's studio allowance.

import { z } from 'zod';
import {
  type CustomField,
  type CustomFieldValue,
  customFieldChoiceOptions,
  DEFAULT_RATING_MAX,
  MAX_CUSTOM_FIELD_LONG_TEXT_LENGTH,
  MAX_CUSTOM_FIELD_TEXT_LENGTH,
  MAX_CUSTOM_FIELD_URL_LENGTH,
  ratingOptionsSchema,
} from './custom-fields';

/** Model calls a brand may spend on field fill per UTC day unless ops set another limit. */
export const DEFAULT_FIELD_FILL_DAILY_LIMIT = 500;
/** Assets one fill request may name; Aulë pages a larger selection. */
export const MAX_FILL_ASSETS_PER_REQUEST = 50;
/** Assets one job-status read may name (the Library's bulk limit). */
export const MAX_FILL_STATUS_ASSETS = 250;
/** Fields one fill request may name. */
export const MAX_FILL_FIELDS_PER_REQUEST = 100;

export const fieldFillJobStateSchema = z.enum([
  'queued',
  'leased',
  'completed',
  'skipped',
  'failed',
]);
export type FieldFillJobState = z.infer<typeof fieldFillJobStateSchema>;

export const fieldFillTriggerSchema = z.enum(['upload', 'request']);
export type FieldFillTrigger = z.infer<typeof fieldFillTriggerSchema>;

/**
 * Why a job wrote nothing, on the job's `errorCode` (and on a request's `skipped[]` for the first
 * two). `budget_deferred` marks a queued job waiting for the next UTC day's budget.
 */
export const FIELD_FILL_REASONS = [
  // A person set this value; only `overwrite: true` replaces it.
  'person_value',
  // A job for this asset and field is already waiting or running.
  'already_queued',
  // The model could not tell from the media, so nothing was guessed.
  'no_answer',
  // Neither an image, a video with stills, nor a transcript to read.
  'unsupported_media',
  // The field lost its prompt (or became a people field) before the job ran.
  'field_not_fillable',
  // The asset was deleted before the job ran.
  'asset_deleted',
  // The brand's studio allowance refused the call.
  'no_allowance',
  // Over today's cap: waits for the next UTC day.
  'budget_deferred',
  // The model's answer did not fit the field.
  'invalid_model_value',
  // The fill failed after every attempt.
  'fill_error',
] as const;
export const fieldFillReasonSchema = z.enum(FIELD_FILL_REASONS);
export type FieldFillReason = z.infer<typeof fieldFillReasonSchema>;

export const fieldFillBudgetSchema = z
  .object({
    dailyLimit: z.number().int().nonnegative(),
    usedToday: z.number().int().nonnegative(),
    remainingToday: z.number().int().nonnegative(),
  })
  .strict();
export type FieldFillBudget = z.infer<typeof fieldFillBudgetSchema>;

export const fieldFillJobSchema = z
  .object({
    jobId: z.string().uuid(),
    assetId: z.string().uuid(),
    fieldId: z.string().uuid(),
    trigger: fieldFillTriggerSchema,
    state: fieldFillJobStateSchema,
    errorCode: fieldFillReasonSchema.nullable(),
    // A sentence for a person, never a provider's raw error.
    errorMessage: z.string().nullable(),
    attempts: z.number().int().nonnegative(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();
export type FieldFillJob = z.infer<typeof fieldFillJobSchema>;

const uuidList = (max: number) =>
  z
    .array(z.string().uuid())
    .min(1)
    .max(max)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'Each id once' });

export const fillAssetFieldsRequestSchema = z
  .object({
    action: z.literal('fill_asset_fields'),
    brandId: z.string().uuid(),
    assetIds: uuidList(MAX_FILL_ASSETS_PER_REQUEST),
    // Absent: every field of the brand that carries a prompt.
    fieldIds: uuidList(MAX_FILL_FIELDS_PER_REQUEST).optional(),
    // Replace values a person set. Off by default: an AI fill never silently overwrites a person.
    overwrite: z.boolean().optional(),
    idempotencyKey: z.string().min(1).max(200).optional(),
  })
  .strict();
export type FillAssetFieldsRequest = z.infer<typeof fillAssetFieldsRequestSchema>;

export const fieldFillSkipSchema = z
  .object({
    assetId: z.string().uuid(),
    fieldId: z.string().uuid(),
    reason: z.enum(['person_value', 'already_queued']),
  })
  .strict();
export type FieldFillSkip = z.infer<typeof fieldFillSkipSchema>;

export const fillAssetFieldsResponseSchema = z
  .object({
    jobs: z.array(fieldFillJobSchema),
    skipped: z.array(fieldFillSkipSchema),
    budget: fieldFillBudgetSchema,
  })
  .strict();
export type FillAssetFieldsResponse = z.infer<typeof fillAssetFieldsResponseSchema>;

export const listFieldFillJobsRequestSchema = z
  .object({
    action: z.literal('list_field_fill_jobs'),
    brandId: z.string().uuid(),
    assetIds: uuidList(MAX_FILL_STATUS_ASSETS),
  })
  .strict();
export type ListFieldFillJobsRequest = z.infer<typeof listFieldFillJobsRequestSchema>;

export const listFieldFillJobsResponseSchema = z
  .object({
    // The latest job per asset and field.
    jobs: z.array(fieldFillJobSchema),
    budget: fieldFillBudgetSchema,
  })
  .strict();
export type ListFieldFillJobsResponse = z.infer<typeof listFieldFillJobsResponseSchema>;

/** The field facts the model's answer schema is built from. */
export type FillableField = Pick<CustomField, 'type' | 'options'>;

function answerValueSchemaFor(field: FillableField): z.ZodType<CustomFieldValue> | null {
  const optionIds = customFieldChoiceOptions(field).map((option) => option.id);
  switch (field.type) {
    case 'single_select':
    case 'status':
      return optionIds.length > 0 ? z.enum(optionIds as [string, ...string[]]) : null;
    case 'multi_select':
      return optionIds.length > 0 ? z.array(z.enum(optionIds as [string, ...string[]])) : null;
    case 'text':
      return z.string().min(1).max(MAX_CUSTOM_FIELD_TEXT_LENGTH);
    case 'long_text':
      return z.string().min(1).max(MAX_CUSTOM_FIELD_LONG_TEXT_LENGTH);
    case 'date':
      return z.string().date().describe('An ISO date, YYYY-MM-DD.');
    case 'number':
      return z.number();
    case 'checkbox':
      return z.boolean();
    case 'rating': {
      const rating = ratingOptionsSchema.safeParse(field.options);
      const max = rating.success ? (rating.data.max ?? DEFAULT_RATING_MAX) : DEFAULT_RATING_MAX;
      return z.number().int().min(1).max(max);
    }
    case 'url':
      return z
        .string()
        .max(MAX_CUSTOM_FIELD_URL_LENGTH)
        .regex(/^https?:\/\/\S+$/i);
    case 'user':
    case 'user_multi':
      return null;
  }
}

/**
 * The schema the model answers in for one field: `{ value, reason }`, where `value` is the
 * field's own shape (option ids for a select, never a label or a new option) or null when the
 * media does not show it. Null for a field no model may fill (people fields, a select with no
 * options).
 */
export function fieldFillAnswerSchemaFor(field: FillableField) {
  const value = answerValueSchemaFor(field);
  if (!value) return null;
  return z
    .object({
      value: value
        .nullable()
        .describe('The value for this field, or null when the media does not show it.'),
      reason: z.string().max(500).describe('One short sentence: what in the media shows it.'),
    })
    .strict();
}
export type FieldFillAnswer = { value: CustomFieldValue; reason: string };
