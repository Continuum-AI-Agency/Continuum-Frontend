import { describe, expect, it } from 'bun:test';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import {
  accountPageUrl,
  PLANNER_FAILURE_ACTION_LABEL,
  plannerFailureCopy,
  readCardFailure,
  readPlannerFailure,
  readPrepublishFailure,
  storedReasonFor,
  suggestRescheduleDay,
  summarizePlannerFailures,
} from './plannerFailure';

function draft(overrides: Partial<OrganicCalendarDraft> = {}): OrganicCalendarDraft {
  return {
    id: 'draft-1',
    backendDraftId: '00000000-0000-4000-8000-000000000001',
    title: 'Clase de prueba',
    summary: '',
    timeLabel: '7:00 PM',
    dateLabel: 'Tue, Dec 29',
    status: 'draft',
    platforms: ['instagram'],
    format: 'Post',
    objective: 'engagement',
    captionPreview: 'Ven a tu primera clase',
    tags: [],
    mediaCount: 0,
    ...overrides,
  } as OrganicCalendarDraft;
}

const videoOnly = {
  format: 'POST',
  mediaSuggestion: {
    mediaStatus: 'user_supplied',
    url: 'brand-1/uploads/clip.mp4',
    assetUrl: 'https://storage.example/brand-1/uploads/clip.mp4',
    mimeType: 'video/mp4',
  },
} as Partial<OrganicCalendarDraft>;

const tallImage = {
  format: 'POST',
  mediaSuggestion: {
    mediaStatus: 'user_supplied',
    url: 'brand-1/uploads/tall.jpg',
    assetUrl: 'https://storage.example/brand-1/uploads/tall.jpg',
    mimeType: 'image/jpeg',
    width: 1080,
    height: 1920,
  },
} as Partial<OrganicCalendarDraft>;

const squareImage = {
  format: 'POST',
  mediaSuggestion: {
    mediaStatus: 'user_supplied',
    url: 'brand-1/uploads/square.jpg',
    assetUrl: 'https://storage.example/brand-1/uploads/square.jpg',
    mimeType: 'image/jpeg',
    width: 1080,
    height: 1080,
  },
} as Partial<OrganicCalendarDraft>;

describe('readPlannerFailure', () => {
  it('reads nothing off a row that did not fail, or failed to generate', () => {
    expect(readPlannerFailure(draft({ status: 'scheduled', publishError: 'boom' }))).toBeNull();
    expect(
      readPlannerFailure(draft({ status: 'failed', generationError: 'model timed out' })),
    ).toBeNull();
    expect(readPlannerFailure(draft({ status: 'failed' }))).toBeNull();
  });

  it("takes the Backend's notice first: its kind, its action and its sentence", () => {
    const failure = readPlannerFailure(
      draft({
        status: 'failed',
        platforms: ['linkedin'],
        publishError: 'token expired',
        publishFailure: {
          kind: 'connection_expired',
          action: 'reconnect',
          platform: 'linkedin',
          locale: 'es',
          reason: 'Reconecta LinkedIn y vuelve a programar la publicación.',
        },
      }),
    );
    expect(failure).toEqual({
      kind: 'connection_expired',
      action: 'reconnect',
      tone: 'error',
      platform: 'linkedin',
      storedReason: {
        text: 'Reconecta LinkedIn y vuelve a programar la publicación.',
        locale: 'es',
      },
    });
  });

  it('reads a replace-media notice as the image proportion case, said before publishing', () => {
    const failure = readPlannerFailure(
      draft({
        status: 'failed',
        publishFailure: {
          kind: 'media',
          action: 'replace_media',
          platform: 'instagram',
          locale: 'en',
          reason: 'Instagram does not take this image proportion.',
        },
      }),
    );
    expect(failure?.kind).toBe('aspect_ratio');
    expect(failure?.action).toBe('replace_media');
    expect(failure?.tone).toBe('prepublish');
  });

  it('reads a platform that failed on its side as a post to reschedule, with the reason it gave', () => {
    const failure = readPlannerFailure(
      draft({
        status: 'failed',
        platforms: ['tiktok'],
        publishError: 'The request parameter type is incorrect.',
        publishErrorCode: 'api_error',
        publishFailure: {
          kind: 'platform_error',
          action: 'reschedule',
          platform: 'tiktok',
          locale: 'es',
          reason:
            'TikTok rechazó esta publicación sin decir por qué (código 40002), así que no salió. Vuelve a programarla; si vuelve a pasar, contacta a soporte.',
        },
      }),
    );
    expect(failure).toMatchObject({ kind: 'platform_error', action: 'reschedule', tone: 'error' });
    expect(plannerFailureCopy('platform_error')).toEqual([
      'plannerFailurePlatformErrorReason',
      'plannerFailurePlatformErrorNext',
    ]);
  });

  it('reads a file outside the platform limits as a post to edit, naming the limit', () => {
    const failure = readPlannerFailure(
      draft({
        status: 'failed',
        platforms: ['facebook'],
        publishErrorCode: 'media_out_of_spec',
        publishFailure: {
          kind: 'media',
          action: 'edit',
          platform: 'facebook',
          locale: 'es',
          reason:
            'Facebook acepta fotos de hasta 4 MB y esta pesa 6.2 MB, así que no se envió. Exporta una versión más liviana (JPG) y vuelve a programarla.',
        },
      }),
    );
    // Not the proportion case: that one is read from `replace_media`.
    expect(failure).toMatchObject({ kind: 'media', action: 'edit', tone: 'error' });
    expect(failure?.storedReason?.text).toContain('4 MB');
  });

  it('reads a send that may have landed as unconfirmed, whatever its code says', () => {
    const failure = readPlannerFailure(
      draft({
        status: 'failed',
        platforms: ['facebook'],
        publishError: 'Facebook may have published this post; check the page before retrying.',
        publishErrorCode: 'rate_limited',
      }),
    );
    expect(failure).toMatchObject({
      kind: 'unconfirmed',
      action: 'check_account',
      tone: 'unconfirmed',
      platform: 'facebook',
      storedReason: null,
    });
  });

  it('names the planner kinds by their code, and the rest through the shared reading', () => {
    expect(
      readPlannerFailure(
        draft({ status: 'failed', publishError: 'x', publishErrorCode: 'format_choice_needed' }),
      )?.kind,
    ).toBe('format_choice');
    expect(
      readPlannerFailure(
        draft({
          status: 'failed',
          publishError: 'x',
          publishErrorCode: 'media_aspect_out_of_range',
        }),
      )?.action,
    ).toBe('replace_media');
    const permission = readPlannerFailure(
      draft({ status: 'failed', publishError: '(#200) Requires pages_manage_posts permission' }),
    );
    expect(permission).toMatchObject({
      kind: 'meta_permission',
      action: 'reconnect_facebook',
      tone: 'error',
    });
  });
});

describe('readPrepublishFailure', () => {
  it('flags a draft whose only media is a video, before it can fail at the hour', () => {
    expect(readPrepublishFailure(draft(videoOnly))).toEqual({
      kind: 'format_choice',
      action: 'choose_format',
      tone: 'prepublish',
      platform: 'instagram',
      storedReason: null,
    });
  });

  it('flags an Instagram image outside 4:5 to 1.91:1, and not a square one', () => {
    expect(readPrepublishFailure(draft(tallImage))).toMatchObject({
      kind: 'aspect_ratio',
      action: 'replace_media',
      tone: 'prepublish',
    });
    expect(readPrepublishFailure(draft(squareImage))).toBeNull();
  });

  it('says nothing once the post is out, failed or still being made', () => {
    for (const status of ['published', 'failed', 'streaming', 'placeholder'] as const) {
      expect(readPrepublishFailure(draft({ ...videoOnly, status }))).toBeNull();
    }
  });

  it('reads each row of a group on its own platform', () => {
    const card = draft({
      platforms: ['tiktok', 'instagram'],
      groupMembers: [
        {
          backendDraftId: 'row-tiktok',
          platform: 'tiktok',
          status: 'draft',
          accountId: null,
          draft: draft({
            ...videoOnly,
            id: 'card::tiktok',
            platforms: ['tiktok'],
            format: 'VIDEO',
          }),
        },
        {
          backendDraftId: 'row-instagram',
          platform: 'instagram',
          status: 'draft',
          accountId: null,
          draft: draft({ ...tallImage, id: 'card::instagram' }),
        },
      ],
    } as Partial<OrganicCalendarDraft>);
    expect(readPrepublishFailure(card)).toMatchObject({
      kind: 'aspect_ratio',
      platform: 'instagram',
    });
  });
});

describe('readCardFailure', () => {
  it('prefers the failure the row already has over a decision it waits on', () => {
    const failed = draft({
      ...videoOnly,
      status: 'failed',
      publishError: 'TikTok limits how many posts an account can make in 24 hours',
      publishErrorCode: 'rate_limited',
      platforms: ['tiktok'],
    });
    expect(readCardFailure(failed)?.kind).toBe('rate_limited');
    expect(readCardFailure(draft(videoOnly))?.kind).toBe('format_choice');
    expect(readCardFailure(draft(squareImage))).toBeNull();
  });
});

describe('copy and labels', () => {
  it('has a reason and a next step for every kind, and a label for every action', () => {
    expect(plannerFailureCopy('unconfirmed')).toEqual([
      'plannerFailureUnconfirmedReason',
      'plannerFailureUnconfirmedNext',
    ]);
    expect(plannerFailureCopy('meta_permission')).toEqual([
      'publishFailureMetaPermissionReason',
      'publishFailureMetaPermissionNext',
    ]);
    expect(PLANNER_FAILURE_ACTION_LABEL.reschedule).toBe('plannerFailureActionReschedule');
  });

  it("uses the Backend's sentence only in the language it was written in", () => {
    const failure = readPlannerFailure(
      draft({
        status: 'failed',
        publishFailure: {
          kind: 'rate_limited',
          action: 'reschedule',
          platform: 'tiktok',
          locale: 'es',
          reason: 'TikTok limita cuántas publicaciones hace una cuenta en 24 horas.',
        },
      }),
    );
    if (!failure) throw new Error('expected a failure');
    expect(storedReasonFor(failure, 'es')).toBe(
      'TikTok limita cuántas publicaciones hace una cuenta en 24 horas.',
    );
    expect(storedReasonFor(failure, 'en')).toBeNull();
    expect(storedReasonFor({ ...failure, storedReason: null }, 'es')).toBeNull();
  });
});

describe('summarizePlannerFailures', () => {
  it('counts failures and decisions apart, and groups expired connections per platform', () => {
    const expired = (id: string) =>
      draft({
        id,
        status: 'failed',
        platforms: ['linkedin'],
        publishFailure: {
          kind: 'connection_expired',
          action: 'reconnect',
          platform: 'linkedin',
          locale: 'es',
          reason: 'Reconecta LinkedIn.',
        },
      });
    const summary = summarizePlannerFailures([
      expired('a'),
      expired('b'),
      draft({ id: 'c', status: 'failed', publishError: 'x', publishErrorCode: 'rate_limited' }),
      draft({ ...videoOnly, id: 'd' }),
      draft({ ...tallImage, id: 'e' }),
      draft({ id: 'f', status: 'scheduled' }),
    ]);
    expect(summary).toEqual({
      failed: 3,
      decisions: 2,
      decisionsPlatform: 'instagram',
      reconnect: [{ platform: 'linkedin', count: 2, draftIds: ['a', 'b'] }],
    });
  });

  it('names no single platform when the decisions are on more than one', () => {
    const summary = summarizePlannerFailures([
      draft({ ...videoOnly, id: 'd' }),
      draft({ ...videoOnly, id: 'g', platforms: ['facebook'] }),
    ]);
    expect(summary.decisions).toBe(2);
    expect(summary.decisionsPlatform).toBeNull();
  });
});

describe('suggestRescheduleDay', () => {
  it('suggests tomorrow, or the post day when that is later', () => {
    expect(suggestRescheduleDay('2026-12-30', '2026-12-29')).toBe('2026-12-31');
    expect(suggestRescheduleDay('2026-12-30', null)).toBe('2026-12-31');
    expect(suggestRescheduleDay('2026-12-31', '2026-12-31')).toBe('2027-01-01');
    expect(suggestRescheduleDay('2026-12-28', '2027-01-04')).toBe('2027-01-04');
  });
});

describe('accountPageUrl', () => {
  it("opens the account's own page when its handle is known", () => {
    expect(accountPageUrl('instagram', '@studio.demo')).toBe(
      'https://www.instagram.com/studio.demo/',
    );
    expect(accountPageUrl('tiktok', 'studio_demo')).toBe('https://www.tiktok.com/@studio_demo');
    expect(accountPageUrl('facebook', 'studiodemo')).toBe('https://www.facebook.com/studiodemo');
    expect(accountPageUrl('youtube', 'studiodemo')).toBe('https://www.youtube.com/@studiodemo');
  });

  it("falls back to the platform's home, and to nothing for an unknown platform", () => {
    expect(accountPageUrl('linkedin', 'studio-demo')).toBe('https://www.linkedin.com/');
    expect(accountPageUrl('instagram', null)).toBe('https://www.instagram.com/');
    expect(accountPageUrl('instagram', 'not a handle/../x')).toBe('https://www.instagram.com/');
    expect(accountPageUrl('pinterest', 'studio')).toBeNull();
  });
});
