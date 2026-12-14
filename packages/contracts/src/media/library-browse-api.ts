import { z } from 'zod';
import {
  mediaAssetSchema,
  mediaKindSchema,
  mediaReviewStatusSchema,
  mediaSourceSchema,
} from './asset';
import {
  CURRENT_USER_FILTER_TOKEN,
  type CustomFieldFilter,
  customFieldFilterSchema,
} from './custom-fields';
import {
  DEFAULT_LIBRARY_SORT,
  type LibraryBrowseQuery,
  libraryBrowseQuerySchema,
  libraryBrowseRpcQuery,
  libraryBrowseSortSpecs,
  librarySortSchema,
  parseLibraryThenBy,
} from './library-browse';
import { mediaSearchResponseSchema } from './search';

/**
 * The Library's read routes on the Backend (LIBRARY_API.browse, facets, assets, assetsTrash,
 * search): how their query strings read, what they answer, and the browse RPC's arguments. The
 * page builds the URLs, the Backend reads them, and the bench grades the same RPC mapping.
 */

/** A comma list off a URL (`tags=a,b`): trimmed, empties dropped, deduped. */
export function parseTagsParam(value: string | null | undefined): string[] {
  if (!value) return [];
  return [
    ...new Set(
      value
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  ];
}

function jsonParam(value: string | null): unknown {
  if (!value) return undefined;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    // Handed on as-is so the schema refuses it by name instead of it silently widening a view.
    return value;
  }
}

/** The structured browse fields off a URL, ready for libraryBrowseQuerySchema. */
export function libraryBrowseExtrasFromParams(get: (key: string) => string | null) {
  return {
    families: parseTagsParam(get('families')),
    ranges: jsonParam(get('ranges')),
    technical: jsonParam(get('technical')),
    fieldRanges: jsonParam(get('fieldRanges')) ?? [],
    thenBy: parseLibraryThenBy(get('thenBy')),
  };
}

// A filter set past this is not a filter, it is a query language.
export const MAX_FIELD_FILTERS = 20;

/** Cleared, in every shape a stored value could take. */
export function isEmptyFieldValue(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

// A stored scalar as the string a filter carries it as: 12 → "12", true → "true".
function filterLiteral(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
}

/**
 * Filters may name the viewer as CURRENT_USER_FILTER_TOKEN ("Assigned to me"), so one saved
 * collection means a different person for everyone who opens it. The token is replaced with
 * the viewer's id before any value is compared.
 */
export function resolveViewerToken(
  filters: readonly CustomFieldFilter[],
  viewerId: string,
): CustomFieldFilter[] {
  return filters.map((filter) =>
    filter.values.includes(CURRENT_USER_FILTER_TOKEN)
      ? {
          ...filter,
          values: filter.values.map((value) =>
            value === CURRENT_USER_FILTER_TOKEN ? viewerId : value,
          ),
        }
      : filter,
  );
}

/**
 * Does a STORED value satisfy the filter? `is_empty` is answered here for a row that exists but
 * holds nothing; an asset with no row at all never reaches this predicate (absence is the
 * common case, resolved as a complement by the Backend's field-filter read).
 */
export function matchesFieldFilter(value: unknown, filter: CustomFieldFilter): boolean {
  switch (filter.operator) {
    case 'is_empty':
      return isEmptyFieldValue(value);
    case 'any_of': {
      if (filter.values.length === 0) return false;
      // One predicate for every choice type: a single_select/status/user/rating holds one
      // value, a multi_select holds many, and "any of" is overlap either way. Filter values
      // travel as strings, so a rating 4 matches "4".
      const held = Array.isArray(value) ? value : [value];
      return held.some((entry) => {
        const literal = filterLiteral(entry);
        return literal !== null && filter.values.includes(literal);
      });
    }
    case 'is': {
      const wanted = filter.values[0];
      if (wanted === undefined) return false;
      return filterLiteral(value) === wanted;
    }
    default:
      return false;
  }
}

export const fieldFiltersSchema = z.array(customFieldFilterSchema).max(MAX_FIELD_FILTERS);

export type FieldFiltersParse =
  | { ok: true; filters: CustomFieldFilter[] }
  | { ok: false; reason: string };

/** The `fieldFilters` query param: a JSON array of filters. */
export function serializeFieldFilters(filters: readonly CustomFieldFilter[]): string {
  return JSON.stringify(filters);
}

/**
 * Strict on purpose. A malformed filter that is silently dropped returns MORE assets than the
 * caller asked for, which reads as "nothing matched your other filters either" — the one
 * failure mode a filter UI must never have.
 */
export function parseFieldFiltersParam(raw: string | null | undefined): FieldFiltersParse {
  if (!raw || raw.trim().length === 0) return { ok: true, filters: [] };

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'fieldFilters is not valid JSON' };
  }

  const parsed = fieldFiltersSchema.safeParse(json);
  if (!parsed.success) return { ok: false, reason: parsed.error.message };
  return { ok: true, filters: parsed.data };
}

function optionalBoolean(value: string | null): boolean | null | undefined {
  if (value === null) return undefined;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return null;
}

// Only a page of the browse reads these; the facet counts never did.
const BROWSE_PAGE_PARAMS = new Set(['frame', 'sortField', 'cursor', 'limit']);

export type LibraryBrowseParamsParse =
  | { ok: true; query: LibraryBrowseQuery }
  | { ok: false; reason: string };

/**
 * The browse and facets routes' query string as one LibraryBrowseQuery. A malformed filter is
 * refused by name, never dropped: dropping it would widen the result.
 */
export function parseLibraryBrowseParams(
  getParam: (key: string) => string | null,
  read: 'page' | 'facets' = 'page',
): LibraryBrowseParamsParse {
  const get = (key: string) =>
    read === 'facets' && BROWSE_PAGE_PARAMS.has(key) ? null : getParam(key);
  const fieldFilters = parseFieldFiltersParam(get('fieldFilters'));
  if (!fieldFilters.ok) return fieldFilters;
  const limit = get('limit');
  const parsed = libraryBrowseQuerySchema.safeParse({
    ...libraryBrowseExtrasFromParams(get),
    reviewStateIds: parseTagsParam(get('reviewStateIds')),
    fieldFilters: fieldFilters.filters,
    brandId: get('brandId'),
    mediaType: get('mediaType') ?? undefined,
    createdWith: parseTagsParam(get('createdWith')),
    placements: parseTagsParam(get('placements')),
    tags: parseTagsParam(get('tags')),
    reviewStatuses: parseTagsParam(get('reviewStatuses')),
    ownerIds: parseTagsParam(get('ownerIds')),
    campaignIds: parseTagsParam(get('campaignIds')),
    projectIds: parseTagsParam(get('projectIds')),
    usageRights: parseTagsParam(get('usageRights')),
    destination: get('destination') ?? undefined,
    aspectRatios: parseTagsParam(get('aspectRatios')),
    previewFrame: get('frame') ?? undefined,
    collectionId: get('collection') ?? get('collectionId'),
    used: optionalBoolean(get('used')),
    shared: optionalBoolean(get('shared')),
    leadingOnly: optionalBoolean(get('leadingOnly')) ?? undefined,
    templateOnly: optionalBoolean(get('templateOnly')) ?? undefined,
    ratios: parseTagsParam(get('ratios')),
    fonts: parseTagsParam(get('fonts')),
    search: get('search') ?? undefined,
    sort: get('sort') ?? undefined,
    performanceWindow: get('performanceWindow') ?? undefined,
    layout: get('layout') ?? undefined,
    sortFieldId: get('sortField') ?? undefined,
    cursor: get('cursor'),
    limit: limit ? Number(limit) : undefined,
  });
  return parsed.success
    ? { ok: true, query: parsed.data }
    : { ok: false, reason: parsed.error.message };
}

/**
 * p_query for media.library_browse_assets and library_browse_facet_counts. Every filter travels
 * inside ONE jsonb argument, so a new filter is a new key, never a new argument: a second
 * overload is what takes a PostgREST RPC down.
 */
export function libraryBrowseQueryArg(query: LibraryBrowseQuery): Record<string, unknown> {
  return {
    ...libraryBrowseRpcQuery(query),
    ...(query.collectionId ? { collectionId: query.collectionId } : {}),
  };
}

/** The keyset position after a row: its sort key values, then its id. */
export type LibraryBrowseCursor = { keys: unknown[]; id: string };

export function libraryBrowseAssetsArgs(
  query: LibraryBrowseQuery,
  cursor: LibraryBrowseCursor | null,
  limit: number = query.limit,
) {
  return {
    p_brand_id: query.brandId,
    p_query: libraryBrowseQueryArg(query),
    p_sorts: libraryBrowseSortSpecs(query),
    p_cursor: cursor,
    p_limit: limit,
  };
}

export function libraryBrowseFacetArgs(query: LibraryBrowseQuery) {
  return { p_brand_id: query.brandId, p_query: libraryBrowseQueryArg(query) };
}

export const LIBRARY_ASSETS_PAGE_SIZE = 48;

/** GET assets: the offset-paged list the board, pickers and single-asset lookups read. */
export const libraryAssetsQuerySchema = z.object({
  brandId: z.string().uuid(),
  assetId: z.string().uuid().optional(),
  collectionId: z.string().uuid().optional(),
  source: mediaSourceSchema.optional(),
  kind: mediaKindSchema.optional(),
  /** A comma list, every one required. */
  tags: z.string().optional(),
  reviewStatus: mediaReviewStatusSchema.optional(),
  sort: librarySortSchema.default(DEFAULT_LIBRARY_SORT),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(96).default(LIBRARY_ASSETS_PAGE_SIZE),
});
export type LibraryAssetsQuery = z.infer<typeof libraryAssetsQuerySchema>;

export const libraryAssetsPageSchema = z
  .object({
    items: z.array(mediaAssetSchema),
    nextOffset: z.number().int().nonnegative().nullable(),
  })
  .strict();
export type LibraryAssetsPage = z.infer<typeof libraryAssetsPageSchema>;

/**
 * Which ranking produced a text search, so the search bar can say honestly when it fell back to
 * keywords (a brand whose media was never analyzed has no embeddings). 'hybrid' is meaning hits
 * plus keyword-only hits; 'filters' is no words, only filters, newest first.
 */
export const librarySearchStrategySchema = z.enum(['semantic', 'lexical', 'hybrid', 'filters']);
export type LibrarySearchStrategy = z.infer<typeof librarySearchStrategySchema>;

/** POST search's answer: a text search names its strategy, a similar search does not. */
export const librarySearchResponseSchema = mediaSearchResponseSchema.extend({
  strategy: librarySearchStrategySchema.optional(),
});
export type LibrarySearchResponse = z.infer<typeof librarySearchResponseSchema>;
