import { describe, expect, it } from 'bun:test';
import { getLiveCatalogEntry, LIVE_RETIRED_TYPES, liveCatalogOffers } from './index';

describe('retired catalog types', () => {
  it('names only types the catalog still holds, so they keep drawing where they are', () => {
    for (const type of LIVE_RETIRED_TYPES) expect(getLiveCatalogEntry(type)?.type).toBe(type);
    expect(LIVE_RETIRED_TYPES.size).toBe(19);
  });

  it('are no longer offered; every other type is', () => {
    expect(liveCatalogOffers({ type: 'paid-result-hero' })).toBe(false);
    expect(liveCatalogOffers({ type: 'paid-top-campaigns' })).toBe(true);
  });
});
