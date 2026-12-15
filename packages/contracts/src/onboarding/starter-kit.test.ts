import { describe, expect, test } from 'bun:test';
import {
  emptyStarterSlots,
  onboardingStarterRunSchema,
  starterProgress,
  starterSlotSchema,
} from './starter-kit';

describe('onboarding starter kit', () => {
  test('counts saved results, not provider time, and remains company funded', () => {
    const slots = emptyStarterSlots();
    slots.product.status = 'ready';
    slots.character.status = 'failed';
    const run = onboardingStarterRunSchema.parse({
      id: crypto.randomUUID(),
      brandId: crypto.randomUUID(),
      status: 'running',
      slots,
      updatedAt: new Date().toISOString(),
      fundedBy: 'continuum',
    });
    expect(starterProgress(run)).toEqual({ ready: 1, failed: 1, total: 7, active: true });
    expect(onboardingStarterRunSchema.safeParse({ ...run, fundedBy: 'user' }).success).toBe(false);
    expect(starterSlotSchema.safeParse({ ...slots.product, attempts: 3 }).success).toBe(false);
  });

  test('a stored slot without an error code still parses, and a failed one carries its code', () => {
    const { errorCode: _code, errorReason: _reason, ...legacy } = emptyStarterSlots().character;
    expect(starterSlotSchema.parse({ ...legacy, status: 'failed' })).toMatchObject({
      errorCode: null,
      errorReason: null,
    });
    const failed = starterSlotSchema.parse({
      ...legacy,
      status: 'failed',
      errorCode: 'credits_exhausted',
      errorReason: 'billing:credits_exhausted',
    });
    expect(failed.errorCode).toBe('credits_exhausted');
    expect(starterSlotSchema.safeParse({ ...failed, errorCode: 'provider_said_x' }).success).toBe(
      false,
    );
  });
});
