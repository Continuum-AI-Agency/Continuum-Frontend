'use client';

// Live — the Frontend's reads and writes over the Backend `/api/live` routes.
//
// Every call goes through `src/lib/api/http.ts` (bearer attached there) and parses the answer
// against the contracts schema, so a drifted Backend fails here rather than in a renderer. The
// canvas queries hold a LiveNowResponse; ops fold their answer into it with the same `cache.ts`
// functions the realtime subscriber uses, so an op's answer and its broadcast land as one change.

import {
  LIVE_DEFAULT_BOARD_VISIBILITY,
  LIVE_OP_VERSION,
  type LiveBoardVisibility,
  type LiveCanvas,
  type LiveCanvasesResponse,
  type LiveCanvasOpRequest,
  type LiveCanvasResponse,
  type LiveContextAnswerResponse,
  type LiveLocale,
  type LiveModule,
  type LiveModuleResponse,
  type LiveNowResponse,
  type LiveOp,
  type LiveOpEnvelope,
  type LiveOpsResponse,
  type LiveOrigin,
  type LiveSession,
  type LiveSessionRef,
  type LiveSessionsResponse,
  liveCanvasesResponseSchema,
  liveCanvasResponseSchema,
  liveContextAnswerResponseSchema,
  liveHttpPath,
  liveModuleResponseSchema,
  liveNowResponseSchema,
  liveOpsResponseSchema,
  liveSessionsResponseSchema,
} from '@continuum/contracts';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/errors';
import { request } from '@/lib/api/http';
import {
  isCanvasQueryKey,
  liveQueryKeys,
  mergeCanvasIntoList,
  mergeCanvasIntoResponse,
  mergeModules,
  patchModuleLocally,
} from './cache';

const withBrand = (path: string, brandId: string) =>
  `${path}?brandId=${encodeURIComponent(brandId)}`;

export const liveApi = {
  now: (brandId: string) =>
    request<LiveNowResponse>({
      path: withBrand(liveHttpPath('now'), brandId),
      schema: liveNowResponseSchema,
    }),
  canvas: (brandId: string, canvasId: string) =>
    request<LiveNowResponse>({
      path: withBrand(liveHttpPath('canvas', canvasId), brandId),
      schema: liveNowResponseSchema,
    }),
  canvases: (brandId: string) =>
    request<LiveCanvasesResponse>({
      path: withBrand(liveHttpPath('canvases'), brandId),
      schema: liveCanvasesResponseSchema,
    }),
  sessions: (brandId: string) =>
    request<LiveSessionsResponse>({
      path: withBrand(liveHttpPath('sessions'), brandId),
      schema: liveSessionsResponseSchema,
    }),
  ops: (envelope: LiveOpEnvelope) =>
    request<LiveOpsResponse>({
      path: liveHttpPath('ops'),
      method: 'POST',
      body: envelope,
      schema: liveOpsResponseSchema,
    }),
  refreshModule: (brandId: string, moduleId: string) =>
    request<LiveModuleResponse>({
      path: liveHttpPath('refreshModule', moduleId),
      method: 'POST',
      body: { brandId },
      schema: liveModuleResponseSchema,
    }),
  saveCanvas: (
    brandId: string,
    name: string,
    locked: boolean,
    boardVisibility: LiveBoardVisibility = LIVE_DEFAULT_BOARD_VISIBILITY,
  ) =>
    request<LiveCanvasResponse>({
      path: liveHttpPath('canvases'),
      method: 'POST',
      body: { brandId, name, locked, boardVisibility },
      schema: liveCanvasResponseSchema,
    }),
  /** Who sees a saved board: its maker only (`private`) or the whole account. */
  setBoardVisibility: (brandId: string, canvasId: string, boardVisibility: LiveBoardVisibility) =>
    request<LiveCanvasResponse>({
      path: liveHttpPath('canvasOps'),
      method: 'POST',
      body: {
        brandId,
        op: { op: 'set_board_visibility', canvasId, boardVisibility },
      } satisfies LiveCanvasOpRequest,
      schema: liveCanvasResponseSchema,
    }),
  setCanvasLock: (brandId: string, canvasId: string, locked: boolean) =>
    request<LiveCanvasResponse>({
      path: liveHttpPath('canvasLock', canvasId),
      method: 'POST',
      body: { brandId, locked },
      schema: liveCanvasResponseSchema,
    }),
  /** A questionnaire answer: saved as a learned fact by the context route (lane I's). */
  answerContext: (brandId: string, questionKey: string, answer: string, locale: LiveLocale) =>
    request<LiveContextAnswerResponse>({
      path: liveHttpPath('contextAnswers'),
      method: 'POST',
      body: { brandId, questionKey, answer, locale },
      schema: liveContextAnswerResponseSchema,
    }),
  renameCanvas: (brandId: string, canvasId: string, name: string) =>
    request<LiveCanvasResponse>({
      path: liveHttpPath('canvas', canvasId),
      method: 'PATCH',
      body: { brandId, name },
      schema: liveCanvasResponseSchema,
    }),
};

/** The Backend answered that Live is not on for this brand (the beta allowlist). */
export function isLiveNotEnabled(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status !== 403) return false;
  return error.code === 'live_not_enabled' || error.payload?.error === 'live_not_enabled';
}

/** The Live routes are not deployed on the Backend this Frontend talks to. */
export function isLiveNotDeployed(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

const noRetryOnRefusal = (failures: number, error: unknown) =>
  !isLiveNotEnabled(error) && !isLiveNotDeployed(error) && failures < 1;

/** The canvas the page shows: the brand's Now canvas (`canvasId` null) or a saved one. */
export function useLiveCanvas(
  brandId: string,
  canvasId: string | null,
  initialNow?: LiveNowResponse | null,
  enabled = true,
) {
  return useQuery({
    queryKey: canvasId ? liveQueryKeys.canvas(brandId, canvasId) : liveQueryKeys.now(brandId),
    queryFn: () => (canvasId ? liveApi.canvas(brandId, canvasId) : liveApi.now(brandId)),
    ...(initialNow && !canvasId
      ? { initialData: initialNow, initialDataUpdatedAt: Date.now() }
      : {}),
    staleTime: 30_000,
    enabled,
    retry: noRetryOnRefusal,
  });
}

export function useLiveCanvases(brandId: string, enabled = true) {
  return useQuery({
    queryKey: liveQueryKeys.canvases(brandId),
    queryFn: () => liveApi.canvases(brandId),
    select: (response: LiveCanvasesResponse) => response.canvases,
    staleTime: 60_000,
    enabled,
    retry: noRetryOnRefusal,
  });
}

export function useLiveSessions(brandId: string, enabled = true) {
  return useQuery({
    queryKey: liveQueryKeys.sessions(brandId),
    queryFn: () => liveApi.sessions(brandId),
    select: (response): LiveSession[] => response.sessions,
    staleTime: 30_000,
    enabled,
    retry: noRetryOnRefusal,
  });
}

/** Folds modules into every canvas query of the brand that holds their canvas. */
export function foldModulesIntoCache(
  queryClient: QueryClient,
  brandId: string,
  modules: readonly LiveModule[],
): void {
  if (modules.length === 0) return;
  for (const [key, data] of queryClient.getQueriesData<LiveNowResponse>({
    queryKey: liveQueryKeys.all(brandId),
  })) {
    if (!data || !isCanvasQueryKey(key)) continue;
    const next = mergeModules(data, modules);
    if (next !== data) queryClient.setQueryData(key, next);
  }
}

/** Folds a canvas row into the canvas queries and the saved-canvas list. */
export function foldCanvasIntoCache(
  queryClient: QueryClient,
  brandId: string,
  canvas: LiveCanvas,
): void {
  for (const [key, data] of queryClient.getQueriesData<LiveNowResponse>({
    queryKey: liveQueryKeys.all(brandId),
  })) {
    if (!data || !isCanvasQueryKey(key)) continue;
    const next = mergeCanvasIntoResponse(data, canvas);
    if (next !== data) queryClient.setQueryData(key, next);
  }
  if (canvas.kind === 'saved') {
    queryClient.setQueryData<LiveCanvasesResponse>(liveQueryKeys.canvases(brandId), (held) =>
      held ? { canvases: mergeCanvasIntoList(held.canvases, canvas) } : held,
    );
  }
}

type LiveOpInput = {
  canvasId: string | null;
  op: LiveOp;
  origin?: LiveOrigin;
  sessionRef?: LiveSessionRef;
};

const localPatchOf = (
  op: LiveOp,
): Partial<Pick<LiveModule, 'pinned' | 'locked' | 'state'>> | null => {
  if (op.op === 'pin') return { pinned: op.patch?.pinned ?? true };
  if (op.op === 'lock') return { locked: op.patch?.locked ?? true };
  if (op.op === 'remove') return { state: 'removed' };
  return null;
};

/**
 * One op on a canvas. Pin, lock and remove show at once (rolled back if the Backend refuses);
 * every op's answer is folded into the cache the way a broadcast would be.
 */
export function useLiveOp(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ canvasId, op, origin = 'user', sessionRef }: LiveOpInput) =>
      liveApi.ops({
        version: LIVE_OP_VERSION,
        brandId,
        ...(canvasId ? { canvasId } : {}),
        ops: [op],
        origin,
        ...(sessionRef ? { sessionRef } : {}),
      }),
    onMutate: async ({ canvasId, op }) => {
      const key = canvasId ? liveQueryKeys.canvas(brandId, canvasId) : liveQueryKeys.now(brandId);
      const patch = localPatchOf(op);
      if (!patch || !op.moduleId) return { key, previous: undefined };
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<LiveNowResponse>(key);
      if (previous) queryClient.setQueryData(key, patchModuleLocally(previous, op.moduleId, patch));
      return { key, previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous);
      void queryClient.invalidateQueries({ queryKey: liveQueryKeys.all(brandId) });
    },
    onSuccess: (response) => foldModulesIntoCache(queryClient, brandId, response.modules),
  });
}

export function useRefreshLiveModule(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (moduleId: string) => liveApi.refreshModule(brandId, moduleId),
    onSuccess: (response) => foldModulesIntoCache(queryClient, brandId, [response.module]),
  });
}

export function useSaveLiveCanvas(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      name,
      locked,
      boardVisibility,
    }: {
      name: string;
      locked: boolean;
      boardVisibility?: LiveBoardVisibility;
    }) => liveApi.saveCanvas(brandId, name, locked, boardVisibility),
    onSuccess: (response) => {
      foldCanvasIntoCache(queryClient, brandId, response.canvas);
      void queryClient.invalidateQueries({ queryKey: liveQueryKeys.canvases(brandId) });
    },
  });
}

export function useSetLiveCanvasLock(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ canvasId, locked }: { canvasId: string; locked: boolean }) =>
      liveApi.setCanvasLock(brandId, canvasId, locked),
    onSuccess: (response) => foldCanvasIntoCache(queryClient, brandId, response.canvas),
  });
}

/** Switches who sees a saved board; the answer lands in the rail and the open board at once. */
export function useSetLiveBoardVisibility(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      canvasId,
      boardVisibility,
    }: {
      canvasId: string;
      boardVisibility: LiveBoardVisibility;
    }) => liveApi.setBoardVisibility(brandId, canvasId, boardVisibility),
    onSuccess: (response) => foldCanvasIntoCache(queryClient, brandId, response.canvas),
  });
}

export function useRenameLiveCanvas(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ canvasId, name }: { canvasId: string; name: string }) =>
      liveApi.renameCanvas(brandId, canvasId, name),
    onSuccess: (response) => foldCanvasIntoCache(queryClient, brandId, response.canvas),
  });
}
