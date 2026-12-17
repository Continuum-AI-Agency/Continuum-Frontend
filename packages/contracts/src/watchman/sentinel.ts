import { z } from 'zod';

// Sentinel (WI-552): five deterministic ops signals over every active brand, kept in the
// `brand_profiles.ops_signals` ledger and delivered to the Control Plane as HEARD candidates.
// One open episode per brand and signal; a cleared episode is resolved, linked to the
// candidate it closes, and a later recurrence opens a fresh episode. These shapes are the
// seam between the Backend (sweep step, watchman_manage sentinel_* actions) and the
// Watchman operator page.

export const SENTINEL_SIGNAL_TYPES = [
  'onboarding_inactive',
  'meta_connect_stuck',
  'context_unanswered',
  'creative_awaiting_approval',
  'connection_broken',
] as const;
export type SentinelSignalType = (typeof SENTINEL_SIGNAL_TYPES)[number];

export const SENTINEL_EPISODE_STATUSES = ['open', 'resolved'] as const;
export type SentinelEpisodeStatus = (typeof SENTINEL_EPISODE_STATUSES)[number];

/** Why an episode closed: the condition cleared, the brand left the 30-day cohort, or went inactive. */
export const SENTINEL_RESOLVE_REASONS = ['cleared', 'aged_out', 'brand_inactive'] as const;
export type SentinelResolveReason = (typeof SENTINEL_RESOLVE_REASONS)[number];

/**
 * Where one phase (open or resolve) of an episode stands with the Control Plane.
 * pending: not sent yet. held: deliberately not sent (hold_reason says why) and re-checked each
 * run. delivered: the Control Plane accepted it. failed: refused before acceptance; retried.
 * ambiguous: the request may have been accepted (timeout, 5xx); reconciled with the same
 * idempotency key before anything else is sent. skipped: a resolve whose open was never delivered.
 */
export const SENTINEL_DELIVERY_STATES = [
  'pending',
  'held',
  'delivered',
  'failed',
  'ambiguous',
  'skipped',
] as const;
export type SentinelDeliveryState = (typeof SENTINEL_DELIVERY_STATES)[number];

export const SENTINEL_HOLD_REASONS = [
  /** Live delivery is off (the default). */
  'delivery_disabled',
  /** No Control Plane URL or token is configured. */
  'not_configured',
  /** The Control Plane cannot take the brand reference (external_ref) yet, so it cannot be attributed. */
  'awaiting_mapping',
  /** An ambiguous send that cannot be replayed safely (the server has no idempotency key). */
  'unreconcilable',
] as const;
export type SentinelHoldReason = (typeof SENTINEL_HOLD_REASONS)[number];

/** One attempt to deliver one phase. Every attempt is kept, outcome included. */
export const SENTINEL_DELIVERY_OUTCOMES = [
  'accepted',
  'rejected',
  'error',
  'timeout',
  'ambiguous',
] as const;
export type SentinelDeliveryOutcome = (typeof SENTINEL_DELIVERY_OUTCOMES)[number];

export const sentinelDeliveryReceiptSchema = z.object({
  id: z.string(),
  phase: z.enum(['open', 'resolve']),
  attempt: z.number().int(),
  /** A replay of an ambiguous attempt with the same idempotency key. */
  reconcile: z.boolean(),
  idempotency_key: z.string(),
  outcome: z.enum(SENTINEL_DELIVERY_OUTCOMES),
  candidate_id: z.string().nullable(),
  created: z.boolean().nullable(),
  mapping: z.string().nullable(),
  error: z.string().nullable(),
  started_at: z.string(),
  finished_at: z.string().nullable(),
});
export type SentinelDeliveryReceipt = z.infer<typeof sentinelDeliveryReceiptSchema>;

/** One episode of one signal on one brand: a ledger row. */
export const sentinelEpisodeSchema = z.object({
  id: z.string(),
  brand_id: z.string(),
  signal_type: z.enum(SENTINEL_SIGNAL_TYPES),
  status: z.enum(SENTINEL_EPISODE_STATUSES),
  first_seen_at: z.string(),
  detected_at: z.string(),
  resolved_at: z.string().nullable(),
  resolve_reason: z.enum(SENTINEL_RESOLVE_REASONS).nullable(),
  value: z.record(z.string(), z.unknown()),
  evidence_url: z.string(),
  open_delivery: z.enum(SENTINEL_DELIVERY_STATES),
  resolve_delivery: z.enum(SENTINEL_DELIVERY_STATES).nullable(),
  hold_reason: z.enum(SENTINEL_HOLD_REASONS).nullable(),
  cp_open_candidate_id: z.string().nullable(),
  cp_resolved_candidate_id: z.string().nullable(),
  cp_mapping: z.string().nullable(),
  previous_episode_id: z.string().nullable(),
  deliveries: z.array(sentinelDeliveryReceiptSchema),
});
export type SentinelEpisode = z.infer<typeof sentinelEpisodeSchema>;

/** Whether a signal can be measured today; when not, why (never guessed). */
export const sentinelSignalSupportSchema = z.object({
  signal_type: z.enum(SENTINEL_SIGNAL_TYPES),
  supported: z.boolean(),
  why: z.string().nullable(),
  /** The brands the signal covers: the 30-day new-brand cohort, or every active brand. */
  cohort: z.enum(['new_brands_30d', 'all_active']),
});
export type SentinelSignalSupport = z.infer<typeof sentinelSignalSupportSchema>;

/** What one evaluation would send to the Control Plane (nothing is sent). */
export const sentinelPlannedDeliverySchema = z.object({
  phase: z.enum(['open', 'resolve']),
  signal_type: z.enum(SENTINEL_SIGNAL_TYPES),
  /** The existing episode, or null for one this evaluation would open. */
  episode_id: z.string().nullable(),
  /** Whether a live run would send it now, or hold it and why. */
  would_send: z.boolean(),
  hold_reason: z.enum(SENTINEL_HOLD_REASONS).nullable(),
  statement: z.string(),
  category: z.enum(['dependency', 'request']),
  source_ref: z.string(),
  confidence: z.number(),
  idempotency_key: z.string(),
});
export type SentinelPlannedDelivery = z.infer<typeof sentinelPlannedDeliverySchema>;

/** watchman_manage action=sentinel_evaluate: a read-only run for one brand. */
export const sentinelEvaluationSchema = z.object({
  brand_id: z.string(),
  evaluated_at: z.string(),
  delivery_enabled: z.boolean(),
  signals: z.array(
    sentinelSignalSupportSchema.extend({
      scan: z.enum(['ok', 'failed', 'unsupported']),
      firing: z.boolean(),
      value: z.record(z.string(), z.unknown()).nullable(),
      /** open | still | resolve | none: what a live run would do to the ledger. */
      transition: z.enum(['open', 'still', 'resolve', 'none']),
      resolve_reason: z.enum(SENTINEL_RESOLVE_REASONS).nullable(),
    }),
  ),
  planned: z.array(sentinelPlannedDeliverySchema),
});
export type SentinelEvaluation = z.infer<typeof sentinelEvaluationSchema>;

/** watchman_manage action=sentinel_list result. */
export const sentinelEpisodeListSchema = z.object({
  brand_id: z.string(),
  delivery_enabled: z.boolean(),
  signals: z.array(sentinelSignalSupportSchema),
  episodes: z.array(sentinelEpisodeSchema),
});
export type SentinelEpisodeList = z.infer<typeof sentinelEpisodeListSchema>;

/** sentinel_list filter: open only (default), resolved only, or both. */
export const SENTINEL_LIST_FILTERS = ['open', 'resolved', 'all'] as const;
export type SentinelListFilter = (typeof SENTINEL_LIST_FILTERS)[number];
