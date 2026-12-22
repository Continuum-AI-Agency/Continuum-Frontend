// A multi-platform post is a group of rows, one per platform. These read rows the way the
// planner reads them and check that each platform's frame is its own row: its caption, its
// account, its id for every write — and that a refetch can never drop a platform.
import { describe, expect, it } from 'bun:test';
import {
  deriveSiblingClientKey,
  publishPlanDraftFromRow,
  resolvePublishPlan,
} from '@continuum/contracts';
import type {
  OrganicCalendarDraft,
  OrganicCalendarPostedContent,
} from '@/components/organic/primitives/types';
import {
  buildPersistedDraftPayload,
  collapseDraftGroups,
  mapPersistedRowToCalendarEntry,
  mergeUnsavedLocalDrafts,
  type PersistedOrganicDraftRow,
} from '@/lib/organic/calendar-draft-persistence';
import {
  cardCaption,
  findDraftInDays,
  groupMemberDrafts,
  isGroup,
  resolveFrameDraft,
} from '@/lib/organic/groupDraft';
import { unpublishedMembers } from '@/lib/organic/publish-utils';
import { publishPlanDraftFromCalendarDraft } from '@/lib/organic/publishPlan';
import { calendarDestinations, destinationKey, selectDestination } from './calendarDestinations';

const DAY = {
  id: '2026-10-20',
  label: 'Tue',
  dateLabel: 'Oct 20',
  suggestedTimes: ['9:00 AM'],
  slots: [],
};
const IMAGE = {
  role: 'primary',
  kind: 'image',
  slideIndex: 0,
  storagePath: 'b/p.png',
  storageUrl: 'https://cdn.example/p.png',
};

function row(
  id: string,
  platform: string,
  clientKey: string,
  caption: string,
  overrides: Partial<PersistedOrganicDraftRow> = {},
): PersistedOrganicDraftRow {
  return {
    id,
    platform,
    platform_account_id: `acct-${platform}`,
    client_key: clientKey,
    group_id: 'group-1',
    status: 'draft',
    scheduled_date: '2026-10-20T16:00:00.000Z',
    updated_at: `T-${id}`,
    slot_data: {
      placementId: clientKey,
      dayId: DAY.id,
      platform: { name: platform },
      draftSnapshot: { id: clientKey, platforms: [platform], format: 'Post' },
    },
    content_json: { copy: { caption }, publishingAssets: [IMAGE], content: { format: 'Post' } },
    ...overrides,
  };
}

const cardOf = (rows: PersistedOrganicDraftRow[]): OrganicCalendarDraft => {
  const cards = collapseDraftGroups(
    rows.map((r) => mapPersistedRowToCalendarEntry(r, [DAY])).filter((entry) => entry !== null),
  );
  expect(cards).toHaveLength(1);
  return cards[0].draft;
};

const igRow = () => row('be-ig', 'instagram', 'draft-abc', 'IG caption the user typed');
const ttRow = () =>
  row('be-tt', 'tiktok', deriveSiblingClientKey('draft-abc', 'tiktok'), 'TikTok caption');

const planCaption = (draft: OrganicCalendarDraft, platform: 'instagram' | 'tiktok') =>
  resolvePublishPlan({
    draft: publishPlanDraftFromCalendarDraft(draft),
    platform,
    account: { boundAccountId: draft.targetAccountId ?? null, accounts: null },
    publishOptions: null,
    mediaGenerated: null,
  }).caption.text;

describe('a group: each frame is its own row', () => {
  it('(a) the TikTok frame previews the TikTok row, the caption the TikTok row publishes', () => {
    const card = cardOf([ttRow(), igRow()]);
    expect(card.platforms).toEqual(['instagram', 'tiktok']);
    expect(card.backendDraftId).toBe('be-ig');

    const frame = resolveFrameDraft(card, 'tiktok');
    expect(frame.backendDraftId).toBe('be-tt');
    expect(frame.targetAccountId).toBe('acct-tiktok');
    const published = resolvePublishPlan({
      draft: publishPlanDraftFromRow(ttRow()),
      platform: 'tiktok',
      account: { boundAccountId: 'acct-tiktok', accounts: null },
      publishOptions: null,
      mediaGenerated: null,
    }).caption.text;
    expect(planCaption(frame, 'tiktok')).toBe('TikTok caption');
    expect(planCaption(frame, 'tiktok')).toBe(published);
    // The card's own platform is the card itself.
    expect(resolveFrameDraft(card, 'instagram')).toBe(card);
    // A member frame is found by its own id, as Studio and stitch look drafts up.
    const days = [{ id: '2030-01-01', label: '', dateLabel: '', slots: [card] }] as never;
    expect(findDraftInDays(days, frame.id)).toBe(frame);
    expect(findDraftInDays(days, card.id)).toBe(card);
  });

  it('every member carries its own row id, account and draft; the card row carries none', () => {
    const card = cardOf([igRow(), ttRow()]);
    expect(card.groupMembers).toEqual([
      expect.objectContaining({
        backendDraftId: 'be-ig',
        platform: 'instagram',
        accountId: 'acct-instagram',
      }),
      expect.objectContaining({
        backendDraftId: 'be-tt',
        platform: 'tiktok',
        accountId: 'acct-tiktok',
      }),
    ]);
    expect(card.groupMembers?.[0]?.draft).toBeUndefined();
    const ttDraft = card.groupMembers?.[1]?.draft;
    expect(ttDraft?.id).not.toBe(card.id);
    expect(ttDraft?.captionPreview).toBe('TikTok caption');
    expect(groupMemberDrafts(card).map((draft) => draft.backendDraftId)).toEqual([
      'be-ig',
      'be-tt',
    ]);
    expect(isGroup(card)).toBe(true);
  });

  it('(c) a refetch after a tick keeps both platforms, because both are rows', () => {
    // The tick created the TikTok row on the server; the local card is still the pre-tick one.
    const localCard = cardOf([{ ...igRow(), group_id: null }]);
    expect(localCard.platforms).toEqual(['instagram']);
    const server = cardOf([igRow(), ttRow()]);
    const merged = mergeUnsavedLocalDrafts(
      [{ ...DAY, slots: [server] }],
      [{ ...DAY, slots: [localCard] }],
    );
    const after = merged.flatMap((day) => day.slots);
    expect(after).toHaveLength(1);
    expect(after[0]?.platforms).toEqual(['instagram', 'tiktok']);
    expect(resolveFrameDraft(after[0] as OrganicCalendarDraft, 'tiktok').backendDraftId).toBe(
      'be-tt',
    );
  });

  it('orders the members by the contracts platform order, x included', () => {
    const card = cardOf([
      row('be-x', 'x', 'draft-abc::x', 'x'),
      row('be-li', 'linkedin', 'draft-abc::linkedin', 'li'),
      igRow(),
      row('be-fb', 'facebook', 'draft-abc::facebook', 'fb'),
    ]);
    expect(card.platforms).toEqual(['instagram', 'facebook', 'linkedin', 'x']);
  });

  it('keeps a user-supplied creative on a member across a refetch', () => {
    const local = cardOf([igRow(), ttRow()]);
    const ttLocal = local.groupMembers?.[1]?.draft as OrganicCalendarDraft;
    const applied: OrganicCalendarDraft = {
      ...local,
      groupMembers: local.groupMembers?.map((member) =>
        member.draft
          ? {
              ...member,
              draft: {
                ...ttLocal,
                mediaSuggestion: { mediaStatus: 'user_supplied', url: 'https://cdn/own.mp4' },
                mediaCount: 1,
              },
            }
          : member,
      ),
    };
    const merged = mergeUnsavedLocalDrafts(
      [{ ...DAY, slots: [cardOf([igRow(), ttRow()])] }],
      [{ ...DAY, slots: [applied] }],
    );
    const card = merged[0]?.slots[0] as OrganicCalendarDraft;
    expect(resolveFrameDraft(card, 'tiktok').mediaSuggestion?.url).toBe('https://cdn/own.mp4');
  });
});

describe('the row is the only source of platform and account (C2, A11)', () => {
  it('reads the platform from the platform column, never from a browser-written snapshot list', () => {
    const mapped = mapPersistedRowToCalendarEntry(
      row('be-1', 'linkedin', 'k', 'c', {
        group_id: null,
        slot_data: {
          dayId: DAY.id,
          platform: { name: 'instagram' },
          draftSnapshot: { platforms: ['instagram', 'tiktok'] },
        },
      }),
      [DAY],
    );
    expect(mapped?.draft.platforms).toEqual(['linkedin']);
  });

  it('falls back to slot_data.platform for a row without a platform column', () => {
    const mapped = mapPersistedRowToCalendarEntry(
      row('be-1', 'x', 'k', 'c', {
        platform: undefined,
        group_id: null,
        slot_data: { dayId: DAY.id, platform: { name: 'facebook' } },
      }),
      [DAY],
    );
    expect(mapped?.draft.platforms).toEqual(['facebook']);
  });

  it('reads the stamp only from platform_account_id', () => {
    const mapped = mapPersistedRowToCalendarEntry(
      row('be-1', 'instagram', 'k', 'c', {
        group_id: null,
        platform_account_id: 'acct-column',
        slot_data: {
          dayId: DAY.id,
          platform: { name: 'instagram', accountId: 'acct-slot' },
          draftSnapshot: { targetAccountId: 'acct-snapshot' },
        },
      }),
      [DAY],
    );
    expect(mapped?.draft.targetAccountId).toBe('acct-column');
    expect(mapped?.draft.groupMembers?.[0]?.accountId).toBe('acct-column');
  });

  it("treats 'unassigned' and null as no account", () => {
    for (const stamp of ['unassigned', null]) {
      const mapped = mapPersistedRowToCalendarEntry(
        row('be-1', 'instagram', 'k', 'c', {
          group_id: null,
          platform_account_id: stamp,
          slot_data: { dayId: DAY.id, draftSnapshot: { targetAccountId: 'acct-snapshot' } },
        }),
        [DAY],
      );
      expect(mapped?.draft.targetAccountId).toBeUndefined();
      expect(mapped?.draft.groupMembers?.[0]?.accountId).toBeNull();
    }
  });

  it('writes no platform list and no account into the snapshot', () => {
    const payload = buildPersistedDraftPayload({
      brandId: 'brand-1',
      weekStartId: '2026-10-19',
      dayId: DAY.id,
      draft: {
        ...cardOf([igRow(), ttRow()]),
        backendDraftId: undefined,
        targetAccountId: 'acct-ig',
      },
    });
    const snapshot = payload.slot_data.draftSnapshot as Record<string, unknown>;
    expect(snapshot.platforms).toBeUndefined();
    expect(snapshot.targetAccountId).toBeUndefined();
    expect(snapshot.groupMembers).toBeUndefined();
    expect(payload.platform).toBe('instagram');
    expect(payload.platform_account_id).toBe('acct-ig');
  });
});

describe('cardCaption', () => {
  it('is the caption the frame sends: its own body plus its hashtags', () => {
    const tt = ttRow();
    const card = cardOf([
      igRow(),
      {
        ...tt,
        content_json: {
          ...(tt.content_json as object),
          copy: { caption: 'TikTok caption', hashtags: { high: ['fyp'], medium: [], low: [] } },
        },
      },
    ]);
    expect(cardCaption(card, 'tiktok')).toBe('TikTok caption\n\n#fyp');
    expect(cardCaption(card, 'instagram')).toBe('IG caption the user typed');
    expect(cardCaption(card, 'tiktok')).toBe(
      planCaption(resolveFrameDraft(card, 'tiktok'), 'tiktok'),
    );
  });
});

describe('planner calendar destinations', () => {
  const post: OrganicCalendarPostedContent = {
    id: 'published:instagram:42',
    source: 'published_posts',
    platform: 'instagram',
    draftId: 'be-ig',
    externalPostId: '42',
    dayId: DAY.id,
    timestamp: '2026-10-20T16:01:00Z',
    timeLabel: '4:01 PM',
    title: 'New Instagram post',
    caption: 'Morning light',
  };
  const project = (card: OrganicCalendarDraft, posts: OrganicCalendarPostedContent[] = []) =>
    calendarDestinations(
      [{ ...DAY, slots: [card] }],
      posts,
      'Nueva publicación',
      'Idea de contenido',
    );

  it('files one entry per destination while edits still open the shared group on that frame', () => {
    const card = cardOf([igRow(), { ...ttRow(), status: 'scheduled' }]);
    const slots = project(card).days[0].slots;
    expect(
      slots.map(({ platforms, status, targetAccountId }) => [platforms, status, targetAccountId]),
    ).toEqual([
      [['instagram'], 'draft', 'acct-instagram'],
      [['tiktok'], 'scheduled', 'acct-tiktok'],
    ]);
    expect(slots[1].captionPreview).toBe('TikTok caption');
    expect(new Set(slots.map(destinationKey)).size).toBe(2);
    let selection: unknown[] = [];
    selectDestination(slots[1], (...args) => {
      selection = args;
    });
    expect(selection).toEqual([card.id, 'tiktok']);
    expect(slots[1]).toHaveProperty('sourceCard', card);
    expect(card.groupMembers).toHaveLength(2);
  });

  it('reconciles stale Saved draft only with an authoritative receipt for that row and destination', () => {
    const card = cardOf([igRow(), ttRow()]);
    const receipt = { ...post, integrationAccountId: 'acct-instagram' };
    expect(project(card, [receipt]).days[0].slots.map((slot) => slot.platforms)).toEqual([
      ['tiktok'],
    ]);
    expect(
      project(card, [{ ...receipt, integrationAccountId: 'another' }]).days[0].slots,
    ).toHaveLength(2);
    expect(project(card, [{ ...receipt, source: 'external' }]).days[0].slots).toHaveLength(2);
    expect(project(card, [post]).days[0].slots).toHaveLength(2);
    expect(project(card, [{ ...receipt, draftId: 'other-draft' }]).days[0].slots).toHaveLength(2);
    expect(
      project({ ...card, publishError: 'Needs attention' }, [receipt]).days[0].slots,
    ).toHaveLength(2);
    for (const status of ['scheduled', 'failed']) {
      expect(project(cardOf([{ ...igRow(), status }]), [receipt]).days[0].slots).toHaveLength(1);
    }
  });

  it('a retry from either remaining destination cannot resend the row with a receipt', () => {
    const card = cardOf([igRow(), ttRow()]);
    for (const platform of ['instagram', 'tiktok'] as const) {
      const id = platform === 'instagram' ? 'be-ig' : 'be-tt';
      const result = project(card, [
        { ...post, platform, draftId: id, integrationAccountId: `acct-${platform}` },
      ]);
      const reconciled = result.reconciledCards.get(card.id);
      if (!reconciled) throw new Error('Missing group for preview');
      expect(result.days[0].slots[0]).toHaveProperty('sourceCard', reconciled);
      expect(unpublishedMembers(reconciled).map((member) => member.backendDraftId)).toEqual([
        platform === 'instagram' ? 'be-tt' : 'be-ig',
      ]);
      expect(unpublishedMembers(card)).toHaveLength(2);
    }
  });

  it('resolves provider IDs only against an unambiguous account on the right platform', () => {
    const card = cardOf([igRow()]);
    const account = {
      integrationAccountId: 'acct-instagram',
      externalAccountId: 'provider-id',
      name: 'Café',
    };
    const rows = [{ ...DAY, slots: [card] }];
    const receipts = [{ ...post, integrationAccountId: 'provider-id' }];
    const resolved = calendarDestinations(rows, receipts, '', '', { instagram: [account] });
    expect(resolved.days[0].slots).toHaveLength(0);
    expect(resolved.postedContent[0].integrationAccountId).toBe('acct-instagram');
    expect(resolved.postedContent[0].accountLabel).toBe('Café');
    expect(
      calendarDestinations(
        rows,
        [{ ...post, title: 'Published post', caption: '' }],
        '',
        '',
        undefined,
        'Sin título',
      ).postedContent[0].title,
    ).toBe('Sin título');
    expect(
      calendarDestinations(rows, receipts, '', '', { facebook: [account] }).days[0].slots,
    ).toHaveLength(1);
    expect(
      calendarDestinations(rows, receipts, '', '', {
        instagram: [account, { ...account, integrationAccountId: 'another' }],
      }).days[0].slots,
    ).toHaveLength(1);
  });

  it('keeps the link across a fully published group and leaves unrelated receipts alone', () => {
    const card = cardOf([
      { ...igRow(), status: 'published' },
      { ...ttRow(), status: 'published' },
    ]);
    const result = project(card, [
      { ...post, integrationAccountId: 'acct-instagram' },
      {
        ...post,
        id: 'published:tiktok:2',
        externalPostId: '2',
        draftId: 'be-tt',
        platform: 'tiktok',
        integrationAccountId: 'acct-tiktok',
      },
      {
        ...post,
        id: 'published:instagram:3',
        externalPostId: '3',
        integrationAccountId: 'another',
      },
      {
        ...post,
        id: 'published:instagram:4',
        externalPostId: '4',
        draftId: 'unrelated',
        integrationAccountId: 'acct-instagram',
      },
    ]);
    expect(result.days[0].slots).toHaveLength(0);
    const [ig, tt, otherAccount, otherDraft] = result.postedContent;
    expect(ig.linkedGroup?.platforms).toEqual(['instagram', 'tiktok']);
    expect(tt.linkedGroup).toEqual(ig.linkedGroup);
    expect(otherAccount.linkedGroup).toBeUndefined();
    expect(otherDraft.linkedGroup).toBeUndefined();
  });

  it('replaces only a confirmed published destination, even across midnight', () => {
    const card = cardOf([
      { ...igRow(), status: 'published' },
      { ...ttRow(), status: 'failed' },
    ]);
    const result = project(card, [{ ...post, dayId: '2026-10-21' }]);
    expect(result.days[0].slots.map((slot) => [slot.platforms, slot.status])).toEqual([
      [['tiktok'], 'failed'],
    ]);
    expect(result.postedContent).toMatchObject([{ dayId: '2026-10-21', title: 'Morning light' }]);
    expect(project(card).days[0].slots).toHaveLength(2);
    expect(project(card, [{ ...post, platform: 'facebook' }]).days[0].slots).toHaveLength(2);
    expect(project(card, [{ ...post, draftId: 'unrelated' }]).days[0].slots).toHaveLength(2);
  });

  it('falls back to the published platform ID and preserves a pending sibling and unrelated posts', () => {
    const rows = [igRow(), { ...ttRow(), status: 'published', platform_post_id: 'tt-1' }];
    const card = cardOf(rows);
    const result = project(card, [
      post,
      {
        ...post,
        source: 'external',
        id: 'external:tiktok:tt-1',
        platform: 'tiktok',
        draftId: undefined,
        externalPostId: 'tt-1',
      },
    ]);
    expect(result.days[0].slots.map((slot) => slot.platforms)).toEqual([['instagram']]);
    expect(result.postedContent).toHaveLength(2);
    expect(project(card, [{ ...post, externalPostId: 'tt-1' }]).days[0].slots).toHaveLength(2);
  });

  it('uses copy or a localized placeholder only for a generated title', () => {
    const card = {
      ...cardOf([igRow()]),
      title: 'New Instagram post',
      platforms: ['linkedin'] as OrganicCalendarDraft['platforms'],
      groupMembers: undefined,
    };
    expect(project(card).days[0].slots[0].title).toBe('IG caption the user typed');
    expect(project({ ...card, title: 'Saved draft' }).days[0].slots[0].title).toBe(
      'IG caption the user typed',
    );
    expect(project({ ...card, captionPreview: '', creativeIdea: '' }).days[0].slots[0].title).toBe(
      'Nueva publicación',
    );
    expect(project({ ...card, title: 'New Instagram post guide' }).days[0].slots[0].title).toBe(
      'New Instagram post guide',
    );
  });
});
