import { describe, expect, it } from 'bun:test';
import { liveOpsResponseSchema } from '../http';
import {
  getLiveCatalogEntry,
  LIVE_RETIRED_REPLACEMENTS,
  LIVE_RETIRED_TYPES,
  liveCatalogOffers,
  liveOfferedTypeOf,
  liveRetiredNote,
} from './index';

describe('retired catalog types', () => {
  it('names only types the catalog still holds, so they keep drawing where they are', () => {
    for (const type of LIVE_RETIRED_TYPES) expect(getLiveCatalogEntry(type)?.type).toBe(type);
    expect(LIVE_RETIRED_TYPES.size).toBe(19);
  });

  it('are no longer offered; every other type is', () => {
    expect(liveCatalogOffers({ type: 'paid-result-hero' })).toBe(false);
    expect(liveCatalogOffers({ type: 'paid-top-campaigns' })).toBe(true);
  });

  it('each names an offered replacement of the same product and plan, or none', () => {
    for (const [type, replacement] of Object.entries(LIVE_RETIRED_REPLACEMENTS)) {
      if (replacement === null) continue;
      const retired = getLiveCatalogEntry(type);
      const offered = getLiveCatalogEntry(replacement);
      expect(offered?.type).toBe(replacement);
      expect(LIVE_RETIRED_TYPES.has(replacement)).toBe(false);
      expect(offered?.product).toBe(retired?.product);
      expect(offered?.requires?.plan).toBe(retired?.requires?.plan);
    }
  });

  it('a new place lands as the offered type, its replacement, or nothing', () => {
    expect(liveOfferedTypeOf('paid-top-campaigns')).toBe('paid-top-campaigns');
    expect(liveOfferedTypeOf('paid-results-by-kind')).toBe('paid-channels-glance');
    expect(liveOfferedTypeOf('opt-meta-events')).toBe('paid-campaign-results-mix');
    expect(liveOfferedTypeOf('opt-google-pmax')).toBeNull();
    // A type the catalog does not know is the caller's to refuse, as before.
    expect(liveOfferedTypeOf('no-such-type')).toBe('no-such-type');
  });

  it('tells the caller in one line what happened to the place', () => {
    expect(liveRetiredNote('paid-top-campaigns')).toBeNull();
    const replaced = liveRetiredNote('paid-result-hero');
    expect(replaced).toEqual({
      type: 'paid-result-hero',
      replacedBy: 'paid-channels-glance',
      note: 'paid-result-hero is retired from the Live catalog; paid-channels-glance was placed instead, with the same figures.',
    });
    const refused = liveRetiredNote('paid-account-coverage');
    expect(refused?.replacedBy).toBeNull();
    expect(refused?.note).toContain('nothing was placed');
    for (const type of LIVE_RETIRED_TYPES) expect(liveRetiredNote(type)?.note).not.toContain('\n');
  });

  it('the ops answer may carry the notes, and stays valid without them', () => {
    expect(liveOpsResponseSchema.safeParse({ modules: [] }).success).toBe(true);
    const note = liveRetiredNote('opt-google-signal');
    expect(liveOpsResponseSchema.safeParse({ modules: [], retired: [note] }).success).toBe(true);
  });
});
