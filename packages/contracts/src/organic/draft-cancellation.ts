import { z } from 'zod';

export const unscheduleDraftGroupResponseSchema = z.object({
  results: z.array(
    z.object({
      draftId: z.string().min(1),
      platform: z.string().nullable(),
      accountId: z.string().nullable(),
      outcome: z.enum(['cancelled', 'already_unscheduled', 'publishing', 'published', 'failed']),
    }),
  ),
});

export type UnscheduleDraftGroupResponse = z.infer<typeof unscheduleDraftGroupResponseSchema>;
