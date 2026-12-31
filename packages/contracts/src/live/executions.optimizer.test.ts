// Ejecutar × the Optimizer's recommendations (owner 2026-12-30): a pending recommendation is shown
// in Ejecutar with the time it may stop being offered, and a plan made from one keeps the row it
// came from, so the recommendation can be marked applied once the change is read back.

import { describe, expect, it } from 'bun:test';
import {
  type Execution,
  executionExpiryIsNear,
  executionSchema,
  liveExecutionFromRows,
  liveExecutionToRow,
} from './executions';

const BRAND = '11111111-1111-4111-8111-111111111111';
const REC = '99999999-9999-4999-8999-999999999999';
const AT = '2026-12-30T12:00:00.000Z';

const fromRecommendation: Execution = {
  id: '44444444-4444-4444-8444-444444444444',
  brandId: BRAND,
  title: 'Pausar el conjunto Retargeting 30d',
  summary: null,
  source: 'optimizer',
  category: 'change',
  status: 'pending_approval',
  steps: [],
  checks: [],
  credits: {
    perStep: [],
    total: 0,
    balance: null,
    billingLive: false,
    unmetered: false,
    affordable: null,
    charged: 0,
  },
  approval: {
    rule: 'any_member',
    reasons: [],
    approvedBy: null,
    approvedAt: null,
    note: null,
    exceptionNote: null,
  },
  expectedImpact: null,
  requestedBy: { agent: 'optimizer', userId: null },
  sessionRef: null,
  scheduledFor: null,
  measurements: [],
  readOnly: false,
  sourceRef: { kind: 'optimizer_recommendation', id: REC },
  executedAt: null,
  createdAt: AT,
  updatedAt: AT,
};

describe('a plan made from an Optimizer recommendation', () => {
  it('names the recommendation and when it may stop being offered', () => {
    const parsed = executionSchema.safeParse({
      ...fromRecommendation,
      expiry: { at: '2026-12-30T18:15:00.000Z', why: 'review' },
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.sourceRef).toEqual({ kind: 'optimizer_recommendation', id: REC });
    expect(parsed.data?.expiry).toEqual({ at: '2026-12-30T18:15:00.000Z', why: 'review' });
  });

  it('keeps the recommendation it came from through its stored row', () => {
    const back = liveExecutionFromRows(
      liveExecutionToRow(fromRecommendation, `optimizer-rec:${REC}`),
      [],
    );
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.value.sourceRef).toEqual({ kind: 'optimizer_recommendation', id: REC });
  });

  it('reads a row stored before it kept the recommendation as one with no source row', () => {
    const row = liveExecutionToRow({ ...fromRecommendation, sourceRef: null }, null);
    const { sourceRef: _gone, ...body } = row.body as Record<string, unknown>;
    const back = liveExecutionFromRows({ ...row, body }, []);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.value.sourceRef).toBeNull();
  });
});

describe('executionExpiryIsNear', () => {
  const now = new Date('2026-12-30T12:00:00.000Z');
  it('warns in the last 6 hours before the recommendation may go', () => {
    expect(executionExpiryIsNear({ at: '2026-12-30T17:59:00.000Z', why: 'review' }, now)).toBe(
      true,
    );
    expect(executionExpiryIsNear({ at: '2026-12-30T18:01:00.000Z', why: 'review' }, now)).toBe(
      false,
    );
  });
  it('treats a time already past as near (it may be gone at the next refresh)', () => {
    expect(executionExpiryIsNear({ at: '2026-12-30T11:00:00.000Z', why: 'backstop' }, now)).toBe(
      true,
    );
  });
  it('says nothing without an expiry', () => {
    expect(executionExpiryIsNear(null, now)).toBe(false);
    expect(executionExpiryIsNear(undefined, now)).toBe(false);
  });
});
