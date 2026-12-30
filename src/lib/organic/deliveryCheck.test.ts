import { beforeEach, describe, expect, it, vi } from 'bun:test';
import { ApiError } from '@/lib/api/errors';

const requestMock = vi.fn();
vi.mock('@/lib/api/http', () => ({
  http: { request: (...args: unknown[]) => requestMock(...args) },
}));

import {
  deliveryCheckErrorKey,
  deliveryCheckPath,
  deliveryCheckRefusal,
  postDeliveryCheck,
} from './deliveryCheck';

const refusal = (error: string, status = 409) =>
  new ApiError(error, status, error, { error } as unknown as ApiError['payload']);

describe('deliveryCheck', () => {
  beforeEach(() => requestMock.mockReset());

  it('posts the answer to the draft row, with the stamp it was read at', async () => {
    const response = {
      draft_id: 'row/1',
      status: 'published',
      updated_at: '2026-12-29T19:05:00.000Z',
      outcome: 'published',
      platform_read: 'found',
      platform_post_id: 'fb_1',
    };
    requestMock.mockResolvedValue(response);
    await expect(
      postDeliveryCheck('row/1', {
        answer: 'published',
        expected_updated_at: '2026-12-29T19:00:00.000Z',
      }),
    ).resolves.toEqual(response);
    const [call] = requestMock.mock.calls[0] as [Record<string, unknown>];
    expect(call).toMatchObject({
      path: '/api/organic/calendar/drafts/row%2F1/delivery-check',
      method: 'POST',
      body: { answer: 'published', expected_updated_at: '2026-12-29T19:00:00.000Z' },
    });
    expect(call.schema).toBeDefined();
    expect(deliveryCheckPath('a b')).toBe('/api/organic/calendar/drafts/a%20b/delivery-check');
  });

  it("reads the Backend's coded refusal, and nothing else, as a refusal", () => {
    expect(deliveryCheckRefusal(refusal('not_on_platform'))).toBe('not_on_platform');
    expect(deliveryCheckRefusal(refusal('made_up_code'))).toBeNull();
    expect(deliveryCheckRefusal(new ApiError('boom', 500))).toBeNull();
    expect(deliveryCheckRefusal(new Error('network'))).toBeNull();
  });

  it('turns each refusal into what to do next', () => {
    expect(deliveryCheckErrorKey(refusal('not_on_platform'))).toBe('deliveryCheckNotOnPlatform');
    expect(deliveryCheckErrorKey(refusal('still_processing'))).toBe('deliveryCheckStillProcessing');
    for (const stale of ['stale_state', 'not_unconfirmed', 'invalid_state']) {
      expect(deliveryCheckErrorKey(refusal(stale))).toBe('deliveryCheckStale');
    }
    expect(deliveryCheckErrorKey(refusal('write_failed', 500))).toBe('deliveryCheckFailed');
    expect(deliveryCheckErrorKey(new Error('network'))).toBe('deliveryCheckFailed');
  });
});
