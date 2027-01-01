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
  type LiveAhoraPrefsOp,
  type LiveAhoraPrefsResponse,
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
  type LivePauseAskResponse,
  type LivePauseResponse,
  type LiveSession,
  type LiveSessionRef,
  type LiveSessionsResponse,
  liveAhoraPrefsResponseSchema,
  liveCanvasesResponseSchema,
  liveCanvasResponseSchema,
  liveContextAnswerResponseSchema,
  liveHttpPath,
  liveModuleResponseSchema,
  liveNowResponseSchema,
  liveOpsResponseSchema,
  livePauseAskResponseSchema,
  livePauseResponseSchema,
  liveSessionsResponseSchema,
} from '@continuum/contracts';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useOptionalLiveContext } from '@/components/live/shell/LiveContext';
import { useLiveCanvasLocale } from '@/components/live/shell/LiveLocaleProvider';
import { ApiError } from '@/lib/api/errors';
import { request } from '@/lib/api/http';
import {
  isCanvasQueryKey,
  liveQueryKeys,
  mergeCanvasIntoList,
  mergeCanvasIntoResponse,
  mergeModules,
  moveModuleLocally,
  patchModuleLocally,
  placeModuleLocally,
  removeModule,
} from './cache';
import { liveCatalogArchetype, liveCatalogSize, liveCatalogTitleIfLoaded } from './catalogIndex';
import { markUnconfirmedModule } from './persist';
import { answerFromServerRead, takeLiveServerRead } from './serverRead';

const withBrand = (path: string, brandId: string) =>
  `${path}?brandId=${encodeURIComponent(brandId)}`;

export const liveApi = {
  now: (brandId: string) =>
    request<LiveNowResponse>({
      path: withBrand(liveHttpPath('now'), brandId),
      schema: liveNowResponseSchema,
    }),
  /** `prefetch`: a read ahead of a click (a tab under the pointer), which the Backend does not
   *  count as opening the board. An older Backend ignores the flag. */
  canvas: (brandId: string, canvasId: string, options: { prefetch?: boolean } = {}) =>
    request<LiveNowResponse>({
      path: `${withBrand(liveHttpPath('canvas', canvasId), brandId)}${options.prefetch ? '&prefetch=1' : ''}`,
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
  /** The reader's own arrangement of Ahora: pin, move to the end, take off, or the order seen. */
  /** The brand's pause for non-payment as this reader sees it (every tab; none for a client). */
  pause: (brandId: string) =>
    request<LivePauseResponse>({
      path: withBrand(liveHttpPath('pause'), brandId),
      schema: livePauseResponseSchema,
    }),
  /** «Avisarle a la dueña»: an admin or operator asks the owner to pay (once a day per brand). */
  askOwnerToPay: (brandId: string) =>
    request<LivePauseAskResponse>({
      path: liveHttpPath('pauseAsk'),
      method: 'POST',
      body: { brandId },
      schema: livePauseAskResponseSchema,
    }),
  arrangeNow: (brandId: string, change: LiveAhoraPrefsOp) =>
    request<LiveAhoraPrefsResponse>({
      path: liveHttpPath('nowPrefs'),
      method: 'POST',
      body: { brandId, change },
      schema: liveAhoraPrefsResponseSchema,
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

const LIVE_REFUSAL_CODE = /^[a-z]+(?:_[a-z]+)+$/;

/**
 * The Live routes are not deployed on the Backend this Frontend talks to: the server's own 404.
 * A 404 that names a Live code (`canvas_not_found`: a deleted board, or another brand's) is a
 * refusal about that one thing, not about Live, and never reads as «Live is not on».
 */
export function isLiveNotDeployed(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status !== 404) return false;
  const named = error.code ?? error.payload?.error;
  return !(typeof named === 'string' && LIVE_REFUSAL_CODE.test(named));
}

const noRetryOnRefusal = (failures: number, error: unknown) =>
  !isLiveNotEnabled(error) && !isLiveNotDeployed(error) && failures < 1;

// A saved board Claude's reads made expires unless someone opens it in Live (Backend #408), and a
// hover's prefetch (?prefetch=1) is not an open. The open shares the prefetch's cached read, so a
// board first drawn from a prefetch is read once more when it is really opened. Once per board per
// page: an open keeps a board for good.
const boardKey = (brandId: string, canvasId: string) => `${brandId}:${canvasId}`;
const openedBoards = new Set<string>();
const prefetchedBoards = new Set<string>();
const reopeningBoards = new Set<string>();

function noteBoardRead(brandId: string, canvasId: string, prefetch: boolean): void {
  const key = boardKey(brandId, canvasId);
  if (!prefetch) {
    openedBoards.add(key);
    prefetchedBoards.delete(key);
  } else if (!openedBoards.has(key)) prefetchedBoards.add(key);
}

/** The Backend keeps only a board a person or an agent made (openCanvas): not Now, not a starter. */
const keptByOpening = (response: LiveNowResponse | undefined) =>
  response?.canvas.kind === 'saved' && response.canvas.createdBy !== null;

/**
 * Reads one board: the saved canvas, or Now. Now's first read takes the one the server started for
 * this page when there is one (serverRead.ts), so it is not asked again after hydration.
 */
export async function readLiveCanvas(
  brandId: string,
  canvasId: string | null,
  options: { prefetch?: boolean } = {},
): Promise<LiveNowResponse> {
  if (canvasId) {
    const prefetch = options.prefetch === true;
    const answer = await liveApi.canvas(brandId, canvasId, { prefetch });
    noteBoardRead(brandId, canvasId, prefetch);
    return answer;
  }
  const served = await answerFromServerRead<LiveNowResponse>(takeLiveServerRead(brandId, 'now'));
  return served ?? liveApi.now(brandId);
}

async function readLiveCanvases(brandId: string): Promise<LiveCanvasesResponse> {
  const served = await answerFromServerRead<LiveCanvasesResponse>(
    takeLiveServerRead(brandId, 'canvases'),
  );
  return served ?? liveApi.canvases(brandId);
}

/** How long a board read stays fresh: a tab opened again within it is drawn without a read. */
export const LIVE_CANVAS_STALE_MS = 30_000;

const canvasQueryKey = (brandId: string, canvasId: string | null) =>
  canvasId ? liveQueryKeys.canvas(brandId, canvasId) : liveQueryKeys.now(brandId);

/**
 * Starts reading a board the person is about to open (a tab under the pointer or focus), so it is
 * there when they click. A board read in the last LIVE_CANVAS_STALE_MS is not read again.
 */
export function prefetchLiveCanvas(
  queryClient: QueryClient,
  brandId: string,
  canvasId: string | null,
): Promise<void> {
  return queryClient.prefetchQuery({
    queryKey: canvasQueryKey(brandId, canvasId),
    queryFn: () => readLiveCanvas(brandId, canvasId, { prefetch: true }),
    staleTime: LIVE_CANVAS_STALE_MS,
    retry: false,
  });
}

/** The canvas the page shows: the brand's Now canvas (`canvasId` null) or a saved one. */
export function useLiveCanvas(
  brandId: string,
  canvasId: string | null,
  initialNow?: LiveNowResponse | null,
  enabled = true,
) {
  const query = useQuery({
    queryKey: canvasQueryKey(brandId, canvasId),
    queryFn: () => readLiveCanvas(brandId, canvasId),
    ...(initialNow && !canvasId
      ? { initialData: initialNow, initialDataUpdatedAt: Date.now() }
      : {}),
    staleTime: LIVE_CANVAS_STALE_MS,
    enabled,
    retry: noRetryOnRefusal,
  });
  const { data, refetch } = query;
  // Drawn from a hover's prefetch: read it once more, as an open (see noteBoardRead).
  useEffect(() => {
    if (!enabled || !canvasId || !keptByOpening(data)) return;
    const key = boardKey(brandId, canvasId);
    if (!prefetchedBoards.has(key) || reopeningBoards.has(key)) return;
    reopeningBoards.add(key);
    void refetch({ cancelRefetch: false }).finally(() => reopeningBoards.delete(key));
  }, [brandId, canvasId, data, enabled, refetch]);
  return query;
}

export function useLiveCanvases(brandId: string, enabled = true) {
  return useQuery({
    queryKey: liveQueryKeys.canvases(brandId),
    queryFn: () => readLiveCanvases(brandId),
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
    const next = mergeModules(withoutAnsweredStandIns(data, modules), modules);
    if (next !== data) queryClient.setQueryData(key, next);
  }
}

// ---------------------------------------------------------------------------------------------
// A module placed before the Backend answers (an optimistic `place`): its stand-in, drawn pending
// at its catalog size where the Backend will put it, until the real module arrives — by the op's
// answer or by realtime, whichever lands first — and takes its place.

type StandIn = { id: string; canvasId: string; type: string; layer: 'base' | 'personal' };
const standIns: StandIn[] = [];

function holdStandIn(standIn: StandIn): void {
  standIns.push(standIn);
  markUnconfirmedModule(standIn.id, true);
}

function releaseStandIn(id: string): void {
  const index = standIns.findIndex((held) => held.id === id);
  if (index >= 0) standIns.splice(index, 1);
  markUnconfirmedModule(id, false);
}

/** The response without the stand-ins these arriving modules answer (same canvas, layer, type). */
function withoutAnsweredStandIns(
  response: LiveNowResponse,
  arriving: readonly LiveModule[],
): LiveNowResponse {
  if (standIns.length === 0) return response;
  const held = new Set(response.modules.map((module) => module.id));
  let next = response;
  for (const module of arriving) {
    if (held.has(module.id) || module.canvasId !== response.canvas.id) continue;
    const answered = standIns.find(
      (standIn) =>
        standIn.canvasId === module.canvasId &&
        standIn.type === module.type &&
        standIn.layer === (module.layer ?? 'base') &&
        next.modules.some((candidate) => candidate.id === standIn.id),
    );
    if (!answered) continue;
    next = removeModule(next, answered.id);
    releaseStandIn(answered.id);
  }
  return next;
}

const sameParams = (a: unknown, b: unknown) => JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});

/**
 * The stand-in for a `place` on this canvas, or null when the page cannot tell where the Backend
 * will put it: a type outside the slim catalog, a locked board, a question already on the canvas
 * (the Backend re-reads that one in place), or Now with no reader known (it lands in their layer).
 */
export function standInFor(
  response: LiveNowResponse,
  op: LiveOp,
  reader: { readerId: string | null; locale: LiveLocale },
  now: Date = new Date(),
): LiveModule | null {
  const { readerId } = reader;
  const draft = op.op === 'place' ? op.module : undefined;
  if (!draft || draft.id) return null;
  const size = liveCatalogSize(draft.type);
  const archetype = liveCatalogArchetype(draft.type);
  if (!size || !archetype || response.canvas.locked) return null;
  const onNow = response.canvas.kind === 'now';
  if (onNow && !readerId) return null;
  const layer = onNow ? ('personal' as const) : ('base' as const);
  const params = draft.params ?? {};
  const asked = response.modules.some(
    (module) =>
      module.type === draft.type &&
      (module.layer ?? 'base') === layer &&
      module.state !== 'removed' &&
      sameParams(module.params, params),
  );
  if (asked) return null;
  const at = now.toISOString();
  const latest = response.modules.reduce((seq, module) => Math.max(seq, module.seq), 0);
  return {
    id: crypto.randomUUID(),
    brandId: response.canvas.brandId,
    canvasId: response.canvas.id,
    type: draft.type,
    archetype,
    title: draft.title ?? liveCatalogTitleIfLoaded(draft.type, reader.locale) ?? draft.type,
    reason: draft.reason ?? '',
    origin: 'user',
    sessionRef: null,
    params,
    spec: draft.spec ?? { tool: draft.type, args: {} },
    // A producer that already holds the read sends it along: the frame draws it at once.
    envelope: draft.envelope ?? {
      status: 'pending',
      reasonCode: 'job_running',
      source: { surface: 'http' },
    },
    zone: 'focus',
    size: draft.size ?? size,
    pinned: false,
    locked: false,
    state: 'active',
    turn: response.canvas.turn,
    createdAt: at,
    updatedAt: at,
    seq: latest,
    layer,
    ownerUserId: onNow ? readerId : null,
  };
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
 * One op on a canvas. Pin, lock, remove and move show at once (rolled back if the Backend
 * refuses), and a place draws its module's frame at once, pending, at its catalog size (a stand-in
 * the real module replaces); every op's answer is folded into the cache the way a broadcast would be.
 */
export function useLiveOp(brandId: string) {
  const queryClient = useQueryClient();
  const readerId = useOptionalLiveContext()?.readerId ?? null;
  // A stand-in's title is the catalog's, in the canvas's language (the Backend's choice too).
  const locale = useLiveCanvasLocale('es');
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
      const held = queryClient.getQueryData<LiveNowResponse>(key);
      const standIn = held ? standInFor(held, op, { readerId, locale }) : null;
      if (standIn) {
        // No cancel: a read in flight must still land; the stand-in is folded over it by id.
        holdStandIn({
          id: standIn.id,
          canvasId: standIn.canvasId ?? '',
          type: standIn.type,
          layer: standIn.layer ?? 'base',
        });
        queryClient.setQueryData<LiveNowResponse>(key, (data) =>
          data ? placeModuleLocally(data, standIn) : data,
        );
        return { key, previous: undefined, standInId: standIn.id };
      }
      const patch = localPatchOf(op);
      const moves = op.op === 'move' && op.moduleId && op.position !== undefined;
      if ((!patch && !moves) || !op.moduleId) return { key, previous: undefined };
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<LiveNowResponse>(key);
      if (previous) {
        queryClient.setQueryData(
          key,
          patch
            ? patchModuleLocally(previous, op.moduleId, patch)
            : moveModuleLocally(previous, op.moduleId, op.position ?? 0),
        );
      }
      return { key, previous };
    },
    onError: (_error, _input, context) => {
      if (context?.standInId) dropStandIn(queryClient, context.key, context.standInId);
      if (context?.previous) queryClient.setQueryData(context.key, context.previous);
      void queryClient.invalidateQueries({ queryKey: liveQueryKeys.all(brandId) });
    },
    onSuccess: (response, _input, context) => {
      foldModulesIntoCache(queryClient, brandId, response.modules);
      // The answer held no module for it (a refusal folded as nothing): the stand-in leaves.
      if (context?.standInId) dropStandIn(queryClient, context.key, context.standInId);
    },
  });
}

function dropStandIn(queryClient: QueryClient, key: readonly unknown[], id: string): void {
  if (!standIns.some((held) => held.id === id)) return;
  releaseStandIn(id);
  queryClient.setQueryData<LiveNowResponse>(key, (data) => (data ? removeModule(data, id) : data));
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
