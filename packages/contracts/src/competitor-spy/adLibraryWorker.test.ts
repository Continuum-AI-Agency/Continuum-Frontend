import { describe, expect, it } from 'bun:test';

import {
  AD_LIBRARY_MAX_ADS_PER_PAGE,
  AD_LIBRARY_MAX_TARGETS,
  adLibraryAdsRequestSchema,
  adLibraryAdsResponseSchema,
  adLibraryPagesRequestSchema,
} from './adLibraryWorker';

const target = { pageId: '189799134443528', country: 'MX', limit: 50 };

describe('adLibraryAdsRequestSchema', () => {
  it('accepts a batch up to the cap and refuses one past it', () => {
    expect(adLibraryAdsRequestSchema.safeParse({ targets: [target] }).success).toBe(true);
    const full = Array.from({ length: AD_LIBRARY_MAX_TARGETS }, () => target);
    expect(adLibraryAdsRequestSchema.safeParse({ targets: full }).success).toBe(true);
    expect(adLibraryAdsRequestSchema.safeParse({ targets: [...full, target] }).success).toBe(false);
    expect(adLibraryAdsRequestSchema.safeParse({ targets: [] }).success).toBe(false);
  });

  it('refuses a non-numeric Page id, a lowercase country and an out-of-range limit', () => {
    for (const bad of [
      { ...target, pageId: 'SmartFitMx' },
      { ...target, country: 'mx' },
      { ...target, limit: 0 },
      { ...target, limit: AD_LIBRARY_MAX_ADS_PER_PAGE + 1 },
    ]) {
      expect(adLibraryAdsRequestSchema.safeParse({ targets: [bad] }).success).toBe(false);
    }
  });
});

describe('adLibraryAdsResponseSchema', () => {
  it('round-trips an ad and a named error', () => {
    const response = {
      results: [
        {
          pageId: target.pageId,
          country: 'MX',
          status: 'ok' as const,
          ads: [
            {
              adArchiveId: '1',
              pageId: target.pageId,
              pageName: 'Smart Fit México',
              isActive: true,
              startDate: '2026-10-01T07:00:00.000Z',
              endDate: null,
              platforms: ['facebook'],
              body: null,
              title: null,
              caption: null,
              cta: null,
              linkUrl: null,
              imageUrls: ['https://scontent.xx.fbcdn.net/a.jpg'],
              videoUrls: [],
            },
          ],
        },
        {
          pageId: '2',
          country: 'MX',
          status: 'error' as const,
          error: { code: 'login_wall' as const, message: 'x' },
          ads: [],
        },
      ],
    };
    expect(adLibraryAdsResponseSchema.parse(JSON.parse(JSON.stringify(response)))).toEqual(
      response,
    );
    expect(
      adLibraryAdsResponseSchema.safeParse({
        results: [{ ...response.results[1], error: { code: 'empty', message: 'x' } }],
      }).success,
    ).toBe(false);
  });
});

describe('adLibraryPagesRequestSchema', () => {
  it('trims the query and requires an ISO-2 country', () => {
    expect(adLibraryPagesRequestSchema.parse({ query: '  Sport City ', country: 'MX' }).query).toBe(
      'Sport City',
    );
    expect(adLibraryPagesRequestSchema.safeParse({ query: '   ', country: 'MX' }).success).toBe(
      false,
    );
    expect(adLibraryPagesRequestSchema.safeParse({ query: 'x', country: 'MEX' }).success).toBe(
      false,
    );
  });
});
