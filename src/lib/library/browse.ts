// The Library's browse, listing, trash and search reads, as the Frontend calls them. All five
// run on the Backend as the caller (LIBRARY_API). Pages of assets are typed, not parsed: the
// Backend builds them with the contracts mapper, and one off-contract row must not blank a grid.

import {
  LIBRARY_API,
  type LibraryAssetsPage,
  type LibraryBrowseFacets,
  type LibraryBrowsePage,
  type LibrarySearchResponse,
  type LibraryTrashPage,
  libraryBrowseFacetsSchema,
  libraryTrashPageSchema,
  type MediaAsset,
  type mediaSearchRequestSchema,
} from '@continuum/contracts';
import type { z } from 'zod';
import { http } from '@/lib/api/http';

type QueryParams = URLSearchParams | Record<string, string>;

const withQuery = (path: string, params: QueryParams) =>
  `${path}?${new URLSearchParams(params).toString()}`;

/** One keyset page of the grid under its filters (buildLibraryBrowseParams). */
export function browseLibrary(
  params: QueryParams,
  signal?: AbortSignal,
): Promise<LibraryBrowsePage> {
  return http.request<LibraryBrowsePage>({ path: withQuery(LIBRARY_API.browse, params), signal });
}

/** The counts the filter bar shows beside each value, under the same filters as the grid. */
export function fetchLibraryFacets(params: QueryParams): Promise<LibraryBrowseFacets> {
  return http.request({
    path: withQuery(LIBRARY_API.facets, params),
    schema: libraryBrowseFacetsSchema,
  });
}

/** One offset page of the brand's assets (libraryAssetsQuerySchema names the params). */
export function listLibraryAssets(
  params: QueryParams,
  signal?: AbortSignal,
): Promise<LibraryAssetsPage> {
  return http.request<LibraryAssetsPage>({ path: withQuery(LIBRARY_API.assets, params), signal });
}

/** One asset by id; null when the brand has no such live asset. */
export async function findLibraryAsset(
  brandId: string,
  assetId: string,
  signal?: AbortSignal,
): Promise<MediaAsset | null> {
  const page = await listLibraryAssets({ brandId, assetId, limit: '1' }, signal);
  return page.items.find((item) => item.id === assetId) ?? null;
}

/** Soft-deleted assets still inside the retention window, newest deletion first. */
export function listLibraryTrash(brandId: string): Promise<LibraryTrashPage> {
  return http.request({
    path: withQuery(LIBRARY_API.assetsTrash, { brandId }),
    schema: libraryTrashPageSchema,
  });
}

/** A text or similar-image search, ranked on the Backend with every filter inside the ranking. */
export function searchLibrary(
  request: z.input<typeof mediaSearchRequestSchema>,
  signal?: AbortSignal,
): Promise<LibrarySearchResponse> {
  return http.request<LibrarySearchResponse>({
    path: LIBRARY_API.search,
    method: 'POST',
    body: request,
    signal,
  });
}
