import { describe, expect, test } from 'bun:test';
import {
  deliveryConfirmationSchema,
  isUnconfirmedSend,
  organicDeliveryCheckErrorSchema,
  organicDeliveryCheckRequestSchema,
  organicDeliveryCheckResponseSchema,
} from './delivery-check';

describe('organicDeliveryCheckRequestSchema', () => {
  test('takes either answer, with or without the version the caller saw', () => {
    expect(organicDeliveryCheckRequestSchema.parse({ answer: 'published' })).toEqual({
      answer: 'published',
    });
    expect(
      organicDeliveryCheckRequestSchema.parse({
        answer: 'not_published',
        expected_updated_at: '2026-12-29T19:00:00.000Z',
      }).answer,
    ).toBe('not_published');
  });

  test('refuses an unknown answer and extra keys', () => {
    expect(organicDeliveryCheckRequestSchema.safeParse({ answer: 'maybe' }).success).toBe(false);
    expect(
      organicDeliveryCheckRequestSchema.safeParse({ answer: 'published', status: 'published' })
        .success,
    ).toBe(false);
  });
});

describe('organicDeliveryCheckResponseSchema', () => {
  test('reads each outcome', () => {
    for (const outcome of ['published', 'already_live', 'ready_to_publish'] as const) {
      const parsed = organicDeliveryCheckResponseSchema.parse({
        draft_id: 'd-1',
        status: outcome === 'ready_to_publish' ? 'approved' : 'published',
        updated_at: null,
        outcome,
        platform_read: outcome === 'ready_to_publish' ? 'not_found' : 'found',
        platform_post_id: outcome === 'ready_to_publish' ? null : 'post-1',
      });
      expect(parsed.outcome).toBe(outcome);
    }
  });
});

describe('organicDeliveryCheckErrorSchema', () => {
  test('names the refusals', () => {
    expect(organicDeliveryCheckErrorSchema.parse({ error: 'not_on_platform' }).error).toBe(
      'not_on_platform',
    );
    expect(organicDeliveryCheckErrorSchema.safeParse({ error: 'teapot' }).success).toBe(false);
  });
});

describe('deliveryConfirmationSchema', () => {
  test('records who said it is live', () => {
    expect(
      deliveryConfirmationSchema.parse({ by: 'person', at: '2026-12-29T19:00:00Z', postId: null })
        .by,
    ).toBe('person');
    expect(
      deliveryConfirmationSchema.safeParse({ by: 'agent', at: 'x', postId: null }).success,
    ).toBe(false);
  });

  test('records which person answered, where, and the Ejecutar plan (review-56 S13)', () => {
    const said = deliveryConfirmationSchema.parse({
      by: 'person',
      at: '2026-12-29T19:00:00Z',
      postId: null,
      userId: '22222222-2222-4222-8222-222222222222',
      source: 'ejecutar',
      executionId: '44444444-4444-4444-8444-444444444444',
    });
    expect(said).toMatchObject({
      userId: '22222222-2222-4222-8222-222222222222',
      source: 'ejecutar',
    });
    expect(said.executionId).toBe('44444444-4444-4444-8444-444444444444');
    // A row settled before these were recorded still reads.
    expect(
      deliveryConfirmationSchema.parse({ by: 'person', at: '2026-12-29T19:00:00Z', postId: null })
        .userId,
    ).toBeUndefined();
    expect(
      deliveryConfirmationSchema.safeParse({
        by: 'person',
        at: 'x',
        postId: null,
        source: 'slack',
      }).success,
    ).toBe(false);
  });
});

describe('isUnconfirmedSend', () => {
  test('reads the stored notice first', () => {
    expect(
      isUnconfirmedSend({
        status: 'failed',
        content_json: { publishFailure: { kind: 'unconfirmed' } },
      }),
    ).toBe(true);
  });

  test("reads the publisher's marker on a row with no notice", () => {
    expect(
      isUnconfirmedSend({
        status: 'failed',
        content_json: {
          publishError:
            'facebook may have published this post: the call failed without saying whether it landed.',
        },
      }),
    ).toBe(true);
  });

  test('is false for another failure, and for any status but failed', () => {
    expect(
      isUnconfirmedSend({
        status: 'failed',
        content_json: { publishFailure: { kind: 'rate_limited' }, publishError: 'limit' },
      }),
    ).toBe(false);
    expect(
      isUnconfirmedSend({
        status: 'published',
        content_json: { publishFailure: { kind: 'unconfirmed' } },
      }),
    ).toBe(false);
    expect(isUnconfirmedSend({ status: 'failed' })).toBe(false);
  });
});
