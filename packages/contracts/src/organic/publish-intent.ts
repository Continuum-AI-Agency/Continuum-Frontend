import { z } from 'zod';
import { organicAudioSelectionSchema } from './music';
import { publishPlanSchema } from './publish-plan';
import { publishFormatSchema, publishPlatformSchema } from './publishing';

/** The facts shown in the confirmation dialog and bound by its server-issued hash. */
export const publishIntentSummarySchema = z.object({
  platform: publishPlatformSchema,
  blockers: z.array(z.object({ reason: z.string(), message: z.string() })),
  warnings: z.array(z.object({ reason: z.string(), message: z.string() })).optional(),
  format: publishFormatSchema,
  account: z.object({
    id: z.string().nullable(),
    handle: z.string().nullable().optional(),
    displayName: z.string().nullable().optional(),
    avatarUrl: z.string().nullable().optional(),
  }),
  caption: z.object({ length: z.number(), preview: z.string().nullable() }),
  media: z.object({ count: z.number(), required: z.number() }),
  audio: organicAudioSelectionSchema.nullable().optional(),
  youtube: publishPlanSchema.shape.options.shape.youtube.optional(),
});
export type PublishIntentSummary = z.infer<typeof publishIntentSummarySchema>;
export const publishIntentResponseSchema = publishIntentSummarySchema.extend({
  publishable: z.boolean(),
  intent_hash: z.string().nullable(),
  expected_updated_at: z.string().nullable().optional(),
});
export type PublishIntentResponse = z.infer<typeof publishIntentResponseSchema>;
