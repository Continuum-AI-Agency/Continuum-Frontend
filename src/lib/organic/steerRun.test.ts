import { afterAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import { RUN_NOT_STEERABLE } from '@continuum/contracts';
import { ApiError } from '@/lib/api/errors';

const requestMock = mock(async (_options: Record<string, unknown>): Promise<unknown> => ({}));
mock.module('@/lib/api/http', () => ({ request: requestMock, http: { request: requestMock } }));
const { steerRun } = await import('./steerRun');

afterAll(() => mock.restore());
beforeEach(() => requestMock.mockReset());

describe('steerRun', () => {
  it('hands the text to the run and returns the stored message', async () => {
    const messageId = '11111111-1111-4111-8111-111111111111';
    requestMock.mockResolvedValueOnce({ runId: 'run/1', messageId });
    expect(await steerRun('run/1', 'Make it blue')).toBe(messageId);
    expect(requestMock.mock.calls[0]?.[0]).toEqual({
      path: '/api/organic/agent/runs/run%2F1/steer',
      method: 'POST',
      body: { text: 'Make it blue' },
    });
  });

  it.each([
    ['the run is gone', new ApiError('not found', 404)],
    ['the turn no longer reads', new ApiError(RUN_NOT_STEERABLE, 409)],
  ])('answers null when %s, so the message is sent as a turn', async (_why, error) => {
    requestMock.mockRejectedValueOnce(error);
    expect(await steerRun('run', 'hi')).toBeNull();
  });

  it.each([
    new ApiError('other conflict', 409),
    new ApiError('busy', 503),
  ])('throws any other failure: the message may or may not have arrived', async (error) => {
    requestMock.mockRejectedValueOnce(error);
    await expect(steerRun('run', 'hi')).rejects.toBe(error);
  });
});
