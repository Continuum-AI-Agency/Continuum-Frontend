import { describe, expect, it } from 'bun:test';
import {
  type Execution,
  executionCardLabel,
  executionCardStateOf,
  executionDiffRowWords,
  executionVerificationSchema,
  isOrganicPublishStep,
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

  it('keeps the draft version a planner fix was planned on, through the stored step (review-56 S12)', () => {
    const params = organicParamsSchema.parse({
      kind: 'organic',
      draftId: DRAFT,
      op: 'delivery_check',
      answer: 'published',
      expectedUpdatedAt: '2026-12-29T03:00:00.000Z',
    });
    expect(params.expectedUpdatedAt).toBe('2026-12-29T03:00:00.000Z');
    expect(organicParamsSchema.parse({ kind: 'organic', draftId: DRAFT }).expectedUpdatedAt).toBe(
      undefined,
    );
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
    // Done with no read of the planner: sent, not confirmed (never "Aplicado").
    expect(executionCardStateOf(execution({}))).toBe('sent_unconfirmed');
    expect(
      executionCardStateOf(
        execution({
          result: {
            verified: { at: 'now', method: 'planner_read', matched: true, rows: [] },
          } as never,
        }),
      ),
    ).toBe('applied');
    // Production files the planner row's read under `receipt` (plannerFix.ts PLANNER_METHOD): a
    // read that matched confirms the fix; one that did not match does not.
    const planner = (matched: boolean) =>
      execution({
        result: { verified: { at: 'now', method: 'receipt', matched, rows: [] } } as never,
      });
    expect(executionCardStateOf(planner(true))).toBe('applied');
    expect(executionCardStateOf(planner(false))).toBe('sent_unconfirmed');
  });

  it('keeps an approve step applied on its own word, as before', () => {
    expect(
      executionCardStateOf(
        execution({ params: { kind: 'organic', draftId: DRAFT, publish: false } as never }),
      ),
    ).toBe('applied');
  });

  it('calls a published post applied only once it was read back (apply-reread-3)', () => {
    const publish = { kind: 'organic', draftId: DRAFT, publish: true } as never;
    const post = (verified: unknown) =>
      execution({ params: publish, result: { verified } as never });
    const read = (matched: boolean, actual: string | null, method = 'platform_read') => ({
      at: 'now',
      method,
      matched,
      rows: [{ field: 'post', label: 'Post', expected: '180001', actual }],
    });
    // The platform showed the post: «Aplicado».
    expect(executionCardStateOf(post(read(true, '180001')))).toBe('applied');
    // The publish was taken, but no read showed it (a failed read, or one that found nothing):
    // «Enviado · sin confirmar», never «No se aplicó» — saying it failed invites a second post.
    expect(executionCardStateOf(post(read(false, null)))).toBe('sent_unconfirmed');
    expect(executionCardStateOf(post(read(false, null, 'receipt')))).toBe('sent_unconfirmed');
    // A publish stored before read-backs carries none.
    expect(executionCardStateOf(post(null))).toBe('sent_unconfirmed');
    expect(isOrganicPublishStep(publish)).toBe(true);
    expect(isOrganicPublishStep({ kind: 'organic', op: 'delivery_check', publish: true })).toBe(
      false,
    );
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

describe('a planner fix as the card says it', () => {
  const target = { platform: 'organic', level: 'draft', id: DRAFT, name: 'Reprogramar' };
  const say = (row: Record<string, unknown>, language: 'es' | 'en') =>
    executionDiffRowWords(
      { label: 'x', before: null, after: null, ...row } as never,
      target,
      language,
    );

  it('names the post’s status as the planner does, in the brand’s language', () => {
    expect(
      say({ field: 'status', label: 'Status', before: 'failed', after: 'scheduled' }, 'es'),
    ).toEqual({ label: 'Estado', before: 'No salió', after: 'Programada' });
    expect(
      say({ field: 'status', label: 'Status', before: 'failed', after: 'scheduled' }, 'en'),
    ).toEqual({ label: 'Status', before: 'Did not go out', after: 'Scheduled' });
    expect(say({ field: 'status', before: 'failed', after: 'approved' }, 'es').after).toBe(
      'Aprobada',
    );
    expect(say({ field: 'status', before: 'failed', after: 'published' }, 'es').after).toBe(
      'Publicada',
    );
    expect(say({ field: 'status', before: 'failed', after: 'draft' }, 'es').after).toBe('Borrador');
  });

  it('says the day and time as a person reads them, never the stored form', () => {
    expect(
      say(
        { field: 'day', label: 'Day', before: '2026-12-29 19:00', after: '2026-12-31 19:00' },
        'es',
      ),
    ).toEqual({ label: 'Día', before: 'mar 29 dic · 19:00', after: 'jue 31 dic · 19:00' });
    expect(say({ field: 'day', before: '2026-12-29', after: '2027-01-02 09:30' }, 'en')).toEqual({
      label: 'Day',
      before: 'Tue, Dec 29',
      after: 'Sat, Jan 2 · 09:30',
    });
  });

  it('names the format', () => {
    expect(say({ field: 'format', label: 'Format', before: null, after: 'reel' }, 'es')).toEqual({
      label: 'Formato',
      before: '—',
      after: 'Reel',
    });
  });
});
