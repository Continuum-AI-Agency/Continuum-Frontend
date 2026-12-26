import { describe, expect, it } from 'bun:test';
import {
  CREATIVE_STEP_FAILURE_TEXT,
  CREATIVE_WORKSPACE_GUIDANCE,
  creativeStepFailureOf,
  creativeWorkspaceError,
  creativeWorkspaceErrorFrom,
  creativeWorkspaceErrorSchema,
  creativeWorkspaceReasonSchema,
} from './workspace-error';

const billing = (error: 'product_required' | 'credits_exhausted') => ({
  error,
  product: 'studio',
  planCode: null,
  brandId: null,
  productName: 'AI Canvas',
  message: 'Add credits to continue.',
  action: { kind: 'buy_credits', planCode: null },
});

describe('creative workspace errors', () => {
  it('builds a strict typed body for every reason', () => {
    for (const reason of creativeWorkspaceReasonSchema.options) {
      const body = creativeWorkspaceError(reason);
      expect(creativeWorkspaceErrorSchema.parse(body)).toEqual(body);
    }
  });

  it('keeps the HTTP family each reason belongs to', () => {
    const status = (reason: keyof typeof CREATIVE_WORKSPACE_GUIDANCE) =>
      CREATIVE_WORKSPACE_GUIDANCE[reason].status;
    expect(status('sign_in_required')).toBe(401);
    expect(status('access_denied')).toBe(403);
    expect(status('insufficient_credits')).toBe(402);
    for (const stale of ['room_changed', 'proposal_changed', 'price_changed', 'drafts_changed'])
      expect(status(stale as 'room_changed')).toBe(409);
    expect(status('invalid_target')).toBe(422);
    expect(status('account_unavailable')).toBe(422);
    expect(status('temporarily_unavailable')).toBeGreaterThanOrEqual(500);
    expect(status('outcome_unknown')).toBeGreaterThanOrEqual(500);
  });

  it('never marks a step that may have started as safe to resend', () => {
    expect(creativeWorkspaceError('outcome_unknown').retrySafe).toBe(false);
    expect(creativeWorkspaceError('timeout').retrySafe).toBe(false);
    expect(creativeWorkspaceError('price_changed').retrySafe).toBe(false);
  });

  it('reads a typed body first, then a billing 402, then the status', () => {
    expect(creativeWorkspaceErrorFrom(409, creativeWorkspaceError('price_changed')).error).toBe(
      'price_changed',
    );
    expect(creativeWorkspaceErrorFrom(402, billing('credits_exhausted')).error).toBe(
      'insufficient_credits',
    );
    expect(creativeWorkspaceErrorFrom(402, billing('product_required')).error).toBe(
      'plan_required',
    );
    expect(creativeWorkspaceErrorFrom(401, undefined).error).toBe('sign_in_required');
    expect(creativeWorkspaceErrorFrom(403, { error: 'Not allowed.' }).error).toBe('access_denied');
    // An older Backend's single generic 409 still lands on "review the latest version".
    expect(
      creativeWorkspaceErrorFrom(409, {
        error: 'Check the room, proposal version, price and access before continuing.',
      }).error,
    ).toBe('proposal_changed');
    expect(creativeWorkspaceErrorFrom(503, '<html>').error).toBe('temporarily_unavailable');
    expect(creativeWorkspaceErrorFrom(500, { error: 'relation "x" does not exist' }).error).toBe(
      'unknown',
    );
  });

  it('never carries an internal message through the typed body', () => {
    const leaked = { ...creativeWorkspaceError('unknown'), detail: 'JWT expired at eyJ…' };
    expect(creativeWorkspaceErrorSchema.safeParse(leaked).success).toBe(false);
    expect(creativeWorkspaceErrorFrom(500, leaked).message).not.toContain('JWT');
  });

  it('maps each persisted step sentence back to its kind', () => {
    for (const [kind, text] of Object.entries(CREATIVE_STEP_FAILURE_TEXT))
      expect(creativeStepFailureOf(text)).toBe(kind as never);
    expect(creativeStepFailureOf(undefined)).toBeNull();
    expect(creativeStepFailureOf('Some older sentence')).toBe('step_stopped');
  });
});
