// The one preview shape: an inbox Action and an executable form's stored preview read the same, the
// spend effect is stated only when a budget's cadence is known, and revert says yes, no or later.

import { describe, expect, it } from 'bun:test';
import {
  liveActionPreviewOfExecutable,
  liveActionReceiptOfExecutable,
  liveActionRevertabilityOf,
  liveSpendEffectOfFields,
} from './actionFlow';
import type { ExecutableFormData } from './archetypes';

const form: ExecutableFormData = {
  tool: 'paid_manage',
  previewAction: 'update',
  confirmAction: 'update',
  writesPlatform: true,
  summary: 'Daily budget 40 → 55',
  fields: [
    {
      key: 'changes.daily_budget',
      label: 'Daily budget',
      kind: 'currency',
      value: '55',
      current: '40',
      currency: 'EUR',
      required: false,
    },
  ],
  warnings: ['An admin must approve raises above the limit.', 'Created paused.'],
  preview: {
    token: 'tok',
    expiresAt: '2030-01-01T00:00:00.000Z',
    diff: [{ label: 'Daily budget', from: '40', to: '55' }],
    requiresAdmin: true,
  },
};

describe('liveActionPreviewOfExecutable', () => {
  it('reads a stored executable preview as the one preview shape', () => {
    expect(liveActionPreviewOfExecutable(form)).toEqual({
      title: 'Daily budget 40 → 55',
      target: null,
      changes: [{ label: 'Daily budget', before: '40', after: '55' }],
      impact: null,
      spend: {
        label: 'Daily budget',
        before: 40,
        after: 55,
        delta: 15,
        currency: 'EUR',
        cadence: 'per_day',
      },
      writesPlatform: true,
      requiresAdmin: true,
      adminReasons: ['An admin must approve raises above the limit.'],
      expiresAt: '2030-01-01T00:00:00.000Z',
      revert: { status: 'after_execution', reason: null },
    });
  });

  it('has no preview before one was minted, and reads a receipt’s undo', () => {
    const { preview: _none, ...bare } = form;
    expect(liveActionPreviewOfExecutable(bare)).toBeNull();
    const done = { ...bare, receipt: { at: 'now', summary: 'ok', undoable: false } };
    expect(liveActionReceiptOfExecutable(done)?.revert.status).toBe('unavailable');
  });
});

describe('liveSpendEffectOfFields', () => {
  it('states nothing when the cadence cannot be told or nothing changes', () => {
    const [budget] = form.fields;
    if (!budget) throw new Error('fixture');
    expect(liveSpendEffectOfFields([{ ...budget, key: 'changes.budget' }])).toBeNull();
    expect(liveSpendEffectOfFields([{ ...budget, value: '40' }])).toBeNull();
    expect(
      liveSpendEffectOfFields([{ ...budget, key: 'lifetime_budget', value: '900', current: null }]),
    ).toMatchObject({ cadence: 'total', before: null, delta: 900 });
  });
});

describe('liveActionRevertabilityOf', () => {
  it('knows a rule’s inverse, a decision’s lack of one, and waits for a platform receipt', () => {
    const of = (tool: string, action: string) =>
      liveActionRevertabilityOf({
        status: 'proposed',
        receipt: null,
        confirm: { tool, action, args: {} },
      }).status;
    expect(of('watchman_manage', 'rule_add')).toBe('available');
    expect(of('optimizer_manage', 'set_recommendation_status')).toBe('unavailable');
    expect(of('live_execute', 'confirm')).toBe('after_execution');
  });
});
