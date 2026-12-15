import { z } from 'zod';

export const previewRunStatusSchema = z.enum(['running', 'completed', 'partial', 'failed']);
export const previewSaveStateSchema = z.enum([
  'none',
  'draft',
  'pending',
  'saving',
  'saved',
  'failed',
  'superseded',
  'unknown',
]);
export type PreviewSaveState = z.infer<typeof previewSaveStateSchema>;

// Older servers cannot distinguish an unsaved draft from a committed profile.
const saveState = previewSaveStateSchema.optional().default('unknown');
export const previewLatestSchema = z.object({
  run_id: z.string(),
  brand_id: z.string(),
  status: previewRunStatusSchema,
  prompt_version: z.number().int().nonnegative(),
  started_at: z.string(),
  completed_at: z.string().nullable().optional(),
  input_hash: z.string(),
  save_state: saveState,
});

// Clients can narrow the result with their tolerant per-section decoder.
export const previewStatusEnvelopeSchema = z.object({
  runId: z.string(),
  status: previewRunStatusSchema,
  lastSeq: z.number().int().nonnegative().nullable().optional(),
  startedAt: z.string().optional(),
  completedAt: z.string().nullable().optional(),
  result: z.record(z.string(), z.unknown()).nullable().optional(),
  error: z.object({ message: z.string() }).nullable().optional(),
  commitError: z.string().nullable().optional(),
  saveState,
});
export const previewSnapshotEnvelopeSchema = previewLatestSchema.omit({ input_hash: true }).extend({
  result: previewStatusEnvelopeSchema.shape.result,
  error: previewStatusEnvelopeSchema.shape.error,
  events: z
    .array(
      z.object({ sequence: z.number().int().positive(), event: z.record(z.string(), z.unknown()) }),
    )
    .optional(),
});
