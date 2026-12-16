'use client';

// Live — the Archivo: saved boards and conversations moved out of the lists, never deleted.
// A board is archived for everyone who sees it (the `set_archived` canvas op); a conversation
// only for the person who archived it. Both come back with Restaurar.

import {
  type LiveCanvas,
  type LiveCanvasesResponse,
  type LiveCanvasOpRequest,
  type LiveCanvasResponse,
  type LiveSessionArchiveRequest,
  type LiveSessionArchiveResponse,
  type LiveSessionsResponse,
  liveCanvasesResponseSchema,
  liveCanvasResponseSchema,
  liveHttpPath,
  liveSessionArchiveResponseSchema,
} from '@continuum/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/errors';
import { request } from '@/lib/api/http';
import { foldCanvasIntoCache } from './api';
import { liveQueryKeys } from './cache';

export const liveArchiveKeys = {
  canvases: (brandId: string) => ['live', brandId, 'canvases', 'archived'] as const,
};

export const liveArchiveApi = {
  archivedCanvases: (brandId: string) =>
    request<LiveCanvasesResponse>({
      path: `${liveHttpPath('canvases')}?brandId=${encodeURIComponent(brandId)}&archived=1`,
      schema: liveCanvasesResponseSchema,
    }),
  setCanvasArchived: (brandId: string, canvasId: string, archived: boolean) =>
    request<LiveCanvasResponse>({
      path: liveHttpPath('canvasOps'),
      method: 'POST',
      body: {
        brandId,
        op: { op: 'set_archived', canvasId, archived },
      } satisfies LiveCanvasOpRequest,
      schema: liveCanvasResponseSchema,
    }),
  setSessionArchived: (brandId: string, sessionId: string, archived: boolean) =>
    request<LiveSessionArchiveResponse>({
      path: liveHttpPath('sessionArchive', sessionId),
      method: 'POST',
      body: { brandId, archived } satisfies LiveSessionArchiveRequest,
      schema: liveSessionArchiveResponseSchema,
    }),
};

/** The saved boards in the Archivo (the rail's list leaves them out). */
export function useLiveArchivedCanvases(brandId: string, enabled = true) {
  return useQuery({
    queryKey: liveArchiveKeys.canvases(brandId),
    queryFn: () => liveArchiveApi.archivedCanvases(brandId),
    select: (response: LiveCanvasesResponse): LiveCanvas[] => response.canvases,
    staleTime: 30_000,
    enabled,
  });
}

/** Archives or restores a saved board; the rail and the Archivo follow at once. */
export function useSetLiveCanvasArchived(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ canvasId, archived }: { canvasId: string; archived: boolean }) =>
      liveArchiveApi.setCanvasArchived(brandId, canvasId, archived),
    onSuccess: (response) => {
      foldCanvasIntoCache(queryClient, brandId, response.canvas);
      void queryClient.invalidateQueries({ queryKey: liveQueryKeys.canvases(brandId) });
    },
  });
}

/** Archives or restores a conversation (the reader's own Archivo). */
export function useSetLiveSessionArchived(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ sessionId, archived }: { sessionId: string; archived: boolean }) =>
      liveArchiveApi.setSessionArchived(brandId, sessionId, archived),
    onSuccess: (response) => {
      queryClient.setQueryData<LiveSessionsResponse>(liveQueryKeys.sessions(brandId), (held) =>
        held
          ? {
              sessions: held.sessions.map((session) =>
                session.id === response.sessionId
                  ? { ...session, archivedAt: response.archivedAt }
                  : session,
              ),
            }
          : held,
      );
    },
  });
}

/** Whether a failed Archivo call was the 503 of a database not migrated yet. */
export const isArchiveUnavailable = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 503;
