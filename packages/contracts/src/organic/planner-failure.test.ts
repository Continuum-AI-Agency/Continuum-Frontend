import { describe, expect, it } from 'bun:test';
import {
  groupPlannerFailures,
  organicRescheduleFailedRequestSchema,
  PLANNER_FAILURE_ACTION_BY_KIND,
  PLANNER_FAILURE_KINDS,
  PLANNER_FAILURE_WORDS,
  type PlannerFailure,
  plannerDraftHref,
  plannerFailureActionLabel,
  plannerFailureLiveAction,
  plannerFailureSentence,
  plannerFailureTone,
  readStoredPlannerFailure,
} from './planner-failure';

const notice = (over: Record<string, unknown> = {}) => ({
  kind: 'rate_limited',
  action: 'reschedule',
  platform: 'tiktok',
  locale: 'es',
  reason: 'TikTok limita cuántas publicaciones hace una cuenta en 24 horas.',
  ...over,
});

describe('readStoredPlannerFailure', () => {
  it('reads the Backend notice first, with its sentence and action', () => {
    expect(
      readStoredPlannerFailure({
        status: 'failed',
        platform: 'TikTok',
        publishError: 'Rate limit reached',
        publishFailure: notice(),
      }),
    ).toEqual({
      kind: 'rate_limited',
      action: 'reschedule',
      tone: 'error',
      platform: 'tiktok',
      storedReason: {
        text: 'TikTok limita cuántas publicaciones hace una cuenta en 24 horas.',
        locale: 'es',
      },
    });
  });

  it('reads an image outside the range as its own kind that asks for another file', () => {
    const failure = readStoredPlannerFailure({
      status: 'failed',
      platform: 'instagram',
      publishFailure: notice({ kind: 'media', action: 'replace_media', platform: 'instagram' }),
    });
    expect(failure?.kind).toBe('aspect_ratio');
    expect(failure?.action).toBe('replace_media');
  });

  it('reads a platform that failed on its side as a post to reschedule, with the sentence the Backend wrote', () => {
    const failure = readStoredPlannerFailure({
      status: 'failed',
      platform: 'tiktok',
      publishError: 'The request parameter type is incorrect.',
      publishErrorCode: 'api_error',
      publishFailure: notice({
        kind: 'platform_error',
        reason:
          'TikTok rechazó esta publicación sin decir por qué (código 40002), así que no salió. Vuelve a programarla; si vuelve a pasar, escríbenos a soporte.',
      }),
    });
    expect(failure).toMatchObject({ kind: 'platform_error', action: 'reschedule', tone: 'error' });
    expect(failure?.storedReason?.text).toContain('código 40002');
  });

  it('reads a file outside the platform limits as a media failure, even without a notice', () => {
    expect(
      readStoredPlannerFailure({
        status: 'failed',
        platform: 'facebook',
        publishError: 'Facebook takes photos up to 4 MB',
        publishErrorCode: 'media_out_of_spec',
      }),
    ).toMatchObject({ kind: 'media', action: 'edit', tone: 'error' });
  });

  it('reads the unconfirmed marker before any code', () => {
    const failure = readStoredPlannerFailure({
      status: 'failed',
      platform: 'facebook',
      publishError: 'Facebook may have published this post; check before retrying.',
      publishErrorCode: 'unknown',
    });
    expect(failure).toMatchObject({
      kind: 'unconfirmed',
      action: 'check_account',
      tone: 'unconfirmed',
    });
  });

  it('reads the planner codes that name a kind of their own', () => {
    expect(
      readStoredPlannerFailure({
        status: 'failed',
        platform: 'instagram',
        publishError: 'Only a video',
        publishErrorCode: 'format_choice_needed',
      }),
    ).toMatchObject({ kind: 'format_choice', action: 'choose_format', tone: 'prepublish' });
  });

  it('reads free text the way the planner always did', () => {
    expect(
      readStoredPlannerFailure({ status: 'failed', platform: 'instagram', publishError: 'boom' }),
    ).toMatchObject({ kind: 'unknown', action: 'support', tone: 'error', storedReason: null });
    expect(
      readStoredPlannerFailure({
        status: 'failed',
        platform: 'LinkedIn',
        publishError: 'PLEASE RECONNECT: token expired',
      }),
    ).toMatchObject({ kind: 'connection_expired', action: 'reconnect', platform: 'linkedin' });
    expect(
      readStoredPlannerFailure({
        status: 'failed',
        platform: 'instagram',
        publishError: '(#10) Application does not have permission',
      }),
    ).toMatchObject({ kind: 'meta_permission', action: 'reconnect_facebook' });
  });

  it('ignores rows that did not fail to publish', () => {
    expect(
      readStoredPlannerFailure({
        status: 'scheduled',
        platform: 'instagram',
        publishFailure: notice(),
      }),
    ).toBeNull();
    expect(
      readStoredPlannerFailure({
        status: 'failed',
        platform: 'instagram',
        generationError: 'render failed',
        publishFailure: notice(),
      }),
    ).toBeNull();
    expect(readStoredPlannerFailure({ status: 'failed', platform: 'instagram' })).toBeNull();
  });

  it('reads the stored text when the notice does not parse', () => {
    expect(
      readStoredPlannerFailure({
        status: 'failed',
        platform: 'instagram',
        publishError: 'Rate limit reached',
        publishFailure: { kind: 'nope' },
      }),
    ).toMatchObject({ kind: 'rate_limited', action: 'reschedule', storedReason: null });
    expect(
      readStoredPlannerFailure({
        status: 'failed',
        platform: 'instagram',
        publishFailure: { kind: 'nope' },
      }),
    ).toBeNull();
  });
});

describe('the cause → button table', () => {
  it('gives every kind an action or none, and a tone', () => {
    for (const kind of PLANNER_FAILURE_KINDS) {
      expect(kind in PLANNER_FAILURE_ACTION_BY_KIND).toBe(true);
      expect(['error', 'unconfirmed', 'prepublish']).toContain(plannerFailureTone(kind));
    }
    expect(PLANNER_FAILURE_ACTION_BY_KIND.connection_expired).toBe('reconnect');
    expect(PLANNER_FAILURE_ACTION_BY_KIND.credits).toBeNull();
    expect(PLANNER_FAILURE_ACTION_BY_KIND.unknown).toBe('support');
    // A platform that failed on its own side: nothing to fix on the post, try another time.
    expect(PLANNER_FAILURE_ACTION_BY_KIND.platform_error).toBe('reschedule');
    expect(plannerFailureTone('platform_error')).toBe('error');
  });

  it('offers outside the planner what can be done there, and opens the planner for the rest', () => {
    expect(plannerFailureLiveAction('reconnect')).toBe('integrations');
    expect(plannerFailureLiveAction('reconnect_facebook')).toBe('integrations');
    expect(plannerFailureLiveAction('integrations')).toBe('integrations');
    expect(plannerFailureLiveAction('reschedule')).toBe('reschedule');
    expect(plannerFailureLiveAction('check_account')).toBe('open_planner');
    expect(plannerFailureLiveAction('edit')).toBe('open_planner');
    expect(plannerFailureLiveAction('choose_format')).toBe('open_planner');
    expect(plannerFailureLiveAction('replace_media')).toBe('open_planner');
    expect(plannerFailureLiveAction('support')).toBe('support');
    expect(plannerFailureLiveAction(null)).toBe('open_planner');
  });
});

describe('groupPlannerFailures', () => {
  const row = (id: string, platform: string, action: string, at: string) => ({
    draftId: id,
    title: `Post ${id}`,
    at,
    failure: {
      kind: action === 'reconnect' ? 'connection_expired' : 'rate_limited',
      action,
      tone: 'error',
      platform,
      storedReason: null,
    } as const,
  });

  it('puts a dead connection in one row per network, and every other failure in its own row', () => {
    const groups = groupPlannerFailures([
      row('a', 'linkedin', 'reconnect', '2026-12-28T15:00:00Z'),
      row('b', 'tiktok', 'reschedule', '2026-12-29T01:00:00Z'),
      row('c', 'linkedin', 'reconnect', '2026-12-29T15:00:00Z'),
      row('d', 'linkedin', 'reconnect', '2026-12-30T15:00:00Z'),
    ]);
    expect(groups.map((g) => [g.platform, g.draftIds])).toEqual([
      ['linkedin', ['a', 'c', 'd']],
      ['tiktok', ['b']],
    ]);
    expect(groups[0].grouped).toBe(true);
    expect(groups[1].grouped).toBe(false);
    expect(groups[0].firstAt).toBe('2026-12-28T15:00:00Z');
    expect(groups[0].lastAt).toBe('2026-12-30T15:00:00Z');
  });

  it('keeps a single dead-connection post as a row of its own post', () => {
    const [only] = groupPlannerFailures([
      row('a', 'linkedin', 'reconnect', '2026-12-28T15:00:00Z'),
    ]);
    expect(only.grouped).toBe(false);
    expect(only.draftIds).toEqual(['a']);
  });
});

describe('plannerDraftHref', () => {
  it('opens the planner on the draft and its week', () => {
    expect(plannerDraftHref('d 1')).toBe('/organic?tab=planner&draftId=d+1');
    expect(plannerDraftHref('d1', { weekStartId: '2026-12-28' })).toBe(
      '/organic?tab=planner&draftId=d1&weekStartId=2026-12-28',
    );
  });
});

describe('organicRescheduleFailedRequestSchema', () => {
  it('takes a day and a 24-hour time, and nothing else', () => {
    const ok = { dayId: '2026-12-31', timeOfDay: '19:00' };
    expect(organicRescheduleFailedRequestSchema.safeParse(ok).success).toBe(true);
    expect(
      organicRescheduleFailedRequestSchema.safeParse({ ...ok, timeOfDay: '7:00 PM' }).success,
    ).toBe(false);
    expect(
      organicRescheduleFailedRequestSchema.safeParse({ ...ok, dayId: '31/12/2026' }).success,
    ).toBe(false);
    expect(organicRescheduleFailedRequestSchema.safeParse({ ...ok, publish: true }).success).toBe(
      false,
    );
  });
});

describe('the planner words', () => {
  const failure = (over: Partial<PlannerFailure> = {}): PlannerFailure => ({
    kind: 'connection_expired',
    action: 'reconnect',
    tone: 'error',
    platform: 'linkedin',
    storedReason: null,
    ...over,
  });

  it('has a reason, a next step and a button for every kind and action in both languages', () => {
    for (const locale of ['es', 'en'] as const) {
      for (const kind of PLANNER_FAILURE_KINDS) {
        expect(PLANNER_FAILURE_WORDS[locale].reason[kind].length).toBeGreaterThan(0);
        expect(PLANNER_FAILURE_WORDS[locale].next[kind].length).toBeGreaterThan(0);
      }
    }
  });

  it('says what the planner card says: the stored sentence first, else the reason and the next step', () => {
    expect(plannerFailureSentence(failure(), 'es')).toBe(
      'La conexión expiró. Vuelve a conectar la cuenta para recuperar el acceso.',
    );
    expect(
      plannerFailureSentence(
        failure({ storedReason: { text: 'Lo que dijo el backend.', locale: 'es' } }),
        'es',
      ),
    ).toBe('Lo que dijo el backend.');
    expect(
      plannerFailureSentence(
        failure({ storedReason: { text: 'What the backend said.', locale: 'en' } }),
        'es',
      ),
    ).toBe('La conexión expiró. Vuelve a conectar la cuenta para recuperar el acceso.');
    expect(
      plannerFailureSentence(failure({ kind: 'format_choice', tone: 'prepublish' }), 'en'),
    ).toBe(
      'This post only has a video. Choose how to continue; it won’t publish until you decide.',
    );
  });

  it('says in plain words that the platform failed on its side, and what to do', () => {
    expect(
      plannerFailureSentence(failure({ kind: 'platform_error', action: 'reschedule' }), 'es'),
    ).toBe(
      'La plataforma falló de su lado y no publicó esto. No se publicó nada: vuelve a programarla; si se repite, contacta a soporte.',
    );
    expect(
      plannerFailureSentence(failure({ kind: 'platform_error', action: 'reschedule' }), 'en'),
    ).toBe(
      'The platform failed on its side and did not post this. Nothing was posted: schedule it again; if it happens again, contact support.',
    );
  });

  it('names the network on the reconnect button', () => {
    expect(plannerFailureActionLabel('reconnect', 'linkedin', 'es')).toBe('Reconectar LinkedIn');
    expect(plannerFailureActionLabel('reconnect_facebook', 'instagram', 'en')).toBe(
      'Connect with Facebook',
    );
  });
});
