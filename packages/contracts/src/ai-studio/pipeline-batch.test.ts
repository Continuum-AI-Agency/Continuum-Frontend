import { describe, expect, it } from 'bun:test';
import { pipelineBatchStatus, pipelineBatchStatusSchema } from './pipeline-batch';

const BATCH = '11111111-1111-4111-8111-111111111111';
const item = (index: number, status: 'queued' | 'completed' | 'failed') => ({
  idempotency_key: `k:${index}`,
  run_id: `00000000-0000-4000-8000-00000000000${index}`,
  status,
  error:
    status === 'failed'
      ? { code: 'execution_failed' as const, message: 'Provider timed out.', retryable: true }
      : null,
});

describe('pipelineBatchStatus', () => {
  it('counts items per status and is unsettled while any item is queued or running', () => {
    const status = pipelineBatchStatus(BATCH, [
      item(1, 'completed'),
      item(2, 'failed'),
      item(3, 'queued'),
    ]);

    expect(pipelineBatchStatusSchema.parse(status)).toEqual(status);
    expect(status.counts).toEqual({ completed: 1, failed: 1, queued: 1 });
    expect(status.settled).toBe(false);
  });

  it('is settled once every item has a terminal status', () => {
    const status = pipelineBatchStatus(BATCH, [item(1, 'completed'), item(2, 'failed')]);

    expect(status.settled).toBe(true);
  });
});
