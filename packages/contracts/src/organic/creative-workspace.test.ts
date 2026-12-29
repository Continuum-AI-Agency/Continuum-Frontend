import { describe, expect, it } from 'bun:test';
import { VIDEO_GENERATOR_SIGNATURE_FIELDS } from '../ai-studio/node-registry';
import {
  CREATIVE_BRAND_SCOPES,
  CREATIVE_CAMPAIGN_AD_LIMIT,
  canonicalCreativeNodeData,
  creativeBrandScope,
  creativeCanvasPath,
  creativeDataKeys,
  creativeDestinationOf,
  creativeInputSchema,
  creativeKindOf,
  creativeNodeDataIssues,
  creativePlacementSchema,
  creativeProposalSchema,
  creativeProposalViewSchema,
  creativeReferencesOf,
  creativeReviewSchema,
  creativeSketchesSchema,
  creativeWorkspaceResponseSchema,
  fitCreativeVideoSettings,
  noteContentFromText,
  readNoteContent,
  safeNoteContent,
  updatesExistingDraft,
} from './creative-workspace';

const DRAFT = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
const slot = {
  ref: 'frame',
  caption: 'Apertura de la semana',
  accountId: 'ig',
  platform: 'instagram',
  scheduledAt: '2027-01-04T12:00:00Z',
};
const input = (placements: unknown[]) => ({
  title: 'Semana',
  nodes: [{ ref: 'frame', type: 'nanoGen' }],
  connections: [],
  placements,
});

describe('creative placements on existing Planner drafts', () => {
  it('keeps a new post and an existing-draft update apart', () => {
    const fresh = creativePlacementSchema.parse(slot);
    const update = creativePlacementSchema.parse({ ...slot, draftId: DRAFT, draftRevision: 'r1' });
    expect(updatesExistingDraft(fresh)).toBe(false);
    expect(updatesExistingDraft(update)).toBe(true);
    expect(update).toMatchObject({ draftId: DRAFT, draftRevision: 'r1' });
  });

  it('refuses a revision without its draft, a non-uuid draft and unknown keys', () => {
    expect(creativePlacementSchema.safeParse({ ...slot, draftRevision: 'r1' }).success).toBe(false);
    expect(creativePlacementSchema.safeParse({ ...slot, draftId: 'draft-1' }).success).toBe(false);
    expect(creativePlacementSchema.safeParse({ ...slot, targetId: DRAFT }).success).toBe(false);
  });

  it('accepts 21 distinct drafts sharing outputs and refuses one draft updated twice', () => {
    const many = Array.from({ length: 21 }, (_, i) => ({
      ...slot,
      draftId: `aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, '0')}`,
      draftRevision: `r${i}`,
      scheduledAt: new Date(Date.parse(slot.scheduledAt) + i * 3_600_000).toISOString(),
    }));
    expect(creativeInputSchema.safeParse(input(many)).success).toBe(true);
    const twice = [many[0], { ...many[1], draftId: many[0]?.draftId }];
    const parsed = creativeInputSchema.safeParse(input(twice));
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((issue) => issue.message)).toContain(
      'Each existing draft can be updated once',
    );
  });

  it('still reads a stored proposal whose slots predate draft targets', () => {
    expect(
      creativeInputSchema.safeParse(input([slot, { ...slot, caption: 'Second' }])).success,
    ).toBe(true);
  });
});

describe('proposal comparison', () => {
  it('accepts old records and one prior revision without recursive history or decisions', () => {
    const previous = { revision: 1, baseRevision: 7, input: input([slot]), quote: null };
    const proposal = {
      ...previous,
      id: DRAFT,
      roomId: DRAFT,
      sessionId: 'session',
      status: 'proposed',
      revision: 2,
      refToId: {},
      receipts: [],
    };
    expect(creativeProposalSchema.parse(proposal)).toEqual(proposal);
    expect(creativeProposalSchema.safeParse({ ...proposal, retryRefs: [] }).success).toBe(false);
    expect(creativeProposalSchema.parse({ ...proposal, retryRefs: ['hero'] }).retryRefs).toEqual([
      'hero',
    ]);
    expect(creativeProposalSchema.parse({ ...proposal, previous }).previous).toEqual(previous);
    for (const extra of [{ previous }, { receipts: [] }, { status: 'running' }]) {
      expect(
        creativeProposalSchema.safeParse({ ...proposal, previous: { ...previous, ...extra } })
          .success,
      ).toBe(false);
    }
  });
});

describe('creative review notes', () => {
  it('reads per-piece notes and the figures already stood behind', () => {
    const review = {
      notes: [
        { kind: 'repeatedHook', ref: 'martes', slots: [3, 4], other: 'lunes', otherSlot: 0 },
        { kind: 'unsourcedPromo', ref: 'viernes', slots: [12], text: '30% de descuento' },
        { kind: 'repeatedScene', ref: 'escenaB', slots: [] },
      ],
      sourced: ['42%'],
    };
    expect(creativeReviewSchema.parse(review)).toEqual(review);
  });

  it('refuses unknown kinds, unknown keys and unbounded lists', () => {
    const note = { kind: 'internalText', ref: 'lunes', slots: [0], text: 'CTA:' };
    expect(
      creativeReviewSchema.safeParse({ notes: [{ ...note, kind: 'verified' }], sourced: [] })
        .success,
    ).toBe(false);
    expect(
      creativeReviewSchema.safeParse({ notes: [{ ...note, fixed: true }], sourced: [] }).success,
    ).toBe(false);
    expect(
      creativeReviewSchema.safeParse({ notes: Array(49).fill(note), sourced: [] }).success,
    ).toBe(false);
    expect(
      creativeReviewSchema.safeParse({ notes: [], sourced: Array(65).fill('1%') }).success,
    ).toBe(false);
  });
});

const nodes = (list: unknown[]) => ({
  title: 'Sala',
  nodes: list,
  connections: [],
  placements: [],
});
const messages = (value: unknown) =>
  creativeInputSchema.safeParse(value).error?.issues.map((issue) => issue.message) ?? [];

describe('creative node recipes', () => {
  it('holds the 50-node proposal budget', () => {
    const many = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ ref: 'n' + i, type: 'string', data: { value: 'v' } }));
    expect(creativeInputSchema.safeParse(nodes(many(50))).success).toBe(true);
    expect(creativeInputSchema.safeParse(nodes(many(51))).success).toBe(false);
  });

  it('lets clips take the brand scope without touching their saved signature', () => {
    for (const type of ['videoGen', 'omniGen', 'nanoGen'] as const)
      expect(creativeDataKeys(type).has('brandBookPieces')).toBe(true);
    // A new member of the positional signature would mark every saved clip stale (bug #221).
    expect(VIDEO_GENERATOR_SIGNATURE_FIELDS).not.toContain('brandBookPieces');
    expect(creativeDataKeys('string').has('brandBookPieces')).toBe(false);
    expect(creativeDataKeys('note')).toContain('content');
  });

  it('names the light, strict and off brand scopes and validates the pieces', () => {
    expect(creativeBrandScope(['imagery', 'colors'])).toBe('light');
    expect(creativeBrandScope(['full'])).toBe('strict');
    expect(creativeBrandScope([])).toBe('off');
    expect(creativeBrandScope(['logo'])).toBe('custom');
    for (const scope of Object.values(CREATIVE_BRAND_SCOPES))
      expect(creativeNodeDataIssues('videoGen', { brandBookPieces: [...scope] })).toEqual([]);
    for (const brandBookPieces of [['loud'], 'full', ['logo', 'logo'], Array(9).fill('colors')])
      expect(creativeNodeDataIssues('omniGen', { brandBookPieces })).toHaveLength(1);
    expect(
      messages(nodes([{ ref: 'a', type: 'videoGen', data: { brandBookPieces: ['loud'] } }])),
    ).toHaveLength(1);
  });

  it('fits a clip length to the model and refuses an unknown model or resolution', () => {
    expect(fitCreativeVideoSettings('videoGen', { durationSeconds: 5 })).toMatchObject({
      data: { durationSeconds: 6 },
      issues: [],
    });
    expect(fitCreativeVideoSettings('omniGen', { durationSeconds: 40 }).data.durationSeconds).toBe(
      30,
    );
    // A saved V1 node without a model keeps its own (Veo) ladder.
    expect(
      fitCreativeVideoSettings('videoGen', { durationSeconds: 15 }, { prompt: 'p' }).data
        .durationSeconds,
    ).toBe(8);
    expect(fitCreativeVideoSettings('videoGen', { model: 'nope' }).issues).toHaveLength(1);
    expect(fitCreativeVideoSettings('omniGen', { model: 'veo-3.1' }).issues).toHaveLength(1);
    expect(fitCreativeVideoSettings('videoGen', { resolution: '8k' }).issues).toHaveLength(1);
    expect(fitCreativeVideoSettings('omniGen', { resolution: '360p' }).issues).toEqual([]);
    expect(messages(nodes([{ ref: 'a', type: 'videoGen', data: { durationSeconds: 5 } }]))).toEqual(
      ['durationSeconds 5 is not offered by gemini-omni-flash.'],
    );
  });

  it('keeps notes as content: one spelling, text only, and frame choices typed', () => {
    expect(
      messages(nodes([{ ref: 'a', type: 'note', data: { text: 'a', content: 'b' } }])),
    ).toEqual(['Write a note as content or text, not both.']);
    expect(messages(nodes([{ ref: 'a', type: 'note', data: { content: 3 } }]))).toHaveLength(1);
    expect(
      messages(nodes([{ ref: 'a', type: 'frameExtract', data: { selector: 'timestamp' } }])),
    ).toHaveLength(1);
    expect(canonicalCreativeNodeData('note', { text: '<b>', label: 'Nota' })).toEqual({
      label: 'Nota',
      content: '&lt;b&gt;',
    });
    expect(canonicalCreativeNodeData('string', { value: '<b>' })).toEqual({ value: '<b>' });
  });
});

describe('note content', () => {
  it('escapes plain text and keeps only inert formatting from HTML, idempotently', () => {
    expect(noteContentFromText(`<i>"x" & 'y'</i>`)).toBe(
      '&lt;i&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/i&gt;',
    );
    const cases: Array<[string, string]> = [
      ['<b>Hook</b> a < b & c', '<b>Hook</b> a &lt; b &amp; c'],
      ['<img src=x onerror=alert(1)>hi', 'hi'],
      ['<B >x</B><br/>', '<b>x</b><br>'],
      ['<div onclick="x()">y</div>', '<div>y</div>'],
      ['<a href="javascript:x">l</a><svg onload=x>', 'l'],
      ['<scr<script>ipt>alert(1)</script>', '&lt;script&gt;alert(1)'],
      ['<img src=x onerror=alert(1)', '&lt;img src=x onerror=alert(1)'],
      ['a &amp; b &lt; &#x27;', 'a &amp; b &lt; &#x27;'],
    ];
    for (const [input, output] of cases) {
      expect(safeNoteContent(input)).toBe(output);
      expect(safeNoteContent(output)).toBe(output);
    }
  });

  it('reads canonical content first and an older text note escaped', () => {
    expect(readNoteContent({ content: '<b>a</b>', text: 'old' })).toBe('<b>a</b>');
    expect(readNoteContent({ content: '', text: 'old <x>' })).toBe('old &lt;x&gt;');
    expect(readNoteContent({ content: 5 })).toBe('');
    expect(readNoteContent(undefined)).toBe('');
  });
});

describe('proposal sketches', () => {
  const proposal = {
    id: DRAFT,
    roomId: DRAFT,
    sessionId: 'session',
    status: 'proposed',
    revision: 1,
    baseRevision: 0,
    input: input([slot]),
    quote: null,
    refToId: { frame: 'creative_1_0' },
    receipts: [],
  };
  const sketch = {
    ref: 'frame',
    url: 'https://storage.example/sketch.webp?token=t',
    width: 864,
    height: 1080,
    provisional: true,
    photo: 'library',
    layers: [{ name: 'Foto provisional', final: false }],
  };
  const previews = {
    status: 'ready',
    items: [sketch],
    skipped: 1,
    skippedVideos: 1,
    expiresAt: '2027-01-04T13:00:00Z',
  };

  it('shows sketches on the route view and never on a stored proposal', () => {
    expect(creativeProposalViewSchema.parse({ ...proposal, previews }).previews).toEqual(previews);
    expect(creativeProposalSchema.safeParse({ ...proposal, previews }).success).toBe(false);
    expect(
      creativeWorkspaceResponseSchema.parse({ roomId: DRAFT, proposal: { ...proposal, previews } })
        .proposal?.previews?.items[0]?.provisional,
    ).toBe(true);
    expect(creativeWorkspaceResponseSchema.parse({ roomId: DRAFT, proposal }).proposal).toEqual(
      proposal,
    );
  });

  it('refuses unknown fields, photo sources and more sketches than the cap', () => {
    expect(creativeSketchesSchema.safeParse({ status: 'pending', items: [] }).success).toBe(true);
    expect(
      creativeSketchesSchema.safeParse({ ...previews, items: [{ ...sketch, bucket: 'b' }] })
        .success,
    ).toBe(false);
    expect(
      creativeSketchesSchema.safeParse({ ...previews, items: [{ ...sketch, photo: 'generated' }] })
        .success,
    ).toBe(false);
    expect(
      creativeSketchesSchema.safeParse({ ...previews, items: Array(9).fill(sketch) }).success,
    ).toBe(false);
    expect(creativeSketchesSchema.safeParse({ status: 'drawing', items: [] }).success).toBe(false);
  });

  it('says how many video pieces have no sketch, even when nothing could be drawn', () => {
    const onlyVideo = { status: 'unavailable', items: [], skipped: 2, skippedVideos: 2 };
    expect(creativeSketchesSchema.parse(onlyVideo)).toEqual(onlyVideo);
    expect(creativeSketchesSchema.safeParse({ ...onlyVideo, skippedVideos: -1 }).success).toBe(
      false,
    );
  });
});

describe('what Live asks for: new or variation, post or campaign', () => {
  const base = { media: 'image', label: 'Carrusel de verano', draftId: DRAFT };
  const variation = { ref: 'frame', group: '1', changes: [{ kind: 'hook', text: 'Pregunta' }] };
  const campaign = {
    platform: 'meta',
    adAccountId: 'act_1',
    campaignId: '10',
    adSets: [{ id: '20' }],
    ads: [{ ref: 'frame', name: 'Hook A', primaryText: 'Ven', linkUrl: 'https://a.example' }],
  };
  const issues = (extra: object, placements: unknown[] = []) =>
    creativeInputSchema
      .safeParse({ ...input(placements), ...extra })
      .error?.issues.map((issue) => issue.message) ?? [];

  it('derives kind, destination and references from the batch itself', () => {
    const fresh = creativeInputSchema.parse({
      ...input([slot]),
      connections: [{ from_ref: 'moodboard', to_ref: 'frame' }],
    });
    expect(creativeKindOf(fresh)).toBe('new');
    expect(creativeDestinationOf(fresh)).toBe('organic_post');
    expect(creativeReferencesOf(fresh)).toEqual(['moodboard']);
    const varied = creativeInputSchema.parse({
      ...input([]),
      base: { media: 'image', label: 'Hero', nodeId: 'saved' },
      variations: [variation],
      campaign,
      connections: [
        { from_ref: 'base', to_ref: 'frame' },
        { from_ref: 'saved', to_ref: 'frame' },
      ],
    });
    expect(creativeKindOf(varied)).toBe('variation');
    expect(creativeDestinationOf(varied)).toBe('campaign_ad');
    expect(creativeReferencesOf(varied)).toEqual([]);
    expect(creativeDestinationOf(creativeInputSchema.parse(input([])))).toBeNull();
  });

  it('refuses a variation without its base, unknown pieces and a taken base ref', () => {
    expect(issues({ base, variations: [variation] })).toEqual([]);
    expect(issues({ variations: [variation] })).toContain(
      'A variation needs the piece it starts from',
    );
    expect(issues({ base, variations: [{ ...variation, ref: 'nope' }] })).toContain(
      'Unknown variation reference',
    );
    expect(issues({ base, nodes: [{ ref: 'base', type: 'nanoGen' }] })).toContain(
      '"base" names the base piece',
    );
    expect(issues({ base: { media: 'image', label: 'Hero' } })).toHaveLength(1);
  });

  it('keeps posts and ads apart, other platforms out and the ad count within one plan', () => {
    expect(issues({ campaign })).toEqual([]);
    expect(issues({ campaign }, [slot])).toContain('Propose posts and campaign ads separately');
    expect(issues({ campaign: { ...campaign, platform: 'google' } })).toHaveLength(1);
    const adSets = Array.from({ length: CREATIVE_CAMPAIGN_AD_LIMIT }, (_, i) => ({
      id: String(i),
    }));
    expect(issues({ campaign: { ...campaign, adSets } })).toEqual([]);
    const two = [campaign.ads[0], { ...campaign.ads[0], name: 'Hook B' }];
    expect(issues({ campaign: { ...campaign, adSets, ads: two } })).toHaveLength(1);
    const replacing = Array.from({ length: 7 }, (_, i) => ({
      ...campaign.ads[0],
      name: `Hook ${i}`,
      replacesAdId: `9${i}`,
    }));
    expect(issues({ campaign: { ...campaign, ads: replacing.slice(0, 6) } })).toEqual([]);
    expect(issues({ campaign: { ...campaign, ads: replacing } })).toHaveLength(1);
    expect(
      issues({ campaign: { ...campaign, ads: [campaign.ads[0], campaign.ads[0]] } }),
    ).toContain('Give each ad its own name');
  });

  it('builds the Canvas link with and without the conversation', () => {
    expect(creativeCanvasPath(DRAFT, 's 1')).toBe(
      `/organic?roomId=${DRAFT}&panes=chat%2Ccanvas&sessionId=s+1`,
    );
    expect(creativeCanvasPath(DRAFT)).not.toContain('sessionId');
  });
});
