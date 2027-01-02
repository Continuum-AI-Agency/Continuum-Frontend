// RR2 (owner, 2027-01-01): a change that only scheduled a draft (a Scout proposal to publish, read
// back from the planner) is counted as «programada», never as «aplicada» or «enviada sin confirmar».

import { describe, expect, it } from 'bun:test';
import type { LiveActionOutcome } from '@continuum/contracts';
import { decisionCount, recommendedActionsCopy } from './RecommendedActions';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const executed = (n: number, extra: Partial<LiveActionOutcome> = {}): LiveActionOutcome => ({
  id: id(n),
  ok: true,
  status: 'executed',
  verified: false,
  ...extra,
});

describe('decisionCount — a scheduled change is «programada» (RR2)', () => {
  const actions = [1, 2, 3].map((n) => ({ id: id(n), writesPlatform: true }));
  const outcomes = [
    executed(1, { scheduledFor: '2027-01-08T19:00:00+00:00' }),
    executed(2, { verified: true }),
    executed(3),
  ];

  it('counts it apart from applied and sent', () => {
    expect(decisionCount(outcomes, actions)).toEqual({
      applied: 1,
      scheduled: 1,
      sent: 1,
      approved: 0,
      failed: 0,
    });
  });

  it('says it in the brand language', () => {
    const count = decisionCount(outcomes, actions);
    expect(recommendedActionsCopy('es').result(count)).toBe(
      '1 aplicada, 1 programada, 1 enviada sin confirmar.',
    );
    expect(recommendedActionsCopy('en').result(count)).toBe(
      '1 applied, 1 scheduled, 1 sent, not confirmed.',
    );
    expect(
      recommendedActionsCopy('es').result({ ...count, applied: 0, sent: 0, scheduled: 2 }),
    ).toBe('2 programadas.');
  });
});
