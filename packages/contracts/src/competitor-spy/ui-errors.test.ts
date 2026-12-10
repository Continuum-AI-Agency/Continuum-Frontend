import { describe, expect, it } from 'bun:test';
import {
  COMPETITOR_INSPIRATION_ERROR_CODES,
  competitorInspirationErrorCodeSchema,
  competitorInspirationErrorResponseSchema,
} from './ui-errors';

describe('competitor inspiration action error compatibility', () => {
  it('keeps the existing stable wire codes and accepts additive details', () => {
    expect(Object.values(COMPETITOR_INSPIRATION_ERROR_CODES)).toEqual([
      'not_analysed',
      'inspiration_seed_unresolved',
    ]);
    for (const code of Object.values(COMPETITOR_INSPIRATION_ERROR_CODES)) {
      expect(
        competitorInspirationErrorResponseSchema.parse({
          error: code,
          details: { retryable: true },
        }),
      ).toEqual({ error: code, details: { retryable: true } });
    }
  });
  it('does not mistake provider prose for a known action code', () => {
    expect(competitorInspirationErrorCodeSchema.safeParse('Analyse this post first').success).toBe(
      false,
    );
    expect(
      competitorInspirationErrorResponseSchema.safeParse({ error: 'not_analysed', message: 12 })
        .success,
    ).toBe(false);
  });
});
