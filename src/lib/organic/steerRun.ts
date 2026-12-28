import { organicSteerResponseSchema, RUN_NOT_STEERABLE } from '@continuum/contracts';
import { ApiError } from '@/lib/api/errors';
import { request } from '@/lib/api/http';

/** The longest message a running turn takes; a longer one waits for a turn of its own. */
export const MAX_STEER_LENGTH = 8000;

/**
 * Hands a message to the turn that is working. Resolves with the stored message's id, or null
 * when the turn no longer reads: nothing was saved, so the caller sends it as an ordinary turn.
 */
export async function steerRun(runId: string, text: string): Promise<string | null> {
  try {
    const raw = await request({
      path: `/api/organic/agent/runs/${encodeURIComponent(runId)}/steer`,
      method: 'POST',
      body: { text },
    });
    return organicSteerResponseSchema.parse(raw).messageId;
  } catch (error) {
    const over =
      error instanceof ApiError &&
      (error.status === 404 || (error.status === 409 && error.message === RUN_NOT_STEERABLE));
    if (over) return null;
    throw error;
  }
}
