'use client';

import {
  CAROUSEL_SLIDE_TAG,
  type CustomFieldFilter,
  type LibraryBrowsePage,
  type LibraryBrowseQuery,
  type MediaAsset,
} from '@continuum/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parseFieldFiltersParam, serializeFieldFilters } from '@/lib/library/customFields';
import { buildLibraryBrowseParams, mediaTypeToKind } from '@/lib/media/filters';
import type { MediaAssetRow } from '@/lib/media/schema';
import { subscribeToRowBroadcasts } from '@/lib/supabase/realtime';

// Lightweight Realtime-only mapper — signedUrl comes from SSR seed; Realtime
// updates only carry status/progress changes so we merge rather than replace.
function rowToPartial(row: MediaAssetRow): Partial<MediaAsset> & { id: string } {
  return {
    id: row.id,
    status: row.status,
    title: row.title ?? undefined,
    description: row.description ?? undefined,
    tags: row.tags ?? [],
    updatedAt: row.updated_at,
  };
}

// A delete in this product is an UPDATE that stamps deleted_at, so it arrives on the
// UPDATE binding rather than DELETE. Merging it would repaint the tile instead of
// removing it, leaving a deleted asset on screen until the next full fetch.
export function applyRealtimeUpdate(assets: MediaAsset[], row: MediaAssetRow): MediaAsset[] {
  if (row.deleted_at) return assets.filter((asset) => asset.id !== row.id);
  const partial = rowToPartial(row);
  return assets.map((asset) => (asset.id === partial.id ? { ...asset, ...partial } : asset));
}

function rowToStub(row: MediaAssetRow): MediaAsset {
  return {
    id: row.id,
    brandId: row.brand_id,
    createdBy: row.created_by,
    kind: row.kind,
    bucket: row.bucket,
    storagePath: row.storage_path,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    width: row.width,
    height: row.height,
    durationMs: row.duration_ms,
    source: row.source,
    originRef: row.origin_ref,
    status: row.status,
    reviewStatus: row.review_status ?? 'none',
    headVersionId: row.head_version_id ?? null,
    integrityState: row.integrity_state ?? 'unknown',
    checksum: row.checksum ?? null,
    title: row.title,
    description: row.description,
    tags: row.tags ?? [],
    detectedObjects: [],
    adCreativeAnalysis: null,
    embeddingModel: row.embedding_model,
    hasImageEmbedding: row.has_image_embedding ?? false,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    signedUrl: null,
    thumbnailUrl: null,
  };
}

/** Which browse read failed: the first page (nothing to show) or the next one (pagination paused). */
export type LibraryBrowseError = 'first-page' | 'next-page';

export type UseMediaLibraryResult = {
  assets: MediaAsset[];
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => void;
  browseError: LibraryBrowseError | null;
  /** Re-runs the failed read with the same filters and cursor. */
  retry: () => void;
};

export function useMediaLibrary(params: {
  query: LibraryBrowseQuery;
  fieldFilters?: readonly CustomFieldFilter[];
  /** The brand's custom review states to show (review_state_id); resolved by the assets route. */
  reviewStateIds?: readonly string[];
  seed: MediaAsset[];
  initialNextCursor: string | null;
}): UseMediaLibraryResult {
  const { query, seed, initialNextCursor } = params;
  const brandId = query.brandId;
  const queryKey = buildLibraryBrowseParams(query, {
    includeBrandId: true,
    cursor: null,
  }).toString();
  // Same trick for the custom-field filters: the serialized param IS the key, and
  // parsing it back is what the listing route does with it anyway.
  const fieldFiltersKey = serializeFieldFilters(params.fieldFilters ?? []);
  const activeFieldFilters = useMemo(() => {
    const parsed = parseFieldFiltersParam(fieldFiltersKey);
    return parsed.ok ? parsed.filters : [];
  }, [fieldFiltersKey]);
  const reviewStatesKey = [...(params.reviewStateIds ?? [])].sort().join(',');
  // Custom fields and custom review states narrow the ranked browse on the server (every
  // other browse filter still applies); the RSC seed knows neither, so page 0 is refetched.
  const narrowed = activeFieldFilters.length > 0 || reviewStatesKey.length > 0;
  const [assets, setAssets] = useState<MediaAsset[]>(seed);
  const [hasMore, setHasMore] = useState(initialNextCursor !== null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [browseError, setBrowseError] = useState<LibraryBrowseError | null>(null);
  const [firstPageAttempt, setFirstPageAttempt] = useState(0);
  const cursorRef = useRef<string | null>(initialNextCursor);

  const buildCursorQuery = useCallback(
    (cursor: string | null) => {
      const sp = buildLibraryBrowseParams(query, { includeBrandId: true, cursor });
      if (activeFieldFilters.length > 0) {
        sp.set('fieldFilters', serializeFieldFilters(activeFieldFilters));
      }
      if (reviewStatesKey) sp.set('reviewStateIds', reviewStatesKey);
      return sp.toString();
    },
    [query, activeFieldFilters, reviewStatesKey],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: firstPageAttempt is the retry trigger.
  useEffect(() => {
    setBrowseError(null);
    if (!narrowed) {
      setAssets(seed);
      cursorRef.current = initialNextCursor;
      setHasMore(initialNextCursor !== null);
      return;
    }
    let cancelled = false;
    setLoadingMore(true);
    fetch(`/api/library/browse?${buildCursorQuery(null)}`)
      .then((r) => {
        if (!r.ok) throw new Error(`Library browse failed (${r.status})`);
        return r.json() as Promise<LibraryBrowsePage>;
      })
      .then((data) => {
        if (cancelled) return;
        setAssets(data.items ?? []);
        cursorRef.current = data.nextCursor;
        setHasMore(data.nextCursor !== null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error('[useMediaLibrary] filtered page 0 failed', err);
        setAssets([]);
        setHasMore(false);
        setBrowseError('first-page');
      })
      .finally(() => {
        if (!cancelled) setLoadingMore(false);
      });
    return () => {
      cancelled = true;
    };
  }, [seed, initialNextCursor, queryKey, narrowed, buildCursorQuery, firstPageAttempt]);

  // The cursor only advances on success, so a failed page is fetched again from the same place.
  const fetchNextPage = useCallback(() => {
    setLoadingMore(true);
    setBrowseError(null);
    fetch(`/api/library/browse?${buildCursorQuery(cursorRef.current)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`Library browse failed (${response.status})`);
        return (await response.json()) as LibraryBrowsePage;
      })
      .then((data) => {
        const incoming = data.items ?? [];
        setAssets((prev) => {
          const seen = new Set(prev.map((a) => a.id));
          return [...prev, ...incoming.filter((a) => !seen.has(a.id))];
        });
        cursorRef.current = data.nextCursor;
        setHasMore(data.nextCursor !== null);
      })
      .catch((err: unknown) => {
        console.error('[useMediaLibrary] loadMore failed', err);
        setBrowseError('next-page');
      })
      .finally(() => setLoadingMore(false));
  }, [buildCursorQuery]);

  const loadMore = useCallback(() => {
    // After a failure only retry() fetches: the grid's scroll sentinel would otherwise re-fire it.
    if (loadingMore || !hasMore || browseError) return;
    fetchNextPage();
  }, [browseError, fetchNextPage, hasMore, loadingMore]);

  const retry = useCallback(() => {
    if (browseError === 'first-page') setFirstPageAttempt((attempt) => attempt + 1);
    else if (browseError === 'next-page') fetchNextPage();
  }, [browseError, fetchNextPage]);

  // Fills a realtime-inserted asset's signed URL (INSERT payloads carry none).
  const hydrateSignedUrl = useCallback(
    async (assetId: string) => {
      try {
        const resp = await fetch('/api/library/sign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ brandId, assetId }),
        });
        if (!resp.ok) return;
        const { signedUrl } = (await resp.json()) as { signedUrl?: string };
        if (!signedUrl) return;
        setAssets((prev) => prev.map((a) => (a.id === assetId ? { ...a, signedUrl } : a)));
      } catch (err) {
        console.error('[useMediaLibrary] sign failed', err);
      }
    },
    [brandId],
  );

  useEffect(() => {
    if (!brandId) return;

    return subscribeToRowBroadcasts({
      topic: `assets:${brandId}`,
      bindings: [
        {
          event: 'UPDATE',
          onRow: (row) => {
            // Covers deletes from every origin — this grid, another member's session,
            // the Backend, an agent — not just our own toolbar.
            setAssets((prev) => applyRealtimeUpdate(prev, row as MediaAssetRow));
          },
        },
        {
          event: 'INSERT',
          onRow: (row) => {
            // Only auto-surface inserts in the unfiltered Everything dump; a
            // collection view shows only its members, which a raw insert is not.
            // Likewise respect active source/type/tag chips so a filtered view
            // never gains a non-matching row. A custom-field filter cannot be
            // answered from the asset row at all (the values live in their own
            // table, and a brand-new asset holds none), so an insert under one is
            // left to the next fetch rather than guessed at.
            // A custom review state is not on the realtime payload's filter either.
            if (query.collectionId || narrowed) return;
            if (query.sort !== 'created_desc') return;
            // Format groups, ranges, codecs and field ranges are SQL predicates the payload
            // cannot answer; a then-by ordering is likewise left to the next fetch.
            if (
              query.placements.length > 0 ||
              query.campaignIds.length > 0 ||
              query.usageRights.length > 0 ||
              query.used != null ||
              query.shared != null ||
              query.leadingOnly ||
              query.search ||
              query.families.length > 0 ||
              query.ranges ||
              query.technical ||
              query.fieldRanges.length > 0 ||
              query.thenBy.length > 0
            ) {
              return;
            }
            const inserted = row as MediaAssetRow;
            const insertedTags = inserted.tags ?? [];
            // Carousel slide rows never render as grid tiles — the cover row
            // (which follows in the same batch) represents the group.
            if (insertedTags.includes(CAROUSEL_SLIDE_TAG)) return;
            if (query.createdWith.length > 0 && !query.createdWith.includes(inserted.source)) {
              return;
            }
            const kind = mediaTypeToKind(query.mediaType);
            if (kind && inserted.kind !== kind) return;
            if (query.mediaType === 'carousel') return;
            if (
              query.reviewStatuses.length > 0 &&
              !query.reviewStatuses.includes(inserted.review_status ?? 'none')
            ) {
              return;
            }
            if (query.tags.length > 0 && !query.tags.every((tag) => insertedTags.includes(tag))) {
              return;
            }
            setAssets((prev) => {
              if (prev.some((a) => a.id === inserted.id)) return prev;
              return [rowToStub(inserted), ...prev];
            });
            void hydrateSignedUrl(inserted.id);
          },
        },
        {
          event: 'DELETE',
          onRow: (row) => {
            const removedId = (row as { id?: string }).id;
            if (removedId) setAssets((prev) => prev.filter((a) => a.id !== removedId));
          },
        },
      ],
    });
  }, [brandId, queryKey, query, narrowed, hydrateSignedUrl]);

  return useMemo(
    () => ({ assets, hasMore, loadingMore, loadMore, browseError, retry }),
    [assets, hasMore, loadingMore, loadMore, browseError, retry],
  );
}
