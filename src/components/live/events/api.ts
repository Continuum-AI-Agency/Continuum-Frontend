'use client';

// The events surfaces' reads and writes over the Backend `/api/live/events*` routes. Every call goes
// through `src/lib/api/http.ts` (bearer attached there) and parses the answer against the contract.
// Keys live under ['live', brandId, 'events'] so invalidating a brand's Live cache refreshes these.

import {
  LIVE_EVENT_PATHS,
  LIVE_HTTP_PATHS,
  type LiveBrandCountryResponse,
  type LiveCountry,
  type LiveEventCreateRequest,
  type LiveEventDetailResponse,
  type LiveEventResponse,
  type LiveEventsReadResponse,
  type LiveSessionReplayResponse,
  liveBrandCountryResponseSchema,
  liveEventDetailResponseSchema,
  liveEventResponseSchema,
  liveEventsReadResponseSchema,
  liveHttpPath,
  liveSessionReplayResponseSchema,
} from '@continuum/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { request } from '@/lib/api/http';
import { PLATFORM_READ_TIMEOUT_MS } from '@/lib/api/timeout';
import type { EventsLocale } from './copy';

export const eventsQueryKeys = {
  all: (brandId: string) => ['live', brandId, 'events'] as const,
  detail: (brandId: string, ref: string, locale: EventsLocale) =>
    ['live', brandId, 'events', 'detail', ref, locale] as const,
  country: (brandId: string) => ['live', brandId, 'events', 'country'] as const,
  list: (brandId: string, from: string, to: string, country: LiveCountry | null) =>
    ['live', brandId, 'events', 'list', from, to, country] as const,
  replay: (brandId: string, sessionId: string, locale: EventsLocale) =>
    ['live', brandId, 'events', 'replay', sessionId, locale] as const,
};

const query = (params: Record<string, string | undefined>) =>
  `?${new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => e[1] !== undefined)).toString()}`;

const deletedSchema = z.object({ deleted: z.literal(true) });

export const eventsApi = {
  detail: (brandId: string, ref: string, date: string | undefined, locale: EventsLocale) =>
    request<LiveEventDetailResponse>({
      path: `${LIVE_EVENT_PATHS.detail}${query({ brandId, ref, date, locale })}`,
      schema: liveEventDetailResponseSchema,
      timeoutMs: PLATFORM_READ_TIMEOUT_MS,
    }),
  country: (brandId: string) =>
    request<LiveBrandCountryResponse>({
      path: `${LIVE_EVENT_PATHS.country}${query({ brandId })}`,
      schema: liveBrandCountryResponseSchema,
    }),
  setCountry: (brandId: string, country: LiveCountry) =>
    request<LiveBrandCountryResponse>({
      path: LIVE_EVENT_PATHS.country,
      method: 'PUT',
      body: { brandId, country },
      schema: liveBrandCountryResponseSchema,
    }),
  list: (brandId: string, from: string, to: string, country: LiveCountry | null) =>
    request<LiveEventsReadResponse>({
      path: `${LIVE_HTTP_PATHS.events}${query({ brandId, from, to, country: country ?? undefined })}`,
      schema: liveEventsReadResponseSchema,
      timeoutMs: PLATFORM_READ_TIMEOUT_MS,
    }),
  create: (body: LiveEventCreateRequest) =>
    request<LiveEventResponse>({
      path: LIVE_HTTP_PATHS.events,
      method: 'POST',
      body,
      schema: liveEventResponseSchema,
    }),
  remove: (brandId: string, id: string) =>
    request<{ deleted: true }>({
      path: `${liveHttpPath('event', id)}${query({ brandId })}`,
      method: 'DELETE',
      schema: deletedSchema,
    }),
  replay: (brandId: string, sessionId: string, locale: EventsLocale) =>
    request<LiveSessionReplayResponse>({
      path: `${LIVE_EVENT_PATHS.replay}${query({ brandId, sessionId, locale })}`,
      schema: liveSessionReplayResponseSchema,
      timeoutMs: PLATFORM_READ_TIMEOUT_MS,
    }),
};

const READ_STALE_MS = 60_000;

export function useEventDetail(
  brandId: string,
  ref: string | undefined,
  date: string | undefined,
  locale: EventsLocale,
  enabled: boolean,
) {
  return useQuery({
    queryKey: eventsQueryKeys.detail(brandId, ref ?? '', locale),
    queryFn: () => eventsApi.detail(brandId, ref as string, date, locale),
    enabled: enabled && Boolean(ref),
    staleTime: READ_STALE_MS,
    retry: false,
  });
}

export function useBrandCountry(brandId: string) {
  return useQuery({
    queryKey: eventsQueryKeys.country(brandId),
    queryFn: () => eventsApi.country(brandId),
    staleTime: READ_STALE_MS,
    retry: 1,
  });
}

export function useSetBrandCountry(brandId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (country: LiveCountry) => eventsApi.setCountry(brandId, country),
    onSuccess: (answer) => {
      client.setQueryData(eventsQueryKeys.country(brandId), answer);
      void client.invalidateQueries({ queryKey: eventsQueryKeys.all(brandId) });
    },
  });
}

export function useBrandEvents(
  brandId: string,
  window: { from: string; to: string },
  country: LiveCountry | null,
  enabled: boolean,
) {
  return useQuery({
    queryKey: eventsQueryKeys.list(brandId, window.from, window.to, country),
    queryFn: () => eventsApi.list(brandId, window.from, window.to, country),
    enabled,
    staleTime: READ_STALE_MS,
    retry: 1,
  });
}

export function useAddBrandDate(brandId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { day: string; name: string }) =>
      eventsApi.create({
        brandId,
        type: 'external_date',
        occurredAt: input.day,
        labelEs: input.name,
        labelEn: input.name,
      }),
    onSuccess: () => void client.invalidateQueries({ queryKey: eventsQueryKeys.all(brandId) }),
  });
}

export function useRemoveBrandDate(brandId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => eventsApi.remove(brandId, id),
    onSuccess: () => void client.invalidateQueries({ queryKey: eventsQueryKeys.all(brandId) }),
  });
}

export function useSessionReplay(brandId: string, sessionId: string, locale: EventsLocale) {
  return useQuery({
    queryKey: eventsQueryKeys.replay(brandId, sessionId, locale),
    queryFn: () => eventsApi.replay(brandId, sessionId, locale),
    staleTime: READ_STALE_MS,
    retry: 1,
  });
}
