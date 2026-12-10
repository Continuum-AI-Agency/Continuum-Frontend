import { describe, expect, it } from 'bun:test';

import {
  type CompetitorAdReadRow,
  competitorAdsQueryInputSchema,
  competitorAdsToolInputSchema,
  metaAdLibraryUrl,
  runCompetitorAdsQuery,
} from './adsQuery';
import {
  COMPETITOR_MOVES_DEFAULT_LIMIT,
  competitorMovesQueryInputSchema,
  competitorMovesResultSchema,
  competitorMovesToolInputSchema,
} from './moves';
import { runCompetitorOrganicQuery } from './organicQuery';

const BRAND = '22222222-2222-4222-8222-222222222222';
const COMPETITOR = '33333333-3333-4333-8333-333333333333';
const SNAPSHOT = '44444444-4444-4444-8444-444444444444';

describe('competitorMovesQueryInputSchema', () => {
  it('defaults source and limit, leaves since/dimensions to the reader', () => {
    const parsed = competitorMovesQueryInputSchema.parse({ brandId: BRAND });
    expect(parsed).toEqual({
      brandId: BRAND,
      source: 'all',
      limit: COMPETITOR_MOVES_DEFAULT_LIMIT,
    });
  });

  it('rejects an unknown dimension, an out-of-range limit and unknown keys', () => {
    expect(
      competitorMovesQueryInputSchema.safeParse({ brandId: BRAND, dimensions: ['theme'] }).success,
    ).toBe(false);
    expect(competitorMovesQueryInputSchema.safeParse({ brandId: BRAND, limit: 201 }).success).toBe(
      false,
    );
    expect(competitorMovesQueryInputSchema.safeParse({ brandId: BRAND, extra: 1 }).success).toBe(
      false,
    );
  });

  it('the tool input omits brandId (each surface supplies it)', () => {
    expect(competitorMovesToolInputSchema.safeParse({ brandId: BRAND }).success).toBe(false);
    expect(
      competitorMovesToolInputSchema.parse({ dimensions: ['angle', 'cta'], source: 'paid' }),
    ).toEqual({
      dimensions: ['angle', 'cta'],
      source: 'paid',
      limit: COMPETITOR_MOVES_DEFAULT_LIMIT,
    });
  });
});

describe('competitorMovesResultSchema', () => {
  const row = {
    competitorId: COMPETITOR,
    competitorName: 'Smart Fit',
    dimension: 'angle',
    value: 'offer_discount',
    label: 'Discount offer',
    paid: { ads: 3, active: 2, medianDaysRunning: 14 },
    organic: { posts: 1, outlierShare: null },
    exemplarSnapshotIds: [SNAPSHOT],
    exemplarPostIds: ['1789'],
  };
  const result = {
    rows: [row],
    coverage: { paidTagged: 3, paidUntagged: 0, organicTagged: 1, organicUntagged: 4 },
    window: { since: '2026-07-20T00:00:00.000Z', until: '2026-10-18T00:00:00.000Z' },
    trackedCompetitorCount: 5,
  };

  it('parses a digest', () => {
    expect(competitorMovesResultSchema.parse(result)).toEqual(result);
  });

  it('caps exemplar ids at three', () => {
    const tooMany = { ...result, rows: [{ ...row, exemplarPostIds: ['1', '2', '3', '4'] }] };
    expect(competitorMovesResultSchema.safeParse(tooMany).success).toBe(false);
  });
});

describe('competitorAdsQueryInputSchema tag filters', () => {
  it('accepts the new filters and keeps the old defaults', () => {
    const parsed = competitorAdsQueryInputSchema.parse({
      brandId: BRAND,
      angleId: 'offer_discount',
      hookArchetype: 'scarcity',
      contentFormat: 'offer_promo',
      cta: 'book_appointment',
      minDaysRunning: 14,
      snapshotId: SNAPSHOT,
    });
    expect(parsed).toMatchObject({
      sort: 'last_seen_at',
      dir: 'desc',
      limit: 20,
      minDaysRunning: 14,
    });
  });

  it('rejects a non-uuid snapshotId and a zero minDaysRunning', () => {
    expect(competitorAdsToolInputSchema.safeParse({ snapshotId: 'abc' }).success).toBe(false);
    expect(competitorAdsToolInputSchema.safeParse({ minDaysRunning: 0 }).success).toBe(false);
  });
});

describe('runCompetitorAdsQuery widened summary', () => {
  const entry = (over: Partial<CompetitorAdReadRow> = {}): CompetitorAdReadRow => ({
    snapshotId: SNAPSHOT,
    competitorId: COMPETITOR,
    competitorName: 'Smart Fit',
    competitorSlug: 'smart-fit',
    sourceAdId: '1234567890',
    firstSeenAt: '2026-09-01T00:00:00Z',
    lastSeenAt: '2026-10-01T00:00:00Z',
    status: 'active',
    snapshotUrl: null,
    imageUrl: null,
    body: 'Inscríbete hoy',
    cta: 'Learn more',
    platforms: ['facebook'],
    deliveryStart: '2026-09-01',
    deliveryStop: null,
    analysis: null,
    ...over,
  });

  it('forwards the tag filters to the reader and maps tags, creative and ad library url', async () => {
    let seen: unknown;
    const result = await runCompetitorAdsQuery(
      {
        queryTimeline: async (query) => {
          seen = query;
          return [
            entry({
              tags: {
                angleId: 'offer_discount',
                hookArchetype: 'scarcity',
                contentFormat: null,
                cta: 'start_trial',
              },
              creativeUrl: 'https://signed.example/creative.jpg',
              creativeMediaType: 'image',
            }),
          ];
        },
        countTrackedCompetitors: async () => 1,
      },
      competitorAdsQueryInputSchema.parse({
        brandId: BRAND,
        angleId: 'offer_discount',
        minDaysRunning: 7,
      }),
    );

    expect(seen).toMatchObject({ angleId: 'offer_discount', minDaysRunning: 7, limit: 20 });
    expect(result.ads[0]).toMatchObject({
      tags: {
        angleId: 'offer_discount',
        hookArchetype: 'scarcity',
        contentFormat: null,
        cta: 'start_trial',
      },
      creativeUrl: 'https://signed.example/creative.jpg',
      creativeMediaType: 'image',
      adLibraryUrl: 'https://www.facebook.com/ads/library/?id=1234567890',
      analysis: null,
    });
  });

  it('a plain timeline entry (no tags, no creative) reports nulls, never a dangling media type', async () => {
    const result = await runCompetitorAdsQuery(
      {
        queryTimeline: async () => [entry({ creativeMediaType: 'video' })],
        countTrackedCompetitors: async () => 1,
      },
      competitorAdsQueryInputSchema.parse({ brandId: BRAND }),
    );
    expect(result.ads[0]).toMatchObject({ tags: null, creativeUrl: null, creativeMediaType: null });
  });

  it('widens the analysis summary with angle, funnel stage, asset type, value props and headline', async () => {
    const result = await runCompetitorAdsQuery(
      {
        queryTimeline: async () => [
          entry({
            analysis: {
              sentiment: 'urgent',
              sentimentScore: 0.3,
              hook: 'Últimos días',
              hookArchetype: 'scarcity',
              primaryTheme: 'membership',
              themes: ['price'],
              brandElements: [],
              valueProps: ['no enrollment fee'],
              copyTone: [],
              visualStyle: null,
              targetAudienceSignal: null,
              isAd: true,
              format: 'image',
              headline: 'Sin inscripción',
              primaryText: null,
              callToAction: null,
              textOverlay: null,
              angle: 'offer_discount',
              funnelStage: 'bof',
              assetType: 'static_image',
              taxonomyVersion: 2,
              analyzedFromImage: true,
            },
          }),
        ],
        countTrackedCompetitors: async () => 1,
      },
      competitorAdsQueryInputSchema.parse({ brandId: BRAND }),
    );
    expect(result.ads[0]?.analysis).toEqual({
      sentiment: 'urgent',
      hook: 'Últimos días',
      hookArchetype: 'scarcity',
      primaryTheme: 'membership',
      themes: ['price'],
      angle: 'offer_discount',
      funnelStage: 'bof',
      assetType: 'static_image',
      valueProps: ['no enrollment fee'],
      headline: 'Sin inscripción',
    });
  });

  it('encodes the archive id in the public url', () => {
    expect(metaAdLibraryUrl('a b')).toBe('https://www.facebook.com/ads/library/?id=a%20b');
  });
});

describe('runCompetitorOrganicQuery tags', () => {
  const post = (id: string) => ({
    competitorId: COMPETITOR,
    competitorName: 'Smart Fit',
    instagramUsername: 'smartfitmx',
    post: {
      id,
      shortcode: `sc-${id}`,
      permalink: `https://www.instagram.com/p/sc-${id}/`,
      kind: 'reel' as const,
      coverUrl: null,
      caption: 'Entrena hoy',
      timestamp: '2026-10-01T00:00:00Z',
      likeCount: 10,
      commentsCount: 2,
      mediaCount: 1,
      items: [],
    },
  });

  it("attaches each post's tags by competitor + post id, null when untagged", async () => {
    let asked: unknown;
    const result = await runCompetitorOrganicQuery(
      {
        listTrackedInstagramPosts: async () => [post('1'), post('2')],
        countTrackedCompetitors: async () => 1,
        listPostTags: async (_brandId, posts) => {
          asked = posts;
          return new Map([
            [
              `${COMPETITOR}:1`,
              {
                angleId: 'social_proof_peer',
                hookArchetype: 'social_proof',
                contentFormat: 'testimonial_review',
                cta: 'none',
              },
            ],
          ]);
        },
      },
      { brandId: BRAND, limit: 12 },
    );
    expect(asked).toEqual([
      { competitorId: COMPETITOR, postId: '1' },
      { competitorId: COMPETITOR, postId: '2' },
    ]);
    expect(result.posts.map((p) => p.tags)).toEqual([
      {
        angleId: 'social_proof_peer',
        hookArchetype: 'social_proof',
        contentFormat: 'testimonial_review',
        cta: 'none',
      },
      null,
    ]);
  });

  it('reports tags: null on every post without a tag reader', async () => {
    const result = await runCompetitorOrganicQuery(
      {
        listTrackedInstagramPosts: async () => [post('1')],
        countTrackedCompetitors: async () => 1,
      },
      { brandId: BRAND, limit: 12 },
    );
    expect(result.posts[0]?.tags).toBeNull();
  });
});
