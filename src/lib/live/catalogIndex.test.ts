// The slim catalog the canvas ships is the full LIVE_CATALOG, reduced: every type, its size, its
// windows and whether it reads months, and every title. When this fails the catalog changed: run
// `bun src/lib/live/catalogIndex.gen.ts` and Biome on the two generated files.

import { describe, expect, it } from 'bun:test';
import {
  getLiveCatalogEntry,
  LIVE_CATALOG,
  liveEntryReadsMonths,
  liveEntryWindows,
} from '@continuum/contracts';
import {
  liveCatalogArchetype,
  liveCatalogReadsMonths,
  liveCatalogSize,
  liveCatalogWindows,
  loadLiveCatalogTitles,
} from './catalogIndex';
import { deriveCatalogIndex, deriveCatalogTitles } from './catalogIndex.gen';
import { LIVE_CATALOG_INDEX_DATA } from './catalogIndex.generated';

describe('the slim Live catalog', () => {
  it('is in step with LIVE_CATALOG (regenerate when this fails)', async () => {
    expect(LIVE_CATALOG_INDEX_DATA).toEqual(deriveCatalogIndex());
    expect(await loadLiveCatalogTitles()).toEqual(deriveCatalogTitles());
  });

  it('answers what the canvas asks the full catalog, for every type', () => {
    for (const entry of LIVE_CATALOG) {
      expect(liveCatalogSize(entry.type)).toBe(getLiveCatalogEntry(entry.type)?.size);
      expect(liveCatalogArchetype(entry.type)).toBe(entry.archetype);
      expect(liveCatalogWindows(entry.type)).toEqual(liveEntryWindows(entry));
      expect(liveCatalogReadsMonths(entry.type)).toBe(liveEntryReadsMonths(entry));
    }
  });

  it('knows nothing of a type outside the catalog', () => {
    for (const type of ['not-a-live-type', 'constructor', '__proto__']) {
      expect(liveCatalogSize(type)).toBeUndefined();
      expect(liveCatalogArchetype(type)).toBeUndefined();
      expect(liveCatalogWindows(type)).toEqual([]);
      expect(liveCatalogReadsMonths(type)).toBe(false);
    }
  });
});
