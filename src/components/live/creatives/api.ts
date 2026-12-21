'use client';

// The creative canvas's reads and its one write (the renewal → the inbox) over the Backend
// /api/live/creatives routes. Every call goes through `src/lib/api/http.ts` (bearer attached there)
// and is parsed against its contracts schema, so a drifted Backend fails here, not in a tile.
//
// The wall loads progressively: the first page (the biggest spenders) draws as soon as it lands,
// and each next page is asked for right after the one before, until the wall is whole (≤ 100).

import {
  CREATIVE_WALL_PAGE_SIZE,
  type CreativeCanvasResponse,
  type CreativeColorBy,
  type CreativeMediaResponse,
  type CreativeRenewalResponse,
  type CreativeRetentionResponse,
  type CreativeUpsellResponse,
  type CreativeWallResponse,
  creativeCanvasResponseSchema,
  creativeMediaResponseSchema,
  creativeRenewalResponseSchema,
  creativeRetentionResponseSchema,
  creativeUpsellResponseSchema,
  creativeWallResponseSchema,
  LIVE_CREATIVES_HTTP_PATHS,
} from '@continuum/contracts';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';
import { inboxQueryKeys } from '@/components/live/inbox/api';
import { request } from '@/lib/api/http';
import type { CreativesLocale } from './copy';

const qs = (params: Record<string, string | number | undefined>) =>
  Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`)
    .join('&');

export const creativesApi = {
  canvasSource: (brandId: string, adId: string, accountId: string) =>
    request<CreativeCanvasResponse>({
      path: `${LIVE_CREATIVES_HTTP_PATHS.canvasSource}?${qs({ brandId, adId, accountId })}`,
      schema: creativeCanvasResponseSchema,
      cache: 'no-store',
    }),
  wall: (
    brandId: string,
    options: { colorBy: CreativeColorBy; cursor: number; limit?: number; locale: CreativesLocale },
  ) =>
    request<CreativeWallResponse>({
      path: `${LIVE_CREATIVES_HTTP_PATHS.wall}?${qs({
        brandId,
        colorBy: options.colorBy,
        cursor: options.cursor,
        limit: options.limit ?? CREATIVE_WALL_PAGE_SIZE,
        locale: options.locale,
      })}`,
      schema: creativeWallResponseSchema,
    }),
  media: (brandId: string, adId: string, locale: CreativesLocale) =>
    request<CreativeMediaResponse>({
      path: `${LIVE_CREATIVES_HTTP_PATHS.media}?${qs({ brandId, adId, locale })}`,
      schema: creativeMediaResponseSchema,
    }),
  retention: (brandId: string, adId: string | undefined, locale: CreativesLocale) =>
    request<CreativeRetentionResponse>({
      path: `${LIVE_CREATIVES_HTTP_PATHS.retention}?${qs({ brandId, adId, locale })}`,
      schema: creativeRetentionResponseSchema,
    }),
  renewal: (brandId: string, adId: string, locale: CreativesLocale) =>
    request<CreativeRenewalResponse>({
      path: LIVE_CREATIVES_HTTP_PATHS.renewal,
      method: 'POST',
      body: { brandId, adId, locale },
      schema: creativeRenewalResponseSchema,
    }),
  upsell: (brandId: string, type: string, locale: CreativesLocale) =>
    request<CreativeUpsellResponse>({
      path: `${LIVE_CREATIVES_HTTP_PATHS.upsell}?${qs({ brandId, type, locale })}`,
      schema: creativeUpsellResponseSchema,
    }),
};

export const creativesKeys = {
  wall: (brandId: string, colorBy: CreativeColorBy, locale: CreativesLocale) =>
    ['live', 'creatives', 'wall', brandId, colorBy, locale] as const,
  media: (brandId: string, adId: string) => ['live', 'creatives', 'media', brandId, adId] as const,
  retention: (brandId: string, adId: string) =>
    ['live', 'creatives', 'retention', brandId, adId] as const,
  upsell: (brandId: string, type: string, locale: CreativesLocale) =>
    ['live', 'creatives', 'upsell', brandId, type, locale] as const,
};

/** The wall, page by page: each page is asked for as soon as the one before it lands. */
export function useCreativeWall(
  brandId: string,
  colorBy: CreativeColorBy,
  locale: CreativesLocale,
) {
  const query = useInfiniteQuery({
    queryKey: creativesKeys.wall(brandId, colorBy, locale),
    queryFn: ({ pageParam }) => creativesApi.wall(brandId, { colorBy, cursor: pageParam, locale }),
    initialPageParam: 0,
    getNextPageParam: (last) =>
      last.status === 'ready' ? (last.nextCursor ?? undefined) : undefined,
    staleTime: 4 * 60_000,
    // Switching the colour keeps the wall on screen while the other colouring arrives.
    placeholderData: keepPreviousData,
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage, isError } = query;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isError) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isError, fetchNextPage]);
  return query;
}

/** The playable source of a video piece, asked for the first time the cursor rests on it. */
export function useCreativeMedia(
  brandId: string,
  adId: string,
  locale: CreativesLocale,
  enabled: boolean,
) {
  return useQuery({
    queryKey: creativesKeys.media(brandId, adId),
    queryFn: () => creativesApi.media(brandId, adId, locale),
    enabled,
    staleTime: 10 * 60_000,
  });
}

export function useCreativeRetention(
  brandId: string,
  adId: string,
  locale: CreativesLocale,
  enabled: boolean,
) {
  return useQuery({
    queryKey: creativesKeys.retention(brandId, adId),
    queryFn: () => creativesApi.retention(brandId, adId, locale),
    enabled,
    staleTime: 10 * 60_000,
  });
}

/** The red zone's Action → the inbox; the inbox list and its counter read again. */
export function useCreativeRenewal(brandId: string, locale: CreativesLocale) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (adId: string) => creativesApi.renewal(brandId, adId, locale),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: inboxQueryKeys.all(brandId) });
    },
  });
}

export function useCreativeUpsell(
  brandId: string,
  type: string,
  locale: CreativesLocale,
  enabled = true,
) {
  return useQuery({
    queryKey: creativesKeys.upsell(brandId, type, locale),
    queryFn: () => creativesApi.upsell(brandId, type, locale),
    enabled,
    staleTime: 60_000,
  });
}
