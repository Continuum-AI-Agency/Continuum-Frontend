import { describe, expect, it } from 'bun:test';
import {
  type Execution,
  executionCardLabel,
  executionCardStateOf,
  executionVerificationSchema,
  organicParamsSchema,
} from './executions';

const DRAFT = '33333333-3333-4333-8333-333333333333';

describe('organic planner steps', () => {
  it('keeps an approve step as it was, and takes the planner fixes', () => {
    expect(organicParamsSchema.parse({ kind: 'organic', draftId: DRAFT }).op).toBeUndefined();
    expect(
      organicParamsSchema.parse({
        kind: 'organic',
        draftId: DRAFT,
        op: 'reschedule_failed',
        dayId: '2026-12-31',
        timeOfDay: '19:00',
      }),
    ).toMatchObject({ op: 'reschedule_failed', dayId: '2026-12-31', timeOfDay: '19:00' });
    expect(
      organicParamsSchema.parse({
        kind: 'organic',
        draftId: DRAFT,
        op: 'delivery_check',
        answer: 'published',
      }).answer,
    ).toBe('published');
  });

  it('refuses a fix that is missing what it needs', () => {
    expect(
      organicParamsSchema.safeParse({ kind: 'organic', draftId: DRAFT, op: 'reschedule_failed' })
        .success,
    ).toBe(false);
    expect(
      organicParamsSchema.safeParse({ kind: 'organic', draftId: DRAFT, op: 'delivery_check' })
        .success,
    ).toBe(false);
    expect(
      organicParamsSchema.safeParse({
        kind: 'organic',
        draftId: DRAFT,
        op: 'reschedule_failed',
        dayId: '2026-12-31',
        timeOfDay: '7pm',
      }).success,
    ).toBe(false);
  });

  it('reads a planner re-read as a verification', () => {
    expect(
      executionVerificationSchema.parse({
        at: 'now',
        method: 'planner_read',
        matched: true,
        rows: [],
      }).method,
    ).toBe('planner_read');
  });
});

const execution = (
  step: Partial<Execution['steps'][number]>,
): Pick<Execution, 'status' | 'steps' | 'approval'> =>
  ({
    status: 'done',
    approval: { discardedAt: null, waitingFor: null },
    steps: [
      {
        kind: 'organic',
        status: 'done',
        params: {
          kind: 'organic',
          draftId: DRAFT,
          publish: false,
          op: 'reschedule_failed',
          dayId: '2026-12-31',
          timeOfDay: '19:00',
        },
        result: { verified: null },
        ...step,
      },
    ],
  }) as never;

describe('the card on a planner fix', () => {
  it('says applied only after the planner read it back', () => {
    expect(executionCardStateOf(execution({}))).toBe('not_applied');
    expect(
      executionCardStateOf(
        execution({
          result: {
            verified: { at: 'now', method: 'planner_read', matched: true, rows: [] },
          } as never,
        }),
      ),
    ).toBe('applied');
  });

  it('keeps an approve step applied on its own word, as before', () => {
    expect(
      executionCardStateOf(
        execution({ params: { kind: 'organic', draftId: DRAFT, publish: false } as never }),
      ),
    ).toBe('applied');
  });

  it('does not name Meta for a plan with no paid change', () => {
    expect(executionCardLabel('applied', { language: 'es', platform: null, owner: null })).toBe(
      'Aplicado',
    );
    expect(executionCardLabel('applied', { language: 'en', platform: null, owner: null })).toBe(
      'Applied',
    );
    expect(executionCardLabel('applied', { language: 'es', platform: 'meta', owner: null })).toBe(
      'Aplicado en Meta',
    );
  });
});
