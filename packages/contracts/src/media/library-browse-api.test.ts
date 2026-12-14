import { describe, expect, it } from 'bun:test';
import type { CustomFieldFilter } from './custom-fields';
import { libraryBrowseQuerySchema } from './library-browse';
import {
  isEmptyFieldValue,
  libraryBrowseAssetsArgs,
  libraryBrowseFacetArgs,
  librarySearchResponseSchema,
  matchesFieldFilter,
  parseFieldFiltersParam,
  parseLibraryBrowseParams,
  parseTagsParam,
  resolveViewerToken,
  serializeFieldFilters,
} from './library-browse-api';

const brandId = '11111111-1111-4111-8111-111111111111';
const collectionId = '22222222-2222-4222-8222-222222222222';
const fieldId = '33333333-3333-4333-8333-333333333333';

const paramsOf = (query: string) => {
  const params = new URLSearchParams(query);
  return (key: string) => params.get(key);
};

describe('parseTagsParam', () => {
  it('splits, trims, drops empties and dedupes, keeping case', () => {
    expect(parseTagsParam(' launch,Launch, ,winning,launch ')).toEqual([
      'launch',
      'Launch',
      'winning',
    ]);
  });

  it('returns [] for null, undefined and empty', () => {
    expect(parseTagsParam(null)).toEqual([]);
    expect(parseTagsParam(undefined)).toEqual([]);
    expect(parseTagsParam('')).toEqual([]);
  });
});

describe('parseLibraryBrowseParams', () => {
  it('hands the browse BOTH the base statuses and the custom states, with the tags', () => {
    const parsed = parseLibraryBrowseParams(
      paramsOf(
        `brandId=${brandId}&tags=bench-review-run&reviewStatuses=approved&destination=home&sort=updated_desc&reviewStateIds=${fieldId}`,
      ),
    );
    expect(parsed.ok && parsed.query).toMatchObject({
      reviewStatuses: ['approved'],
      reviewStateIds: [fieldId],
      tags: ['bench-review-run'],
    });
  });

  it('reads Format, ranges, technical predicates and thenBy off the URL', () => {
    const ranges = encodeURIComponent(JSON.stringify({ resolution: { min: 2160 } }));
    const technical = encodeURIComponent(JSON.stringify({ videoCodecs: ['prores'] }));
    const parsed = parseLibraryBrowseParams(
      paramsOf(
        `brandId=${brandId}&families=video,design&ranges=${ranges}&technical=${technical}&sort=frame_rate_asc&thenBy=size:desc`,
      ),
    );
    expect(parsed.ok && parsed.query).toMatchObject({
      families: ['video', 'design'],
      ranges: { resolution: { min: 2160 } },
      technical: { videoCodecs: ['prores'] },
      sort: 'frame_rate_asc',
      thenBy: [{ key: 'size', dir: 'desc' }],
    });
  });

  it('refuses a range that is not JSON, a malformed state id and bad field filters', () => {
    expect(parseLibraryBrowseParams(paramsOf(`brandId=${brandId}&ranges=4k`)).ok).toBe(false);
    expect(parseLibraryBrowseParams(paramsOf(`brandId=${brandId}&reviewStateIds=legal`)).ok).toBe(
      false,
    );
    expect(parseLibraryBrowseParams(paramsOf(`brandId=${brandId}&fieldFilters=%7Bnot`))).toEqual({
      ok: false,
      reason: 'fieldFilters is not valid JSON',
    });
  });

  it('reads the collection under either name, and a page cursor only for a page', () => {
    const page = parseLibraryBrowseParams(
      paramsOf(`brandId=${brandId}&collection=${collectionId}&cursor=abc&limit=12&frame=story`),
    );
    expect(page.ok && page.query).toMatchObject({
      collectionId,
      cursor: 'abc',
      limit: 12,
      previewFrame: 'story',
    });
    const facets = parseLibraryBrowseParams(
      paramsOf(`brandId=${brandId}&collectionId=${collectionId}&cursor=abc&limit=oops`),
      'facets',
    );
    expect(facets.ok && facets.query).toMatchObject({ collectionId, cursor: null, limit: 48 });
  });
});

describe('libraryBrowseAssetsArgs', () => {
  it('a default browse sends no filter and newest first', () => {
    const args = libraryBrowseAssetsArgs(libraryBrowseQuerySchema.parse({ brandId }), null);
    expect(args.p_query).toEqual({ performanceWindow: 'd30' });
    expect(args.p_sorts).toEqual([{ key: 'created', dir: 'desc' }]);
    expect(args.p_limit).toBe(48);
  });

  it('every filter rides p_query by its contract name, empties dropped', () => {
    const query = libraryBrowseQuerySchema.parse({
      brandId,
      collectionId,
      destination: 'home',
      aspectRatios: ['9:16'],
      families: ['video', 'design'],
      ranges: { durationMs: { min: 30_001 }, resolution: { min: 2160 } },
      technical: { videoCodecs: ['prores'] },
      reviewStateIds: [fieldId],
      fieldRanges: [{ fieldId, min: 4 }],
      used: false,
      tags: [],
    });
    expect(libraryBrowseFacetArgs(query).p_query).toEqual({
      collectionId,
      destination: 'home',
      aspectRatios: ['9:16'],
      families: ['video', 'design'],
      ranges: { durationMs: { min: 30_001 }, resolution: { min: 2160 } },
      technical: { videoCodecs: ['prores'] },
      reviewStateIds: [fieldId],
      fieldRanges: [{ fieldId, min: 4 }],
      used: false,
      performanceWindow: 'd30',
    });
  });

  it('sort then thenBy become ordered keys, a field sort names its field', () => {
    const query = libraryBrowseQuerySchema.parse({
      brandId,
      sort: 'field_desc',
      sortFieldId: fieldId,
      thenBy: [
        { key: 'size', dir: 'asc' },
        { key: `field:${fieldId}`, dir: 'asc' },
      ],
    });
    expect(libraryBrowseAssetsArgs(query, null).p_sorts).toEqual([
      { key: `field:${fieldId}`, dir: 'desc' },
      { key: 'size', dir: 'asc' },
    ]);
    expect(
      libraryBrowseAssetsArgs(libraryBrowseQuerySchema.parse({ brandId, sort: 'most_used' }), null)
        .p_sorts,
    ).toEqual([{ key: 'usage', dir: 'desc' }]);
  });
});

describe('isEmptyFieldValue', () => {
  it('treats null, blank text, and the empty list as empty', () => {
    expect(isEmptyFieldValue(null)).toBe(true);
    expect(isEmptyFieldValue('  ')).toBe(true);
    expect(isEmptyFieldValue([])).toBe(true);
  });

  it('treats any held value as filled', () => {
    expect(isEmptyFieldValue('r1')).toBe(false);
    expect(isEmptyFieldValue(['spring'])).toBe(false);
  });
});

describe('matchesFieldFilter', () => {
  const anyOf = (values: string[]): CustomFieldFilter => ({
    fieldId: 'f1',
    operator: 'any_of',
    values,
  });

  it('any_of overlaps a single_select value', () => {
    expect(matchesFieldFilter('r1', anyOf(['r1', 'r2']))).toBe(true);
    expect(matchesFieldFilter('r3', anyOf(['r1', 'r2']))).toBe(false);
  });

  it('any_of overlaps a multi_select value', () => {
    expect(matchesFieldFilter(['winter', 'summer'], anyOf(['summer']))).toBe(true);
    expect(matchesFieldFilter(['winter'], anyOf(['summer']))).toBe(false);
  });

  it('any_of with no values matches nothing', () => {
    expect(matchesFieldFilter('r1', anyOf([]))).toBe(false);
  });

  it('is compares the scalar exactly', () => {
    const filter: CustomFieldFilter = { fieldId: 'f1', operator: 'is', values: ['2026-07-12'] };
    expect(matchesFieldFilter('2026-07-12', filter)).toBe(true);
    expect(matchesFieldFilter('2026-07-13', filter)).toBe(false);
    expect(matchesFieldFilter(['2026-07-12'], filter)).toBe(false);
  });

  it('is_empty matches a row that holds nothing', () => {
    const filter: CustomFieldFilter = { fieldId: 'f1', operator: 'is_empty', values: [] };
    expect(matchesFieldFilter(null, filter)).toBe(true);
    expect(matchesFieldFilter('r1', filter)).toBe(false);
  });

  it('matches numbers, booleans and ratings through their string form', () => {
    expect(matchesFieldFilter(4, { fieldId: 'f', operator: 'any_of', values: ['4', '5'] })).toBe(
      true,
    );
    expect(matchesFieldFilter(3, { fieldId: 'f', operator: 'any_of', values: ['4', '5'] })).toBe(
      false,
    );
    expect(matchesFieldFilter(12.5, { fieldId: 'f', operator: 'is', values: ['12.5'] })).toBe(true);
    expect(matchesFieldFilter(false, { fieldId: 'f', operator: 'is', values: ['false'] })).toBe(
      true,
    );
    expect(matchesFieldFilter(true, { fieldId: 'f', operator: 'is', values: ['false'] })).toBe(
      false,
    );
  });

  it('does not treat an unchecked checkbox as empty', () => {
    expect(matchesFieldFilter(false, { fieldId: 'f', operator: 'is_empty', values: [] })).toBe(
      false,
    );
  });
});

describe('parseFieldFiltersParam', () => {
  it('round-trips serialized filters', () => {
    const filters: CustomFieldFilter[] = [{ fieldId: 'f1', operator: 'any_of', values: ['r1'] }];
    expect(parseFieldFiltersParam(serializeFieldFilters(filters))).toEqual({ ok: true, filters });
  });

  it('defaults a missing values list to empty', () => {
    const parsed = parseFieldFiltersParam('[{"fieldId":"f1","operator":"is_empty"}]');
    expect(parsed.ok && parsed.filters[0]?.values).toEqual([]);
  });

  it('treats an absent param as no filters', () => {
    expect(parseFieldFiltersParam(null)).toEqual({ ok: true, filters: [] });
  });

  it('rejects malformed JSON and an unknown operator rather than widening the result set', () => {
    expect(parseFieldFiltersParam('{not json').ok).toBe(false);
    expect(parseFieldFiltersParam('[{"fieldId":"f1","operator":"greater_than"}]').ok).toBe(false);
  });
});

describe('resolveViewerToken', () => {
  it('replaces @me with the viewer and leaves other values alone', () => {
    const filters: CustomFieldFilter[] = [
      { fieldId: 'assignee', operator: 'any_of', values: ['@me', 'someone'] },
      { fieldId: 'stage', operator: 'any_of', values: ['done'] },
    ];
    expect(resolveViewerToken(filters, 'viewer-1')).toEqual([
      { fieldId: 'assignee', operator: 'any_of', values: ['viewer-1', 'someone'] },
      { fieldId: 'stage', operator: 'any_of', values: ['done'] },
    ]);
  });
});

describe('librarySearchResponseSchema', () => {
  it('reads the strategy a text search names, and a similar search that names none', () => {
    expect(
      librarySearchResponseSchema.parse({ mode: 'text', items: [], strategy: 'lexical' }).strategy,
    ).toBe('lexical');
    expect(
      librarySearchResponseSchema.parse({ mode: 'similar', items: [] }).strategy,
    ).toBeUndefined();
    expect(
      librarySearchResponseSchema.safeParse({ mode: 'text', items: [], strategy: 'vibes' }).success,
    ).toBe(false);
  });
});
