import { describe, expect, it } from 'bun:test';
import {
  checkPublishability,
  draftFormatCandidates,
  plannerFieldPatchToContentJson,
  publishPlanDraftFromRow,
  resolvePlacement,
  resolvePublishPlan,
  retargetDraftPlatformRow,
} from '@continuum/contracts';
import { buildWeekDays } from '@/components/organic/primitives/calendar-utils';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { newDraftFieldPatch, publishPlanDraftFromCalendarDraft } from '@/lib/organic/publishPlan';
import en from '../../../messages/organic/en.json';
import es from '../../../messages/organic/es.json';
import ptBR from '../../../messages/organic/pt-BR.json';
import {
  buildPersistedDraftPayload,
  collapseDraftGroups,
  DEFAULT_TITLE_WORDS,
  defaultDraftTitleKind,
  isBlankManualDraft,
  isDayIdInWeekRange,
  isPersistedDraftRowLike,
  mapPersistedRowToCalendarEntry,
  normalizePersistedStatus,
  type PersistedOrganicDraftRow,
  resolvePersistedRowDayId,
} from './calendar-draft-persistence';

function makeDraft(partial: Partial<OrganicCalendarDraft> = {}): OrganicCalendarDraft {
  return {
    id: 'draft-1',
    title: 'Draft title',
    summary: 'Summary',
    timeLabel: '9:00 AM',
    dateLabel: 'Mon, Apr 20',
    status: 'draft',
    platforms: ['instagram'],
    format: 'Post',
    objective: 'Draft',
    captionPreview: 'Caption',
    tags: [],
    mediaCount: 1,
    ...partial,
  };
}

describe('calendar draft persistence utils', () => {
  it('carries the original inspiration permalink into the draft preview', () => {
    const days = buildWeekDays(new Date('2026-04-20T12:00:00'));
    const row: PersistedOrganicDraftRow = {
      id: 'inspired-1',
      status: 'draft',
      scheduled_date: '2026-04-21T16:00:00Z',
      slot_data: {
        dayId: '2026-04-21',
        generation: {
          source: 'competitor_inspiration',
          competitorInspiration: { permalink: 'https://www.instagram.com/p/original/' },
        },
      },
    };
    expect(mapPersistedRowToCalendarEntry(row, days)?.draft.inspirationSourceUrl).toBe(
      'https://www.instagram.com/p/original/',
    );
  });

  it('normalizes persisted statuses safely', () => {
    expect(normalizePersistedStatus('scheduled')).toBe('scheduled');
    expect(normalizePersistedStatus('published')).toBe('published');
    expect(normalizePersistedStatus('streaming')).toBe('draft');
    expect(normalizePersistedStatus(null)).toBe('draft');
  });

  it('preserves the placeholder status for text-checkpoint drafts', () => {
    // A Phase-1 checkpoint row lands as `placeholder` and may stay that way if the
    // terminal merge never promotes it; it must round-trip (not collapse to draft)
    // so the planned post renders on the grid.
    expect(normalizePersistedStatus('placeholder')).toBe('placeholder');

    const days = buildWeekDays(new Date('2026-04-20T12:00:00'));
    const row: PersistedOrganicDraftRow = {
      id: 'checkpoint-1',
      status: 'placeholder',
      scheduled_date: '2026-04-21',
      platform_account_id: 'acct-1',
      slot_data: {
        dayId: '2026-04-21',
        timeLabel: '9:00 AM',
        draftSnapshot: makeDraft({ id: 'local-cp', status: 'placeholder' }),
      },
    };

    const mapped = mapPersistedRowToCalendarEntry(row, days);
    expect(mapped).not.toBeNull();
    expect(mapped?.draft.status).toBe('placeholder');
  });

  it('builds persistence payload and normalizes transient status', () => {
    const payload = buildPersistedDraftPayload({
      brandId: '11111111-1111-4111-8111-111111111111',
      weekStartId: '2026-04-20',
      dayId: '2026-04-21',
      draft: makeDraft({ status: 'streaming', timeLabel: '1:00 PM' }),
      platformAccountIds: { instagram: 'acct-123' },
    });

    expect(payload.status).toBe('draft');
    expect(payload.platform).toBe('instagram');
    expect(payload.platform_account_id).toBe('acct-123');
    expect(payload.slot_data.dayId).toBe('2026-04-21');
    expect(payload.slot_data.weekStart).toBe('2026-04-20');
    expect(payload.slot_data.timeLabel).toBe('1:00 PM');
  });

  // scheduled_date is a full timestamptz written verbatim. Writing a bare day let
  // Postgres coerce it to midnight, which discarded the user's chosen time on every
  // autosave tick and made the panel render the draft back as "12:00 AM".
  it('writes an instant carrying the chip time, never a bare calendar day', () => {
    const payload = buildPersistedDraftPayload({
      brandId: '11111111-1111-4111-8111-111111111111',
      weekStartId: '2026-04-20',
      dayId: '2026-04-21',
      draft: makeDraft({ status: 'draft', timeLabel: '1:00 PM' }),
      timeZone: 'UTC',
    });

    expect(payload.scheduled_date).toBe('2026-04-21T13:00:00.000Z');
    expect(payload.slot_data.timeOfDay).toBe('13:00');
    expect(payload.slot_data.timeZone).toBe('UTC');
  });

  // The pause is read each time the Backend lists the post; a saved copy would outlive the lock.
  it('never writes the payment lock’s pause back into the row', () => {
    const payload = buildPersistedDraftPayload({
      brandId: '11111111-1111-4111-8111-111111111111',
      weekStartId: '2026-04-20',
      dayId: '2026-04-21',
      draft: makeDraft({
        status: 'scheduled',
        publishPause: { state: 'paused', label: 'En pausa hasta que se pague' },
      }),
      timeZone: 'UTC',
    });

    expect(JSON.stringify(payload)).not.toContain('En pausa');
  });

  it('resolves the chip time in the requested zone, not as UTC wall clock', () => {
    const payload = buildPersistedDraftPayload({
      brandId: '11111111-1111-4111-8111-111111111111',
      weekStartId: '2026-04-20',
      dayId: '2026-04-21',
      draft: makeDraft({ status: 'draft', timeLabel: '9:00 AM' }),
      timeZone: 'America/New_York',
    });

    // 09:00 EDT is 13:00Z. A UTC reading would have produced 09:00Z.
    expect(payload.scheduled_date).toBe('2026-04-21T13:00:00.000Z');
  });

  it('does NOT floor a past-dated draft forward — that would relocate backfilled work', () => {
    const payload = buildPersistedDraftPayload({
      brandId: '11111111-1111-4111-8111-111111111111',
      weekStartId: '2020-01-06',
      dayId: '2020-01-07',
      draft: makeDraft({ status: 'draft', timeLabel: '9:00 AM' }),
      timeZone: 'UTC',
    });

    expect(payload.scheduled_date).toBe('2020-01-07T09:00:00.000Z');
    expect(payload.scheduledDateFloored).toBe(false);
  });

  it('DOES floor a past-dated scheduled draft, so the publish poller cannot fire on arrival', () => {
    const payload = buildPersistedDraftPayload({
      brandId: '11111111-1111-4111-8111-111111111111',
      weekStartId: '2020-01-06',
      dayId: '2020-01-07',
      draft: makeDraft({ status: 'scheduled', timeLabel: '9:00 AM' }),
      timeZone: 'UTC',
    });

    expect(Date.parse(payload.scheduled_date)).toBeGreaterThan(Date.now());
    // Reported, so the autosave can tell the user their post moved instead of moving it silently.
    expect(payload.scheduledDateFloored).toBe(true);
  });

  it('reports no floor for a scheduled post whose time is still ahead', () => {
    const payload = buildPersistedDraftPayload({
      brandId: '11111111-1111-4111-8111-111111111111',
      weekStartId: '2099-01-05',
      dayId: '2099-01-06',
      draft: makeDraft({ status: 'scheduled', timeLabel: '9:00 AM' }),
      timeZone: 'UTC',
    });

    expect(payload.scheduled_date).toBe('2099-01-06T09:00:00.000Z');
    expect(payload.scheduledDateFloored).toBe(false);
  });

  it('maps persisted rows back into calendar entries', () => {
    const days = buildWeekDays(new Date('2026-04-20T12:00:00'));
    const row: PersistedOrganicDraftRow = {
      id: 'backend-1',
      status: 'scheduled',
      scheduled_date: '2026-04-21',
      platform_account_id: 'acct-99',
      instagram_post_id: 'ig-post-1',
      slot_data: {
        dayId: '2026-04-21',
        timeLabel: '5:00 PM',
        draftSnapshot: {
          id: 'local-123',
          title: 'Saved title',
          summary: 'Saved summary',
          status: 'scheduled',
          platforms: ['instagram'],
          format: 'Carousel',
          objective: 'Awareness',
          captionPreview: 'Saved caption',
          tags: ['launch'],
          mediaCount: 2,
        },
      },
    };

    const mapped = mapPersistedRowToCalendarEntry(row, days);
    expect(mapped).not.toBeNull();
    expect(mapped?.dayId).toBe('2026-04-21');
    expect(mapped?.draft.id).toBe('local-123');
    expect(mapped?.draft.backendDraftId).toBe('backend-1');
    expect(mapped?.draft.status).toBe('scheduled');
    expect(mapped?.draft.timeLabel).toBe('5:00 PM');
    expect(mapped?.draft.mediaCount).toBe(2);
  });

  it('tags pre-minted agent/mcp rows as agent-origin (server-owned) from slot_data.origin', () => {
    const days = buildWeekDays(new Date('2026-04-20T12:00:00'));
    const agentRow: PersistedOrganicDraftRow = {
      id: 'agent-1',
      status: 'placeholder',
      scheduled_date: '2026-04-21',
      platform_account_id: 'acct-1',
      slot_data: { dayId: '2026-04-21', platform: 'instagram', origin: 'agent' },
    };
    expect(mapPersistedRowToCalendarEntry(agentRow, days)?.draft.origin).toBe('agent');

    const mcpRow: PersistedOrganicDraftRow = {
      ...agentRow,
      id: 'mcp-1',
      slot_data: { dayId: '2026-04-21', origin: 'mcp' },
    };
    expect(mapPersistedRowToCalendarEntry(mcpRow, days)?.draft.origin).toBe('agent');

    const manualRow: PersistedOrganicDraftRow = {
      ...agentRow,
      id: 'manual-1',
      slot_data: {
        dayId: '2026-04-21',
        draftSnapshot: { id: 'l', status: 'draft', origin: 'manual' },
      },
    };
    expect(mapPersistedRowToCalendarEntry(manualRow, days)?.draft.origin).toBe('manual');
  });

  it('maps the authoritative media_stage column onto the draft', () => {
    const days = buildWeekDays(new Date('2026-04-20T12:00:00'));
    const row: PersistedOrganicDraftRow = {
      id: 'stage-1',
      status: 'draft',
      scheduled_date: '2026-04-21',
      platform_account_id: 'acct-1',
      media_stage: 'storyboard_ready',
      slot_data: { dayId: '2026-04-21' },
    };
    expect(mapPersistedRowToCalendarEntry(row, days)?.draft.mediaStage).toBe('storyboard_ready');
  });

  it('shows attached media even when the stamped stage predates it', () => {
    const days = buildWeekDays(new Date('2026-04-20T12:00:00'));
    const row: PersistedOrganicDraftRow = {
      id: 'stale-stamp',
      status: 'draft',
      scheduled_date: '2026-04-21',
      platform_account_id: 'acct-1',
      media_stage: 'text_only',
      slot_data: { dayId: '2026-04-21' },
      content_json: {
        schedule: { dayId: '2026-04-21' },
        publishingAssets: [{ storagePath: 'brand/asset/image.jpeg' }],
      },
    };
    expect(mapPersistedRowToCalendarEntry(row, days)?.draft.mediaStage).toBe('realized');
    const rendering = { ...row, id: 'regenerating', media_stage: 'realizing' };
    expect(mapPersistedRowToCalendarEntry(rendering, days)?.draft.mediaStage).toBe('realizing');
  });

  it('derives a media_stage fallback from content_json when the column is null (legacy rows)', () => {
    const days = buildWeekDays(new Date('2026-04-20T12:00:00'));
    const realizedRow: PersistedOrganicDraftRow = {
      id: 'legacy-realized',
      status: 'draft',
      scheduled_date: '2026-04-21',
      platform_account_id: 'acct-1',
      media_stage: null,
      slot_data: { dayId: '2026-04-21' },
      content_json: {
        schedule: { dayId: '2026-04-21' },
        publishingAssets: [{ storagePath: 'p/1.jpg' }],
      },
    };
    expect(mapPersistedRowToCalendarEntry(realizedRow, days)?.draft.mediaStage).toBe('realized');

    const textOnlyRow: PersistedOrganicDraftRow = {
      ...realizedRow,
      id: 'legacy-text',
      content_json: { schedule: { dayId: '2026-04-21' } },
    };
    expect(mapPersistedRowToCalendarEntry(textOnlyRow, days)?.draft.mediaStage).toBe('text_only');
  });

  it('checks day id range within a week', () => {
    expect(isDayIdInWeekRange('2026-04-20', '2026-04-20')).toBe(true);
    expect(isDayIdInWeekRange('2026-04-26', '2026-04-20')).toBe(true);
    expect(isDayIdInWeekRange('2026-04-27', '2026-04-20')).toBe(false);
    expect(isDayIdInWeekRange('invalid', '2026-04-20')).toBe(false);
  });

  it('writes the canonical client_key (clientKey, else the local id) into the payload', () => {
    const withKey = buildPersistedDraftPayload({
      brandId: 'b',
      weekStartId: '2026-04-20',
      dayId: '2026-04-21',
      draft: makeDraft({ id: 'draft-x', clientKey: 'ck-stable' }),
    });
    expect(withKey.client_key).toBe('ck-stable');

    const noKey = buildPersistedDraftPayload({
      brandId: 'b',
      weekStartId: '2026-04-20',
      dayId: '2026-04-21',
      draft: makeDraft({ id: 'draft-x' }),
    });
    expect(noKey.client_key).toBe('draft-x');
  });

  it('stamps clientKey from the client_key column (fallback: the mapped local id)', () => {
    const days = buildWeekDays(new Date('2026-04-20T12:00:00'));
    const row: PersistedOrganicDraftRow = {
      id: 'be-1',
      status: 'draft',
      scheduled_date: '2026-04-21',
      platform_account_id: 'a',
      client_key: 'ck-123',
      slot_data: { dayId: '2026-04-21' },
    };
    expect(mapPersistedRowToCalendarEntry(row, days)?.draft.clientKey).toBe('ck-123');

    const noKeyRow: PersistedOrganicDraftRow = { ...row, client_key: null };
    // No column + no placementId -> mapSlotDataDraftId falls back to rowId, so the
    // clientKey converges on the row id (still stable for that row).
    expect(mapPersistedRowToCalendarEntry(noKeyRow, days)?.draft.clientKey).toBe('be-1');
  });
});

describe('mapPersistedRowToCalendarEntry — generated drafts (content_json shape)', () => {
  const days = buildWeekDays(new Date('2026-06-01T12:00:00'));

  const generatedRow = (): PersistedOrganicDraftRow => ({
    id: 'row-1',
    status: 'draft',
    scheduled_date: '2026-06-01 11:00:00+00',
    platform_account_id: 'acct-1',
    content_plan_id: '11111111-1111-1111-1111-111111111111',
    slot_data: {
      slotId: 'spec-1',
      schedule: { dayId: '2026-06-01', timeOfDay: 'morning', postIndex: 0 },
      platform: { name: 'instagram', accountId: 'acct-1' },
      strategy: { objective: 'save' },
      contentPlan: { titleTopic: 'Glass skin', type: 'Reel', format: 'carousel' },
    },
    content_json: {
      placementId: 'spec-1',
      schedule: { dayId: '2026-06-01', scheduledAt: '2026-06-01T11:00:00.000Z' },
      platform: { name: 'instagram', accountId: 'acct-1' },
      content: { titleTopic: 'Glass skin routine', format: 'carousel', objective: 'save' },
      copy: { caption: 'Your 3-step glass skin routine' },
      creative: { mediaSuggestion: { assetUrl: 'https://signed/img.png', kind: 'carousel' } },
    },
  });

  it('places a generated draft on the grid and reads content from content_json', () => {
    const entry = mapPersistedRowToCalendarEntry(generatedRow(), days);
    expect(entry).not.toBeNull();
    expect(entry?.dayId).toBe('2026-06-01');
    expect(entry?.draft.title).toBe('Glass skin routine');
    expect(entry?.draft.captionPreview).toBe('Your 3-step glass skin routine');
    expect(entry?.draft.format).toBe('carousel');
    expect(entry?.draft.platforms).toEqual(['instagram']);
    expect(entry?.draft.timeLabel).toBe('11:00 AM');
    expect(entry?.draft.contentPlanId).toBe('11111111-1111-1111-1111-111111111111');
    expect(entry?.draft.mediaSuggestion?.assetUrl).toBe('https://signed/img.png');
  });

  it('reads the reason a scheduled publish stopped retrying from content_json.publishError', () => {
    const row = { ...generatedRow(), status: 'failed' };
    (row.content_json as Record<string, unknown>).publishError =
      '(#10) Application does not have permission for this action';
    const entry = mapPersistedRowToCalendarEntry(row, days);
    expect(entry?.draft.status).toBe('failed');
    expect(entry?.draft.publishError).toBe(
      '(#10) Application does not have permission for this action',
    );
  });

  it("reads the Backend's failure notice and code, and drops a malformed notice", () => {
    const row = { ...generatedRow(), status: 'failed' };
    const content = row.content_json as Record<string, unknown>;
    content.publishError = 'token expired';
    content.publishErrorCode = 'connection_expired';
    content.publishFailure = {
      kind: 'connection_expired',
      action: 'reconnect',
      platform: 'linkedin',
      locale: 'es',
      reason: 'Reconecta LinkedIn y vuelve a programar la publicación.',
    };
    const entry = mapPersistedRowToCalendarEntry(row, days);
    expect(entry?.draft.publishErrorCode).toBe('connection_expired');
    expect(entry?.draft.publishFailure).toMatchObject({ kind: 'connection_expired', locale: 'es' });

    content.publishFailure = { kind: 'made_up', action: 'reconnect' };
    expect(mapPersistedRowToCalendarEntry(row, days)?.draft.publishFailure).toBeUndefined();
  });

  it('reads the payment lock’s pause on a scheduled post, and drops a malformed one', () => {
    const row = {
      ...generatedRow(),
      status: 'scheduled',
      publish_pause: { state: 'paused', label: 'En pausa hasta que se pague' },
    };
    expect(mapPersistedRowToCalendarEntry(row, days)?.draft.publishPause).toEqual({
      state: 'paused',
      label: 'En pausa hasta que se pague',
    });

    const sentBack = { ...generatedRow(), publish_pause: { state: 'needs_new_time', label: 'x' } };
    expect(mapPersistedRowToCalendarEntry(sentBack, days)?.draft.publishPause?.state).toBe(
      'needs_new_time',
    );
    // The chip's short form, when the Backend sends one; anything else is left out.
    const withShort = {
      ...generatedRow(),
      publish_pause: { state: 'needs_new_time', label: 'long', short: 'Elige una nueva fecha' },
    };
    expect(mapPersistedRowToCalendarEntry(withShort, days)?.draft.publishPause).toEqual({
      state: 'needs_new_time',
      label: 'long',
      short: 'Elige una nueva fecha',
    });
    const badShort = {
      ...generatedRow(),
      publish_pause: { state: 'needs_new_time', label: 'long', short: 7 },
    };
    expect(mapPersistedRowToCalendarEntry(badShort, days)?.draft.publishPause).toEqual({
      state: 'needs_new_time',
      label: 'long',
    });

    for (const bad of [{ state: 'made_up', label: 'x' }, { state: 'paused' }, 'paused', null]) {
      const malformed = { ...generatedRow(), publish_pause: bad };
      expect(mapPersistedRowToCalendarEntry(malformed, days)?.draft.publishPause).toBeUndefined();
    }
    expect(
      mapPersistedRowToCalendarEntry(generatedRow(), days)?.draft.publishPause,
    ).toBeUndefined();
  });

  it('reads where in Live a draft was placed from, and drops a malformed origin', () => {
    const row = generatedRow();
    const content = row.content_json as Record<string, unknown>;
    expect(mapPersistedRowToCalendarEntry(row, days)?.draft.liveOrigin).toBeUndefined();
    content.liveOrigin = {
      surface: 'creative_card',
      canvasId: '00000000-0000-4000-8000-0000000000c1',
      chatSessionId: 'session-example-1',
      moduleId: null,
      projectName: 'Proyecto de ejemplo',
    };
    expect(mapPersistedRowToCalendarEntry(row, days)?.draft.liveOrigin).toMatchObject({
      surface: 'creative_card',
      projectName: 'Proyecto de ejemplo',
    });
    content.liveOrigin = { surface: 'somewhere' };
    expect(mapPersistedRowToCalendarEntry(row, days)?.draft.liveOrigin).toBeUndefined();
  });

  it('reads who confirmed a send that ended unconfirmed', () => {
    const row = { ...generatedRow(), status: 'published' };
    (row.content_json as Record<string, unknown>).deliveryConfirmation = {
      by: 'person',
      at: '2026-12-29T19:06:00.000Z',
      postId: null,
    };
    expect(mapPersistedRowToCalendarEntry(row, days)?.draft.deliveryConfirmation).toEqual({
      by: 'person',
      at: '2026-12-29T19:06:00.000Z',
      postId: null,
    });
  });

  it('resolves the day from scheduled_date when no dayId is present', () => {
    const row = generatedRow();
    (row.slot_data as Record<string, unknown>).schedule = {};
    (row.content_json as Record<string, unknown>).schedule = {};
    const entry = mapPersistedRowToCalendarEntry(row, days);
    expect(entry?.dayId).toBe('2026-06-01');
  });

  it('resolves a bare scheduled instant in the saved brand timezone', () => {
    const row = generatedRow();
    row.scheduled_date = '2026-06-01T01:00:00.000Z';
    row.slot_data = { timeZone: 'America/Denver' };
    (row.content_json as Record<string, unknown>).schedule = {};
    expect(resolvePersistedRowDayId(row)).toBe('2026-05-31');
  });

  it('files an agent post at 6 PM in the brand zone on that day, not the UTC day', () => {
    // Marca Topacio: an MCP draft for 6 PM Dec 8 Mexico City is 00:00Z Dec 9, and the
    // backend stamped content_json.schedule.dayId with that UTC day.
    const row: PersistedOrganicDraftRow = {
      id: 'agent-6pm',
      status: 'scheduled',
      scheduled_date: '2026-12-09 00:00:00+00',
      platform_account_id: 'acct-1',
      slot_data: { origin: 'mcp' },
      content_json: {
        schedule: { dayId: '2026-12-09', timeOfDay: null, scheduledAt: '2026-12-09T00:00:00.000Z' },
      },
    };
    const days = buildWeekDays(new Date('2026-12-07T12:00:00'));
    const entry = mapPersistedRowToCalendarEntry(row, days, 'America/Mexico_City');
    expect(entry?.dayId).toBe('2026-12-08');
    expect(entry?.draft.timeLabel).toBe('6:00 PM');
  });

  it('leaves contentPlanId null for non-bulk (ad-hoc) drafts', () => {
    const row = generatedRow();
    row.content_plan_id = null;
    const entry = mapPersistedRowToCalendarEntry(row, days);
    expect(entry?.draft.contentPlanId).toBeNull();
  });

  it('restores durable publishingAssets from content_json (no draftSnapshot)', () => {
    const row = generatedRow();
    (row.content_json as Record<string, unknown>).publishingAssets = [
      {
        role: 'primary',
        kind: 'image',
        assetId: 'asset-1',
        bucket: 'brand-profile-assets',
        storagePath: 'b/p/1.png',
        storageUrl: 'https://signed/1.png',
        slideIndex: 1,
      },
      {
        role: 'slide_2',
        kind: 'image',
        assetId: 'asset-2',
        bucket: 'brand-profile-assets',
        storagePath: 'b/p/2.png',
        storageUrl: 'https://signed/2.png',
        slideIndex: 2,
      },
    ];
    const entry = mapPersistedRowToCalendarEntry(row, days);
    expect(entry?.draft.publishingAssets).toHaveLength(2);
    expect(entry?.draft.publishingAssets?.[0].storageUrl).toBe('https://signed/1.png');
    expect(entry?.draft.publishingAssets?.[0].assetId).toBe('asset-1');
    expect(entry?.draft.publishingAssets?.[0].bucket).toBe('brand-profile-assets');
    expect(entry?.draft.publishingAssets?.[0].storagePath).toBe('b/p/1.png');
  });

  it('falls back to mediaSuggestion.url/signedUrl when assetUrl is absent', () => {
    const row = generatedRow();
    (row.content_json as Record<string, unknown>).creative = {
      mediaSuggestion: { kind: 'static', signedUrl: 'https://signed/legacy.png' },
    };
    const entry = mapPersistedRowToCalendarEntry(row, days);
    expect(entry?.draft.mediaSuggestion?.assetUrl).toBe('https://signed/legacy.png');
  });

  it('preserves locked UGC character and product references for review', () => {
    const row = generatedRow();
    (row.content_json as Record<string, unknown>).creative = {
      mediaSuggestion: {
        kind: 'video',
        ugc: {
          references: [
            { assetId: 'character-1', role: 'character', source: 'generated_anchor' },
            { assetId: 'product-1', role: 'product', source: 'library' },
          ],
          sceneCount: 4,
          targetDurationSeconds: 20,
          captionsEnabled: true,
        },
      },
    };
    const entry = mapPersistedRowToCalendarEntry(row, days);
    expect(entry?.draft.mediaSuggestion?.ugc?.references).toEqual([
      { assetId: 'character-1', role: 'character', source: 'generated_anchor' },
      { assetId: 'product-1', role: 'product', source: 'library' },
    ]);
  });

  it('carries the hyperframe sub-object through from content_json', () => {
    const row = generatedRow();
    (row.content_json as Record<string, unknown>).content = {
      titleTopic: 'Glass skin routine',
      format: 'HyperFrame',
      objective: 'save',
    };
    (row.content_json as Record<string, unknown>).creative = {
      mediaSuggestion: {
        mimeType: 'text/html',
        url: 'compositions/brand/hf_123/index.html',
        hyperframe: {
          generated: true,
          compositionId: 'hf_123',
          bucket: 'hyperframes-compositions',
          htmlPath: 'compositions/brand/hf_123/index.html',
          coverImageUrl: 'https://signed/cover.png',
          coverPath: 'compositions/brand/hf_123/cover.png',
          mp4Status: 'pending',
        },
      },
    };
    const entry = mapPersistedRowToCalendarEntry(row, days);
    expect(entry).not.toBeNull();
    expect(entry?.draft.format).toBe('HyperFrame');
    expect(entry?.draft.mediaSuggestion?.hyperframe?.compositionId).toBe('hf_123');
    expect(entry?.draft.mediaSuggestion?.hyperframe?.htmlPath).toBe(
      'compositions/brand/hf_123/index.html',
    );
    expect(entry?.draft.mediaSuggestion?.hyperframe?.coverImageUrl).toBe(
      'https://signed/cover.png',
    );
    expect(entry?.draft.mediaSuggestion?.hyperframe?.mp4Status).toBe('pending');
    expect(entry?.draft.mediaSuggestion?.hyperframe?.generated).toBe(true);
  });

  it('threads the mediaSuggestion bucket onto restored publishing assets lacking bucket/assetId', () => {
    const row = generatedRow();
    (row.content_json as Record<string, unknown>).creative = {
      mediaSuggestion: {
        kind: 'static',
        bucket: 'brand-profile-assets',
        url: 'organic/d/final.png',
      },
    };
    (row.content_json as Record<string, unknown>).publishingAssets = [
      { role: 'primary', kind: 'image', storagePath: 'organic/d/final.png', storageUrl: '' },
      {
        role: 'slide_2',
        kind: 'image',
        bucket: 'other-bucket',
        storagePath: 'organic/d/2.png',
        storageUrl: '',
      },
    ];
    const entry = mapPersistedRowToCalendarEntry(row, days);
    // The bucketless row inherits the draft's durable mediaSuggestion bucket so it
    // can enter the preview's re-sign filter; rows naming their own bucket keep it.
    expect(entry?.draft.publishingAssets?.[0].bucket).toBe('brand-profile-assets');
    expect(entry?.draft.publishingAssets?.[1].bucket).toBe('other-bucket');
  });

  it('restores the persisted storyboard preview frames from content_json', () => {
    const row = generatedRow();
    (row.content_json as Record<string, unknown>).creative = {
      mediaSuggestion: {
        mediaStatus: 'pending',
        storyboard: [
          {
            role: 'primary',
            bucket: 'brand-profile-assets',
            storagePath: 'organic/d/preview/1.png',
            storageUrl: 'https://signed/preview-1.png',
            format: 'carousel',
          },
        ],
      },
    };
    const entry = mapPersistedRowToCalendarEntry(row, days);
    expect(entry?.draft.mediaSuggestion?.storyboard).toHaveLength(1);
    expect(entry?.draft.mediaSuggestion?.storyboard?.[0].storageUrl).toBe(
      'https://signed/preview-1.png',
    );
    expect(entry?.draft.mediaSuggestion?.storyboard?.[0].storagePath).toBe(
      'organic/d/preview/1.png',
    );
    expect(entry?.draft.mediaSuggestion?.storyboard?.[0].bucket).toBe('brand-profile-assets');
  });
});

// content_json is canonical for copy — it is what the publisher and the scheduled
// worker read, and planner manual edits persist there. The captionPreview shown on
// the grid must agree with what will actually publish.
describe('mapPersistedRowToCalendarEntry — captionPreview precedence', () => {
  const days = buildWeekDays(new Date('2026-04-20T12:00:00'));

  const rowWith = (parts: {
    placementCaption?: string;
    snapshotCaption?: string;
    slotCaption?: string;
  }): PersistedOrganicDraftRow => ({
    id: 'caption-1',
    status: 'draft',
    scheduled_date: '2026-04-21',
    platform_account_id: 'acct-1',
    slot_data: {
      dayId: '2026-04-21',
      ...(parts.slotCaption ? { caption: parts.slotCaption } : {}),
      ...(parts.snapshotCaption
        ? { draftSnapshot: makeDraft({ captionPreview: parts.snapshotCaption }) }
        : {}),
    },
    ...(parts.placementCaption
      ? { content_json: { copy: { caption: parts.placementCaption } } }
      : {}),
  });

  it('prefers refined content_json copy over a stale snapshot', () => {
    const entry = mapPersistedRowToCalendarEntry(
      rowWith({
        placementCaption: 'Refined caption',
        snapshotCaption: 'Stale caption',
        slotCaption: 'Slot caption',
      }),
      days,
    );
    expect(entry?.draft.captionPreview).toBe('Refined caption');
  });

  it('falls back to the snapshot when content_json carries no copy', () => {
    const entry = mapPersistedRowToCalendarEntry(
      rowWith({ snapshotCaption: 'Snapshot caption', slotCaption: 'Slot caption' }),
      days,
    );
    expect(entry?.draft.captionPreview).toBe('Snapshot caption');
  });

  it('falls back to slot_data.caption when neither refined copy nor snapshot exists', () => {
    const entry = mapPersistedRowToCalendarEntry(rowWith({ slotCaption: 'Slot caption' }), days);
    expect(entry?.draft.captionPreview).toBe('Slot caption');
  });
});

// #235: a multi-platform post is N sibling rows sharing a group_id. Without collapsing
// them the planner renders N identical cards — the whole visible symptom of the feature
// being unimplemented.
describe('collapseDraftGroups', () => {
  const days = buildWeekDays(new Date('2026-06-01T12:00:00'));
  const GROUP_ID = '22222222-2222-2222-2222-222222222222';

  const siblingRow = (
    platform: string,
    overrides: Partial<PersistedOrganicDraftRow> = {},
  ): PersistedOrganicDraftRow => ({
    id: `row-${platform}`,
    status: 'draft',
    scheduled_date: '2026-06-01 11:00:00+00',
    platform_account_id: `acct-${platform}`,
    // The source keeps its bare client_key; siblings carry the derived suffix. That is
    // how the collapse identifies which row the autosave still converges on.
    client_key: platform === 'instagram' ? 'post-abc' : `post-abc::${platform}`,
    group_id: GROUP_ID,
    slot_data: {
      placementId: `placement-${platform}`,
      dayId: '2026-06-01',
      platform: { name: platform, accountId: `acct-${platform}` },
      draftSnapshot: {
        id: `placement-${platform}`,
        title: 'One post, three destinations',
        platforms: [platform],
        captionPreview: 'Shared copy',
      },
    },
    ...overrides,
  });

  const mapRows = (rows: PersistedOrganicDraftRow[]) =>
    rows
      .map((row) => mapPersistedRowToCalendarEntry(row, days))
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  it('collapses three grouped rows into one entry with three platforms and three members', () => {
    // Deliberately out of canonical order: Supabase does not promise a row order, so
    // the collapse must impose one or the card's badges reshuffle between refetches.
    const entries = collapseDraftGroups(
      mapRows([siblingRow('linkedin'), siblingRow('instagram'), siblingRow('facebook')]),
    );

    expect(entries).toHaveLength(1);
    expect(entries[0].draft.platforms).toEqual(['instagram', 'facebook', 'linkedin']);
    expect(entries[0].draft.groupId).toBe(GROUP_ID);
    expect(entries[0].draft.groupMembers).toHaveLength(3);
    expect(entries[0].draft.groupMembers?.map((member) => member.platform)).toEqual([
      'instagram',
      'facebook',
      'linkedin',
    ]);
    expect(entries[0].draft.groupMembers?.map((member) => member.backendDraftId)).toEqual([
      'row-instagram',
      'row-facebook',
      'row-linkedin',
    ]);
  });

  it('keeps the source row as the collapsed representative', () => {
    const entries = collapseDraftGroups(
      mapRows([siblingRow('facebook'), siblingRow('linkedin'), siblingRow('instagram')]),
    );

    // The FE autosave keys on client_key: collapsing onto a sibling would send every
    // subsequent edit to the wrong row.
    expect(entries[0].draft.clientKey).toBe('post-abc');
    expect(entries[0].draft.backendDraftId).toBe('row-instagram');
  });

  it('passes ungrouped rows through untouched', () => {
    const plain = mapRows([
      { ...siblingRow('instagram'), id: 'row-a', group_id: null, client_key: 'plain-a' },
      { ...siblingRow('linkedin'), id: 'row-b', group_id: null, client_key: 'plain-b' },
    ]);
    const entries = collapseDraftGroups(plain);

    expect(entries).toHaveLength(2);
    expect(entries.map((entry) => entry.draft.platforms)).toEqual([['instagram'], ['linkedin']]);
    expect(entries[0].draft.groupId).toBeNull();
    // Still a group of one, so consumers never branch on "not grouped".
    expect(entries[0].draft.groupMembers).toHaveLength(1);
  });

  it('does NOT collapse a group split across two days', () => {
    // Siblings can be rescheduled apart. Merging them across days would make one of
    // the days silently lose its post.
    const entries = collapseDraftGroups(
      mapRows([
        siblingRow('instagram'),
        siblingRow('linkedin', {
          scheduled_date: '2026-06-02 11:00:00+00',
          slot_data: {
            placementId: 'placement-linkedin',
            dayId: '2026-06-02',
            platform: { name: 'linkedin', accountId: 'acct-linkedin' },
            draftSnapshot: { id: 'placement-linkedin', platforms: ['linkedin'] },
          },
        }),
      ]),
    );

    expect(entries).toHaveLength(2);
    expect(entries.map((entry) => entry.dayId).sort()).toEqual(['2026-06-01', '2026-06-02']);
    expect(entries.map((entry) => entry.draft.platforms)).toEqual([['instagram'], ['linkedin']]);
  });
});

describe('field-edit read derivations', () => {
  const days = () => buildWeekDays(new Date('2026-04-20T12:00:00'));

  function rowWith(overrides: Partial<PersistedOrganicDraftRow>): PersistedOrganicDraftRow {
    return {
      id: 'backend-derive-1',
      status: 'draft',
      scheduled_date: '2026-04-21T00:00:00+00:00',
      platform_account_id: 'acct-1',
      slot_data: { dayId: '2026-04-21' },
      ...overrides,
    };
  }

  // hasCopy used to mean "content_json is non-empty", so a hand-typed caption left
  // the COPY chip unchecked while a media-only attach checked it with no copy at all.
  it('hasCopy is true for a hand-typed caption in content_json', () => {
    const mapped = mapPersistedRowToCalendarEntry(
      rowWith({ content_json: { copy: { caption: 'typed by a human' } } }),
      days(),
    );
    expect(mapped?.draft.hasCopy).toBe(true);
    expect(mapped?.draft.captionPreview).toBe('typed by a human');
  });

  it('hasCopy is FALSE for a non-empty content_json that carries no caption', () => {
    const mapped = mapPersistedRowToCalendarEntry(
      rowWith({ content_json: { publishingAssets: [{ role: 'single' }] } }),
      days(),
    );
    expect(mapped?.draft.hasCopy).toBe(false);
  });

  it('hasCopy still recognizes a legacy caption stored only in slot_data', () => {
    const mapped = mapPersistedRowToCalendarEntry(
      rowWith({ slot_data: { dayId: '2026-04-21', caption: 'legacy manual copy' } }),
      days(),
    );
    expect(mapped?.draft.hasCopy).toBe(true);
  });

  // The row an approved plan leaves behind: status approved, content_json NULL, a brief.
  it('reads an approved plan placement with no copy as its brief, not an empty "Saved draft"', () => {
    const brief = 'Why typing invoices by hand costs a day a week';
    const mapped = mapPersistedRowToCalendarEntry(
      rowWith({
        status: 'approved',
        media_stage: 'text_only',
        content_json: null,
        slot_data: { dayId: '2026-04-21', brief, format: 'carousel', platform: 'linkedin' },
      }),
      days(),
    );
    expect(mapped?.draft.title).toBe(brief);
    expect(mapped?.draft.brief).toBe(brief);
    expect(mapped?.draft.hasCopy).toBe(false);
    expect(mapped?.draft.status).toBe('draft');
  });

  // The publisher reads the snapshot's format first (a format edit rewrites it too), so a
  // preview that read content first showed a carousel for a post that goes out as a reel.
  it("format follows the publisher's order: the snapshot's format first", () => {
    const mapped = mapPersistedRowToCalendarEntry(
      rowWith({
        content_json: { content: { format: 'Carousel' } },
        slot_data: {
          dayId: '2026-04-21',
          draftSnapshot: makeDraft({ format: 'Reel' }),
        },
      }),
      days(),
    );
    expect(mapped?.draft.format).toBe('Reel');
  });

  it('hashtags prefer content_json over a stale draftSnapshot', () => {
    const mapped = mapPersistedRowToCalendarEntry(
      rowWith({
        content_json: { copy: { hashtags: { high: ['#fresh'] } } },
        slot_data: {
          dayId: '2026-04-21',
          draftSnapshot: { ...makeDraft(), hashtags: { high: ['#stale'] } },
        },
      }),
      days(),
    );
    expect(mapped?.draft.hashtags?.high).toEqual(['#fresh']);
  });

  it('carries the per-platform publish options saved on content_json onto the draft', () => {
    const publishOptions = {
      instagram: { firstComment: 'Link in bio', thumbnail: { offsetMs: 2500 } },
      tiktok: { aiGenerated: true },
    };
    const mapped = mapPersistedRowToCalendarEntry(
      rowWith({ content_json: { publishOptions } }),
      days(),
    );
    expect(mapped?.draft.publishOptions).toEqual(publishOptions);
  });

  it('drops a malformed publish options map rather than handing publish a guess', () => {
    const mapped = mapPersistedRowToCalendarEntry(
      rowWith({ content_json: { publishOptions: { instagram: { firstComment: 7 } } } }),
      days(),
    );
    expect(mapped?.draft.publishOptions).toBeUndefined();
  });

  it('creative direction falls back to content_json for an agent draft', () => {
    const mapped = mapPersistedRowToCalendarEntry(
      rowWith({ content_json: { creative: { creativeDirectionPrompt: 'moody, wide' } } }),
      days(),
    );
    expect(mapped?.draft.creativeDirectionPrompt).toBe('moody, wide');
  });

  // The "12:00 AM" report: a midnight-UTC timestamptz with a real time recorded
  // alongside it used to render as midnight because the label was sliced from the
  // ISO string's literal HH:MM.
  it('timeLabel reads the recorded time of day, not the instant s UTC wall clock', () => {
    const mapped = mapPersistedRowToCalendarEntry(
      rowWith({
        scheduled_date: '2026-04-21T00:00:00+00:00',
        content_json: { schedule: { timeOfDay: '17:30' } },
      }),
      days(),
    );
    expect(mapped?.draft.timeLabel).toBe('5:30 PM');
  });

  it('timeLabel prefers slot_data timeOfDay over a display label', () => {
    const mapped = mapPersistedRowToCalendarEntry(
      rowWith({ slot_data: { dayId: '2026-04-21', timeOfDay: '13:45', timeLabel: '9:00 AM' } }),
      days(),
    );
    expect(mapped?.draft.timeLabel).toBe('1:45 PM');
  });

  it('timeLabel derives from the instant in the recorded zone when nothing else is stored', () => {
    const mapped = mapPersistedRowToCalendarEntry(
      rowWith({
        scheduled_date: '2026-04-21T13:00:00.000Z',
        slot_data: { dayId: '2026-04-21', timeZone: 'UTC' },
      }),
      days(),
    );
    expect(mapped?.draft.timeLabel).toBe('1:00 PM');
  });
});

// The field-edit route writes a platform change with the contract's retargetDraftPlatformRow;
// the planner's mapping must read that row back on the new platform.
describe("retargetDraftPlatformRow (the field route's platform write)", () => {
  it('rewrites every platform field the create path stamps, keeping the rest of slot_data', () => {
    const slotData = {
      dayId: '2026-04-21',
      timeLabel: '9:00 AM',
      platform: 'facebook',
      draftSnapshot: { id: 'draft-1', platforms: ['facebook'], targetAccountId: 'acct-fb' },
    };
    // The account lives only in the column: the snapshot's copy is removed, never rewritten.
    expect(retargetDraftPlatformRow(slotData, 'instagram', 'acct-ig')).toEqual({
      platform: 'instagram',
      platform_account_id: 'acct-ig',
      slot_data: {
        dayId: '2026-04-21',
        timeLabel: '9:00 AM',
        platform: 'instagram',
        draftSnapshot: { id: 'draft-1', platforms: ['instagram'] },
      },
    });
  });

  it('keeps an agent row snapshot-free and its { name } platform shape', () => {
    const patch = retargetDraftPlatformRow(
      { dayId: '2026-04-21', platform: { name: 'facebook', placement: 'feed' } },
      'tiktok',
      null,
    );
    expect(patch.platform_account_id).toBeNull();
    expect(patch.slot_data).toEqual({
      dayId: '2026-04-21',
      platform: { name: 'tiktok', placement: 'feed' },
    });
  });

  // The defect: the drop restamped the store, the refetch read the row, and the card went
  // back to its old row. Whatever the patch writes must map back to the new platform.
  it('maps back onto the new platform at the next refetch', () => {
    const days = buildWeekDays(new Date('2026-04-20T12:00:00'));
    const rowFor = (slotData: Record<string, unknown>): PersistedOrganicDraftRow => {
      const patch = retargetDraftPlatformRow(slotData, 'instagram', 'acct-ig');
      return {
        id: 'row-1',
        status: 'draft',
        scheduled_date: null,
        slot_data: patch.slot_data,
        platform_account_id: patch.platform_account_id,
      };
    };
    const manual = mapPersistedRowToCalendarEntry(
      rowFor({
        dayId: '2026-04-21',
        platform: 'facebook',
        draftSnapshot: { platforms: ['facebook'] },
      }),
      days,
    );
    const agent = mapPersistedRowToCalendarEntry(
      rowFor({ dayId: '2026-04-21', platform: 'facebook' }),
      days,
    );
    expect(manual?.draft.platforms).toEqual(['instagram']);
    expect(manual?.draft.targetAccountId).toBe('acct-ig');
    expect(agent?.draft.platforms).toEqual(['instagram']);
    expect(agent?.draft.groupMembers?.[0]?.platform).toBe('instagram');
  });
});

// The preview gates and renders on the plan the backend resolves from the SAME row. The store
// draft keeps display fallbacks (a snapshot caption, snapshot media) the publisher never reads;
// a plan built from those called ~23 live drafts ready that approve refused.
describe('the plan a mapped draft resolves equals the plan the backend resolves from its row', () => {
  const days = () => buildWeekDays(new Date('2026-04-20T12:00:00'));
  const asset = (storagePath: string) => ({
    role: 'primary',
    kind: 'image',
    slideIndex: 0,
    bucket: 'brand-profile-assets',
    storagePath,
    storageUrl: `https://cdn.test/${storagePath}`,
    width: 1080,
    height: 1080,
  });
  const row = (overrides: Partial<PersistedOrganicDraftRow>): PersistedOrganicDraftRow => ({
    id: 'row-plan-1',
    status: 'draft',
    scheduled_date: '2026-04-21T00:00:00+00:00',
    platform_account_id: 'acct-1',
    slot_data: { dayId: '2026-04-21' },
    ...overrides,
  });
  const resolve = (draft: ReturnType<typeof publishPlanDraftFromRow>) =>
    resolvePublishPlan({
      draft,
      platform: 'instagram',
      account: { requestedAccountId: null, boundAccountId: 'acct-1', accounts: null },
      publishOptions: null,
      mediaGenerated: null,
    });
  const mapped = (source: PersistedOrganicDraftRow) => {
    const entry = mapPersistedRowToCalendarEntry(source, days());
    if (!entry) throw new Error('row did not map');
    return entry.draft;
  };
  const bePlan = (source: PersistedOrganicDraftRow) =>
    resolve(
      publishPlanDraftFromRow({
        id: source.id,
        content_json: source.content_json ?? null,
        slot_data: source.slot_data,
      }),
    );
  const fePlan = (draft: OrganicCalendarDraft) => resolve(publishPlanDraftFromCalendarDraft(draft));
  const paths = (plan: ReturnType<typeof resolve>) => plan.media.map((item) => item.storagePath);
  const reasons = (plan: ReturnType<typeof resolve>) =>
    checkPublishability(plan).blockers.map((issue) => issue.reason);

  it('previews the media the plan sends when the snapshot media differs', () => {
    const source = row({
      content_json: { copy: { caption: 'Sent' }, publishingAssets: [asset('sent.png')] },
      slot_data: {
        dayId: '2026-04-21',
        draftSnapshot: makeDraft({ publishingAssets: [asset('stale.png') as never] }),
      },
    });
    const draft = mapped(source);
    expect(draft.publishingAssets?.map((item) => item.storagePath)).toEqual(['sent.png']);
    expect(paths(fePlan(draft))).toEqual(['sent.png']);
    expect(paths(fePlan(draft))).toEqual(paths(bePlan(source)));
  });

  it('calls a snapshot-only caption missing, as approve does, though the editor still shows it', () => {
    const source = row({
      content_json: { publishingAssets: [asset('a.png')] },
      slot_data: {
        dayId: '2026-04-21',
        draftSnapshot: makeDraft({ captionPreview: 'Only in the snapshot' }),
      },
    });
    const draft = mapped(source);
    expect(draft.captionPreview).toBe('Only in the snapshot');
    expect(fePlan(draft).caption.text).toBeNull();
    expect(reasons(fePlan(draft))).toEqual(reasons(bePlan(source)));
    expect(reasons(fePlan(draft))).toContain('caption_missing');
  });

  it('calls snapshot-only media missing, as approve does', () => {
    const source = row({
      content_json: { copy: { caption: 'Sent' } },
      slot_data: {
        dayId: '2026-04-21',
        draftSnapshot: makeDraft({ publishingAssets: [asset('snap.png') as never] }),
      },
    });
    const draft = mapped(source);
    expect(paths(fePlan(draft))).toEqual([]);
    expect(reasons(fePlan(draft))).toEqual(reasons(bePlan(source)));
  });

  it('resolves the format the backend resolves', () => {
    const source = row({
      content_json: {
        copy: { caption: 'Sent' },
        content: { format: 'Carousel' },
        publishingAssets: [asset('a.png')],
      },
      slot_data: { dayId: '2026-04-21', draftSnapshot: makeDraft({ format: 'Reel' }) },
    });
    expect(fePlan(mapped(source)).format).toBe(bePlan(source).format);
  });

  it('previews an unsaved edit as the field route will store it', () => {
    const source = row({
      content_json: { copy: { caption: 'Saved' }, publishingAssets: [asset('a.png')] },
    });
    const draft = mapped(source);
    const edited = {
      ...draft,
      captionPreview: 'Typed, not saved yet',
      publishingAssets: [
        ...(draft.publishingAssets ?? []),
        { ...asset('b.png'), kind: 'image' as const, slideIndex: 1, role: 'slide' },
      ],
      format: 'Carousel',
    };
    const plan = fePlan(edited);
    expect(plan.caption.text).toContain('Typed, not saved yet');
    expect(paths(plan)).toEqual(['a.png', 'b.png']);
    expect(plan.format).toBe('CAROUSEL');
  });

  it('never writes the row it was read from back into the snapshot', () => {
    const draft = mapped(row({ content_json: { copy: { caption: 'Saved' } } }));
    expect(draft.planSource?.row.id).toBe('row-plan-1');
    const payload = buildPersistedDraftPayload({
      brandId: 'brand-1',
      weekStartId: '2026-04-20',
      dayId: '2026-04-21',
      draft,
    });
    expect('planSource' in (payload.slot_data.draftSnapshot as Record<string, unknown>)).toBe(
      false,
    );
  });
});

// The autosave inserts a new manual row (slot_data) and replays its content through the field
// route (content_json). Both halves must name the draft's one format, or the plan pauses.
describe('autosave format keys', () => {
  it('writes one format across the insert and its field replay', () => {
    const draft = makeDraft({ format: 'Story' });
    const payload = buildPersistedDraftPayload({
      brandId: 'brand-1',
      weekStartId: '2026-04-20',
      dayId: '2026-04-21',
      draft,
    });
    const content_json = plannerFieldPatchToContentJson(newDraftFieldPatch(draft));
    expect(
      resolvePlacement(draftFormatCandidates({ content_json, slot_data: payload.slot_data })),
    ).toMatchObject({ kind: 'format', format: 'STORY' });
  });
});

describe('isPersistedDraftRowLike', () => {
  it('admits an object with a string id and nothing that the mapper cannot even start on', () => {
    expect(isPersistedDraftRowLike({ id: 'row-1', status: 'draft' })).toBe(true);
    for (const value of [null, undefined, 'row-1', 42, [], {}, { id: '' }, { id: 42 }]) {
      expect(isPersistedDraftRowLike(value)).toBe(false);
    }
  });
});

describe('quick-create default titles', () => {
  it('matches the organic message catalogs in every UI language', () => {
    const catalogs = [en, es, ptBR].map((m) => ({
      platformPost: m.newPlatformPost,
      post: m.newPost,
      idea: m.contentIdea,
    }));
    expect(DEFAULT_TITLE_WORDS.map((words) => ({ ...words }))).toEqual(catalogs);
  });

  it('recognises defaults from any language and platform, and keeps typed titles', () => {
    expect(defaultDraftTitleKind('New Instagram post')).toBe('post');
    expect(defaultDraftTitleKind('Nueva publicación para LinkedIn')).toBe('post');
    expect(defaultDraftTitleKind('Nova publicação para TikTok')).toBe('post');
    expect(defaultDraftTitleKind('Nueva publicación')).toBe('post');
    expect(defaultDraftTitleKind('Saved draft')).toBe('post');
    expect(defaultDraftTitleKind('  ')).toBe('post');
    expect(defaultDraftTitleKind('Idea de contenido')).toBe('idea');
    expect(defaultDraftTitleKind('Content idea')).toBe('idea');
    expect(defaultDraftTitleKind('New Myspace post')).toBeNull();
    expect(defaultDraftTitleKind('Nueva publicación para el lanzamiento')).toBeNull();
    expect(defaultDraftTitleKind('Lanzamiento de diciembre')).toBeNull();
  });
});

describe('isBlankManualDraft', () => {
  const blank = makeDraft({
    origin: 'manual',
    status: 'draft',
    title: 'Nueva publicación para Instagram',
    summary: '',
    captionPreview: '',
    mediaCount: 0,
    backendDraftId: undefined,
  });

  it('is a new manual post with a default title and nothing written', () => {
    expect(isBlankManualDraft(blank)).toBe(true);
    expect(isBlankManualDraft({ ...blank, status: 'scheduled' })).toBe(true);
  });

  it('is never real work, a saved row, an explicit idea or a generated draft', () => {
    expect(isBlankManualDraft({ ...blank, captionPreview: 'Hola' })).toBe(false);
    expect(isBlankManualDraft({ ...blank, title: 'Lanzamiento' })).toBe(false);
    expect(isBlankManualDraft({ ...blank, creativeIdea: 'Behind the scenes' })).toBe(false);
    expect(isBlankManualDraft({ ...blank, mediaCount: 1 })).toBe(false);
    expect(isBlankManualDraft({ ...blank, hashtags: { high: ['#bogota'] } })).toBe(false);
    expect(isBlankManualDraft({ ...blank, backendDraftId: 'row-1' })).toBe(false);
    expect(isBlankManualDraft({ ...blank, status: 'placeholder' })).toBe(false);
    expect(isBlankManualDraft({ ...blank, origin: 'agent' })).toBe(false);
  });
});
