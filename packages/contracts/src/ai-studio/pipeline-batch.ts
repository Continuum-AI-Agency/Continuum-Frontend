import { z } from 'zod';
import { pipelineRunErrorSchema, pipelineRunStatusSchema } from './pipeline-manifest';

/**
 * A batch of pipeline runs (plan 073 step 2c): up to 100 items quoted as a whole and confirmed
 * once, each under its own idempotency key so a resubmit never buys an item twice.
 */

/** Most items one call may hold. */
export const MAX_PIPELINE_BATCH_ITEMS = 100;
/** Items reserved and put on the run queue together; the next chunk waits for this one. */
export const PIPELINE_BATCH_CHUNK_SIZE = 10;

/**
 * What a submit did with one item. `QUEUED`: a new run was reserved and queued. `RETRIED`: the
 * key's failed run was queued again (`retry_failed`). `KEY_REUSED`: the key's run had settled;
 * its receipt is returned and nothing is spent. `IN_PROGRESS`: the key's run is queued or
 * running; nothing new is spent. `REJECTED`: refused before anything was spent (see `error`).
 */
export const PIPELINE_BATCH_ITEM_OUTCOMES = [
  'QUEUED',
  'RETRIED',
  'KEY_REUSED',
  'IN_PROGRESS',
  'REJECTED',
] as const;
export const pipelineBatchItemOutcomeSchema = z.enum(PIPELINE_BATCH_ITEM_OUTCOMES);
export type PipelineBatchItemOutcome = z.infer<typeof pipelineBatchItemOutcomeSchema>;

/** One item's state as a batch status read reports it. */
export const pipelineBatchItemStatusSchema = z
  .object({
    idempotency_key: z.string().min(1).max(200),
    run_id: z.string().uuid(),
    status: pipelineRunStatusSchema,
    error: pipelineRunErrorSchema.nullable(),
  })
  .strict();
export type PipelineBatchItemStatus = z.infer<typeof pipelineBatchItemStatusSchema>;

export const pipelineBatchStatusSchema = z
  .object({
    batch_id: z.string().uuid(),
    /** Items per run status; a status with no items is left out. */
    counts: z.partialRecord(pipelineRunStatusSchema, z.number().int().positive()),
    /** No item is queued or running. */
    settled: z.boolean(),
    items: z.array(pipelineBatchItemStatusSchema).max(MAX_PIPELINE_BATCH_ITEMS),
  })
  .strict();
export type PipelineBatchStatus = z.infer<typeof pipelineBatchStatusSchema>;

/** Counts, settledness and per-item state of a batch's runs, in the order given. */
export function pipelineBatchStatus(
  batchId: string,
  items: readonly PipelineBatchItemStatus[],
): PipelineBatchStatus {
  const counts: PipelineBatchStatus['counts'] = {};
  for (const item of items) counts[item.status] = (counts[item.status] ?? 0) + 1;
  return {
    batch_id: batchId,
    counts,
    settled: items.every((item) => item.status !== 'queued' && item.status !== 'running'),
    items: [...items],
  };
}
