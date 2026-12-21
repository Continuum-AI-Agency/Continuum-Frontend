// Ejecutar: the rows round-trip, the statuses move only forward, credits are whole and billed with
// the meter's markup, and a measurement's verdict reads the metric's own direction.

import { describe, expect, it } from 'bun:test';
import {
  canMoveExecution,
  type Execution,
  type ExecutionStep,
  executionMeasurementsFrom,
  executionProposalSchema,
  executionStatusAfterRun,
  executionStepCredits,
  executionVerdictOf,
  liveExecutionEventFromRow,
  liveExecutionEventToRow,
  liveExecutionFromRows,
  liveExecutionPlanFrameSchema,
  liveExecutionStepFromRow,
  liveExecutionStepToRow,
  liveExecutionsHttpPath,
  liveExecutionToRow,
  nextMeasureAt,
} from './executions';

const BRAND = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const AT = '2026-12-15T12:00:00.000Z';

const step: ExecutionStep = {
  id: '33333333-3333-4333-8333-333333333333',
  position: 0,
  kind: 'platform_change',
  title: 'Subir el presupuesto de Leads',
  params: {
    kind: 'platform_change',
    write: 'update_entity',
    params: { entity_id: '120000', changes: { daily_budget: 1200 } },
  },
  status: 'pending',
  diff: {
    target: { platform: 'meta', level: 'campaign', id: '120000', name: 'Leads' },
    rows: [{ field: 'daily_budget', label: 'Daily budget', before: 800, after: 1200 }],
  },
  checks: [
    {
      key: 'budget',
      status: 'green',
      reason: { es: 'Dentro del límite', en: 'Within the limit' },
      stepId: null,
    },
  ],
  credits: 5,
  undo: { available: true, reason: null },
  result: null,
  error: null,
  attempts: 0,
  completedBy: null,
  startedAt: null,
  finishedAt: null,
};

const execution: Execution = {
  id: '44444444-4444-4444-8444-444444444444',
  brandId: BRAND,
  title: 'Leads a $1.200',
  summary: null,
  source: 'live_chat',
  category: 'change',
  status: 'pending_approval',
  steps: [step],
  checks: step.checks,
  credits: {
    perStep: [{ stepId: step.id, kind: 'platform_change', credits: 5 }],
    total: 5,
    balance: 100,
    billingLive: true,
    unmetered: false,
    affordable: true,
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
  expectedImpact: { text: 'Más leads al mismo costo', metric: 'cost_per_result', better: 'down' },
  requestedBy: { agent: 'jaina', userId: USER },
  sessionRef: { agent: 'jaina', sessionId: 's-1' },
  scheduledFor: null,
  measurements: [],
  readOnly: false,
  sourceRef: null,
  executedAt: null,
  createdAt: AT,
  updatedAt: AT,
};

describe('Execution rows', () => {
  it('round-trips an Execution through its row and its step rows', () => {
    const row = liveExecutionToRow(execution, 'click-0001');
    expect(row.idempotency_key).toBe('click-0001');
    const stepRow = liveExecutionStepToRow(step, execution, { createdAt: AT, updatedAt: AT });
    const parsedStep = liveExecutionStepFromRow(stepRow);
    expect(parsedStep.ok).toBe(true);
    if (!parsedStep.ok) return;
    const back = liveExecutionFromRows(row, [parsedStep.value]);
    expect(back).toEqual({ ok: true, value: execution });
  });

  it('round-trips an event', () => {
    const event = {
      id: '55555555-5555-4555-8555-555555555555',
      executionId: execution.id,
      stepId: step.id,
      kind: 'step_done' as const,
      actor: { agent: 'user' as const, userId: USER },
      detail: 'paid_manage update_entity · daily_budget 800 → 1200',
      data: { platformRef: 'op-1' },
      at: AT,
    };
    expect(liveExecutionEventFromRow(liveExecutionEventToRow(event, BRAND))).toEqual({
      ok: true,
      value: event,
    });
  });

  it('refuses a row whose body is not an Execution body', () => {
    const row = { ...liveExecutionToRow(execution, null), body: { nope: true } };
    expect(liveExecutionFromRows(row, []).ok).toBe(false);
  });
});

describe('Execution vocabulary', () => {
  it('moves statuses only along the plan', () => {
    expect(canMoveExecution('pending_approval', 'scheduled')).toBe(true);
    expect(canMoveExecution('draft', 'running')).toBe(false);
    expect(canMoveExecution('done', 'running')).toBe(false);
    expect(canMoveExecution('failed', 'running')).toBe(true);
    expect(canMoveExecution('undone', 'done')).toBe(false);
  });

  it('bills whole credits with the meter markup; a human task is free', () => {
    expect(executionStepCredits('platform_change')).toBe(5);
    expect(executionStepCredits('organic')).toBe(3);
    expect(executionStepCredits('human_task')).toBe(0);
  });

  it('settles a run from its steps', () => {
    expect(executionStatusAfterRun([{ status: 'done' }, { status: 'skipped' }])).toBe('done');
    expect(executionStatusAfterRun([{ status: 'done' }, { status: 'failed' }])).toBe('failed');
    expect(executionStatusAfterRun([{ status: 'done' }, { status: 'waiting' }])).toBe('running');
  });

  it('plans the 7- and 14-day measurements and names the next one', () => {
    const measurements = executionMeasurementsFrom(AT);
    expect(measurements.map((m) => m.dueAt)).toEqual([
      '2026-12-22T12:00:00.000Z',
      '2026-12-29T12:00:00.000Z',
    ]);
    expect(nextMeasureAt(measurements)).toBe('2026-12-22T12:00:00.000Z');
  });

  it('reads a verdict in the metric direction; under 5% is inconclusive', () => {
    expect(executionVerdictOf({ before: 10, after: 8, better: 'down' })).toBe('worked');
    expect(executionVerdictOf({ before: 10, after: 12, better: 'down' })).toBe('did_not_work');
    expect(executionVerdictOf({ before: 10, after: 10.2, better: 'down' })).toBe('inconclusive');
    expect(executionVerdictOf({ before: null, after: 3, better: 'up' })).toBe('inconclusive');
  });

  it('fills a proposal with its defaults and refuses an empty plan', () => {
    const parsed = executionProposalSchema.parse({
      title: 'Programar el carrusel',
      steps: [{ title: 'Carrusel jueves', params: { kind: 'organic', draftId: step.id } }],
    });
    expect(parsed.source).toBe('manual');
    expect(parsed.category).toBe('change');
    expect(parsed.steps[0]?.params).toEqual({ kind: 'organic', draftId: step.id, publish: false });
    expect(executionProposalSchema.safeParse({ title: 'x', steps: [] }).success).toBe(false);
    expect(
      executionProposalSchema.safeParse({
        title: 'x',
        scheduledFor: 'jueves',
        steps: parsed.steps,
      }).success,
    ).toBe(false);
  });

  it('carries the chat card frame and builds route paths', () => {
    const frame = liveExecutionPlanFrameSchema.parse({
      partId: `execution:${execution.id}`,
      execution,
      actions: ['approve_and_execute', 'send_to_execute', 'edit'],
      access: { canApprove: true, canPropose: true },
    });
    expect(frame.execution.id).toBe(execution.id);
    expect(liveExecutionsHttpPath('retry', execution.id, step.id)).toBe(
      `/api/live/execute/executions/${execution.id}/steps/${step.id}/retry`,
    );
  });
});
