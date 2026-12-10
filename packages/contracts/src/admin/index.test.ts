import { expect, it } from 'bun:test';
import { adminCreditAdjustmentRequestSchema, adminUsageCursorSchema } from './index';

const request = {
  brand_id: '22222222-2222-4222-8222-222222222222',
  operation_id: '33333333-3333-4333-8333-333333333333',
  delta_credits: -2920,
  expected_balance_usd: 49.2,
  reason: 'Correct overgrant',
};

it('accepts signed corrections with a stable operation identity', () => {
  expect(adminCreditAdjustmentRequestSchema.parse(request)).toEqual(request);
});
it.each([
  0,
  0.1,
  100001,
  -100001,
  Number.NaN,
  Number.POSITIVE_INFINITY,
])('rejects unsafe credit delta %s', (delta_credits) => {
  expect(adminCreditAdjustmentRequestSchema.safeParse({ ...request, delta_credits }).success).toBe(
    false,
  );
});
it('requires a reason and a finite nonnegative expected balance', () => {
  for (const change of [
    { reason: ' ' },
    { expected_balance_usd: -1 },
    { expected_balance_usd: Number.NaN },
  ]) {
    expect(adminCreditAdjustmentRequestSchema.safeParse({ ...request, ...change }).success).toBe(
      false,
    );
  }
});
it('rejects malformed event cursors', () => {
  expect(adminUsageCursorSchema.safeParse({ created_at: 'yesterday', id: '1' }).success).toBe(
    false,
  );
  expect(
    adminUsageCursorSchema.safeParse({ created_at: '2026-11-25T00:00:00Z', id: '1,2' }).success,
  ).toBe(false);
});
