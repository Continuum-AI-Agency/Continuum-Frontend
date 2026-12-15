// The organic-reporting/sync-status edge answer: when an account's analytics were last fetched
// from the provider, and the last sync failure still open for it. Both the /sync route (to
// validate the edge) and the metrics dashboard (for the type) read it from here, because a
// route.ts may only export Next.js route fields.

import { z } from 'zod';

export {
  organicSyncFailureSchema,
  organicSyncFailureStatusSchema,
  organicSyncStatusResponseSchema,
  type OrganicSyncFailure,
  type OrganicSyncFailureStatus,
  type OrganicSyncStatusResponse,
} from '@continuum/contracts';

export const organicSyncPlatformSchema = z.enum([
  'instagram',
  'facebook',
  'tiktok',
  'youtube',
  'linkedin',
  'x',
]);

export const organicSyncStatusRequestSchema = z.object({
  brandId: z.string().min(1),
  integrationAccountId: z.string().min(1),
  platform: organicSyncPlatformSchema,
});
export type OrganicSyncStatusRequest = z.infer<typeof organicSyncStatusRequestSchema>;

