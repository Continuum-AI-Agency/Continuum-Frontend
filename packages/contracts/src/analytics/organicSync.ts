// Organic analytics freshness: how old a read may be, the refresh cooldown, and the sync block the
// organic-reporting edge returns. Mirrored by supabase/functions/fetch-organic-analytics/lib/sync.ts
// (edge code cannot import this package); keep the constants equal.
import { z } from 'zod';

/** Organic analytics older than this refresh on the next read (owner: organic every 3 h). */
export const ORGANIC_ANALYTICS_MAX_AGE_HOURS = 3;
/** One user-forced refresh per cached view per this many seconds. */
export const ORGANIC_REFRESH_COOLDOWN_SECONDS = 300;
/** The posts page every reader asks for (app feed, MCP top_posts, warm). */
export const ORGANIC_POSTS_READ_LIMIT = 25;

export const organicSyncFailureStatusSchema = z.enum([
  'reconnect_needed',
  'permission_missing',
  'rate_limited',
  'provider_error',
  'timeout',
  'network_error',
]);
export type OrganicSyncFailureStatus = z.infer<typeof organicSyncFailureStatusSchema>;

export const organicSyncFailureSourceSchema = z.enum(['cron', 'warm_now', 'read', 'refresh']);
export type OrganicSyncFailureSource = z.infer<typeof organicSyncFailureSourceSchema>;

export const organicSyncFailureSchema = z.object({
  platform: z.string(),
  integrationAccountId: z.string(),
  status: organicSyncFailureStatusSchema,
  errorCode: z.string().nullable(),
  message: z.string().nullable(),
  source: organicSyncFailureSourceSchema,
  occurredAt: z.string(),
});
export type OrganicSyncFailure = z.infer<typeof organicSyncFailureSchema>;

/** The `sync` block organic-reporting/analytics adds to every answer. */
export const organicSyncStatusSchema = z.object({
  lastSyncedAt: z.string().nullable(),
  refreshed: z.boolean(),
  refreshThrottled: z.boolean(),
  retryAfterSeconds: z.number().nullable(),
  lastFailure: organicSyncFailureSchema.nullable(),
});
export type OrganicSyncStatus = z.infer<typeof organicSyncStatusSchema>;

/** organic-reporting/sync-status answer (the app header's "Last synced" + failure pill). */
export const organicSyncStatusResponseSchema = z.object({
  integrationAccountId: z.string(),
  platform: z.string(),
  lastSyncedAt: z.string().nullable(),
  refreshCooldownSeconds: z.number(),
  lastFailure: organicSyncFailureSchema.nullable(),
});
export type OrganicSyncStatusResponse = z.infer<typeof organicSyncStatusResponseSchema>;

export function organicFailureNeedsReconnect(
  failure: Pick<OrganicSyncFailure, 'status'> | null,
): boolean {
  return failure?.status === 'reconnect_needed' || failure?.status === 'permission_missing';
}
