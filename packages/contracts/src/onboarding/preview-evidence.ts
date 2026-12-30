import { z } from 'zod';
import { httpUrlSchema } from './_shared';

/**
 * What an onboarding preview has learned about a business and where each fact came from.
 * The preview stream sends it as whole snapshots, long before the full report is ready, and
 * the last snapshot is the run's checkpoint: a refresh or another device reads it back.
 */

export const onboardingEvidenceSourceKindSchema = z.enum([
  'website',
  'instagram',
  'facebook',
  'documents',
  'description',
]);
export type OnboardingEvidenceSourceKind = z.infer<typeof onboardingEvidenceSourceKindSchema>;

/** Why a source could not be used. A code, so each surface words it in the customer's language. */
export const onboardingSourceUnavailableReasonSchema = z.enum([
  'not_found',
  'not_business',
  'rate_limited',
  'timed_out',
  'no_content',
  'unreadable',
]);
export type OnboardingSourceUnavailableReason = z.infer<
  typeof onboardingSourceUnavailableReasonSchema
>;

/** One source and how far reading it got. `id` is stable for the whole run. */
export const onboardingSourceStatusSchema = z.discriminatedUnion('status', [
  z.object({
    id: z.string().min(1),
    kind: onboardingEvidenceSourceKindSchema,
    url: httpUrlSchema.nullable(),
    status: z.literal('reading'),
  }),
  z.object({
    id: z.string().min(1),
    kind: onboardingEvidenceSourceKindSchema,
    url: httpUrlSchema.nullable(),
    status: z.literal('ready'),
  }),
  z.object({
    id: z.string().min(1),
    kind: onboardingEvidenceSourceKindSchema,
    url: httpUrlSchema.nullable(),
    status: z.literal('unavailable'),
    reason: onboardingSourceUnavailableReasonSchema,
  }),
]);
export type OnboardingSourceStatus = z.infer<typeof onboardingSourceStatusSchema>;

/**
 * - `confirmed`: the customer told us. Never replaced by anything we read.
 * - `observed`: a source says so, in the words kept in `quote`.
 * - `inferred`: our reading of the sources. A suggestion, to be shown as one.
 */
export const onboardingEvidenceBasisSchema = z.enum(['confirmed', 'observed', 'inferred']);
export type OnboardingEvidenceBasis = z.infer<typeof onboardingEvidenceBasisSchema>;

export const onboardingEvidenceFieldSchema = z.enum([
  'name',
  'summary',
  'offering',
  'audience',
  'location',
  'language',
  'website',
  'logo',
  'color',
  'typeface',
  'competitor',
]);
export type OnboardingEvidenceField = z.infer<typeof onboardingEvidenceFieldSchema>;

export const onboardingEvidenceFactSchema = z.object({
  /** Stable for the same field and value, so a list can keep its rows across snapshots. */
  id: z.string().min(1),
  field: onboardingEvidenceFieldSchema,
  value: z.string().min(1).max(2048),
  basis: onboardingEvidenceBasisSchema,
  /** Ids from the run's sources, or `ONBOARDING_CUSTOMER_SOURCE_ID` for the customer's words. */
  source_ids: z.array(z.string().min(1)).min(1).max(5),
  /** The source's own words behind the value; null when the value itself is what was read. */
  quote: z.string().min(1).max(600).nullable(),
});
export type OnboardingEvidenceFact = z.infer<typeof onboardingEvidenceFactSchema>;

export const onboardingIdentityCandidateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  url: httpUrlSchema.nullable(),
  image_url: httpUrlSchema.nullable(),
  source_id: z.string().min(1),
});
export type OnboardingIdentityCandidate = z.infer<typeof onboardingIdentityCandidateSchema>;

/**
 * Who the business is. `ambiguous` means the sources name different businesses: the customer
 * picks one, nothing is assigned for them.
 */
export const onboardingIdentitySchema = z.object({
  status: z.enum(['resolved', 'ambiguous', 'unknown']),
  candidates: z.array(onboardingIdentityCandidateSchema).max(5),
});
export type OnboardingIdentity = z.infer<typeof onboardingIdentitySchema>;

/** A whole snapshot. A higher `revision` replaces the one before it; never merge two. */
export const onboardingEvidenceSchema = z.object({
  revision: z.number().int().positive(),
  /**
   * There is something here the customer did not type themselves, enough to confirm, correct
   * or act on. False means "still reading", never "done".
   */
  usable: z.boolean(),
  identity: onboardingIdentitySchema,
  facts: z.array(onboardingEvidenceFactSchema).max(60),
});
export type OnboardingEvidence = z.infer<typeof onboardingEvidenceSchema>;

/**
 * Why a run ended without a report on purpose. A stopped run is stored as `failed` with this
 * code in `error.message`, so readers that only know `failed` still end cleanly.
 */
export const onboardingPreviewStopReasonSchema = z.enum(['cancelled', 'superseded']);
export type OnboardingPreviewStopReason = z.infer<typeof onboardingPreviewStopReasonSchema>;

/** The source id of everything the customer typed. */
export const ONBOARDING_CUSTOMER_SOURCE_ID = 'customer';

const previewSequenceSchema = z.number().int().positive();

export const onboardingSourceEventSchema = z.object({
  kind: z.literal('source'),
  source: onboardingSourceStatusSchema,
  seq: previewSequenceSchema.optional(),
});
export type OnboardingSourceEvent = z.infer<typeof onboardingSourceEventSchema>;

export const onboardingEvidenceEventSchema = z.object({
  kind: z.literal('evidence'),
  evidence: onboardingEvidenceSchema,
  seq: previewSequenceSchema.optional(),
});
export type OnboardingEvidenceEvent = z.infer<typeof onboardingEvidenceEventSchema>;

/**
 * The last frame of a run that was cancelled or replaced by a newer one. It is read from the
 * run itself, not from its events, so it has no sequence and every attach to that run ends with it.
 */
export const onboardingStoppedEventSchema = z.object({
  kind: z.literal('stopped'),
  reason: onboardingPreviewStopReasonSchema,
});
export type OnboardingStoppedEvent = z.infer<typeof onboardingStoppedEventSchema>;

/**
 * What a client can draw at once for a run it has no events for. The report's sections are not
 * here: they come from replaying the stream from the start. `last_seq` is the highest stored
 * sequence, so a client that has seen it is up to date.
 */
export const onboardingPreviewCheckpointSchema = z.object({
  last_seq: z.number().int().nonnegative(),
  sources: z.array(onboardingSourceStatusSchema),
  evidence: onboardingEvidenceSchema.nullable(),
  stop_reason: onboardingPreviewStopReasonSchema.nullable(),
});
export type OnboardingPreviewCheckpoint = z.infer<typeof onboardingPreviewCheckpointSchema>;

/** Answer of POST /onboarding/brand-profiles/preview/:runId/cancel. */
export const onboardingPreviewCancelResponseSchema = z.object({
  run_id: z.string().min(1),
  status: z.enum(['running', 'completed', 'partial', 'failed']),
  /** False when the run had already ended, so there was nothing to stop. */
  cancelled: z.boolean(),
});
export type OnboardingPreviewCancelResponse = z.infer<typeof onboardingPreviewCancelResponseSchema>;
