'use client';

// The call's reads as React Query hooks: the cards of a call (every 2 s while it runs, and at once
// on a realtime row or a chunk that carried a card), the calls running on the brand (so a phone
// that did not start the call still sees it), the boards kept for next time and one board's view.
// The Backend and the session come from CallLiveDeps, so the dev harness and the tests draw the
// real components against an invented Backend; the page uses the real ones.

import type {
  CallApproveVia,
  CallBoardKeepInput,
  CallCard,
  CallCardsResponse,
  CallTasksInput,
} from '@continuum/contracts';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  createElement,
  type ReactNode,
  useContext,
  useMemo,
  useSyncExternalStore,
} from 'react';
import { liveQueryKeys } from '@/lib/live/cache';
import { type CallCardButton, type CallLiveApi, callLiveApi, callLiveQueryKeys } from './api';
import { type CallLiveSession, sharedCallLiveSession } from './session';

type Deps = { api: CallLiveApi; session: () => CallLiveSession };

const DEFAULT_DEPS: Deps = { api: callLiveApi, session: sharedCallLiveSession };
const DepsContext = createContext<Deps>(DEFAULT_DEPS);

export function CallLiveDeps({
  api,
  session,
  children,
}: {
  api: CallLiveApi;
  session: CallLiveSession;
  children: ReactNode;
}) {
  return createElement(DepsContext.Provider, { value: { api, session: () => session } }, children);
}

export function useCallLiveApi(): CallLiveApi {
  return useContext(DepsContext).api;
}

export function useCallLiveSession(): CallLiveSession {
  return useContext(DepsContext).session();
}

const POLL_MS = 2_000;

export function useCallCards(brandId: string, streamId: string | null, live: boolean) {
  const api = useCallLiveApi();
  return useQuery({
    queryKey: callLiveQueryKeys.cards(brandId, streamId ?? 'none'),
    queryFn: () => api.cards(brandId, streamId as string),
    enabled: streamId !== null,
    // Realtime brings a card at once; the poll is the floor when the socket is down.
    refetchInterval: live ? POLL_MS : false,
    staleTime: 1_000,
  });
}

/** The calls running on the brand; `poll` keeps a watching device in step when realtime is down. */
export function useLiveCallStreams(brandId: string, enabled = true, poll = false) {
  const api = useCallLiveApi();
  return useQuery({
    queryKey: callLiveQueryKeys.streams(brandId),
    queryFn: () => api.listLive(brandId),
    enabled,
    refetchInterval: poll ? 15_000 : false,
    staleTime: 5_000,
  });
}

export function useCallBoards(brandId: string, enabled = true) {
  const api = useCallLiveApi();
  return useQuery({
    queryKey: callLiveQueryKeys.boards(brandId),
    queryFn: () => api.boards(brandId),
    enabled,
    staleTime: 30_000,
  });
}

/** One kept board as it was last read: opening it reads nothing (only «Actualizar» does). */
export function useCallBoard(brandId: string, canvasId: string | null) {
  const api = useCallLiveApi();
  return useQuery({
    queryKey: callLiveQueryKeys.board(brandId, canvasId ?? 'none'),
    queryFn: () => api.board(brandId, canvasId as string),
    enabled: canvasId !== null,
    staleTime: 30_000,
  });
}

function putCard(client: QueryClient, brandId: string, card: CallCard) {
  client.setQueryData<CallCardsResponse>(callLiveQueryKeys.cards(brandId, card.streamId), (held) =>
    held
      ? {
          ...held,
          cards: held.cards.some((c) => c.id === card.id)
            ? held.cards.map((c) => (c.id === card.id ? card : c))
            : [...held.cards, card],
        }
      : held,
  );
}

export function useCallCardActions(brandId: string, streamId: string | null, locale: 'es' | 'en') {
  const api = useCallLiveApi();
  const client = useQueryClient();
  const settle = () =>
    client.invalidateQueries({ queryKey: callLiveQueryKeys.cards(brandId, streamId ?? 'none') });
  const approve = useMutation({
    mutationFn: ({ card, via }: { card: CallCard; via: CallApproveVia }) =>
      api.approve(brandId, card.streamId, card.id, via, locale),
    onSuccess: (result) => putCard(client, brandId, result.card),
    onSettled: settle,
  });
  const approveAll = useMutation({
    mutationFn: ({ via }: { via: CallApproveVia }) =>
      api.approveAll(brandId, streamId as string, via, locale),
    onSuccess: (result) => {
      for (const card of [...result.approved, ...result.skipped]) putCard(client, brandId, card);
    },
    onSettled: settle,
  });
  const press = useMutation({
    mutationFn: ({ button, card }: { button: CallCardButton; card: CallCard }) =>
      api.press(button, brandId, card.streamId, card.id, locale),
    onSuccess: (result) => putCard(client, brandId, result.card),
    onSettled: settle,
  });
  return { approve, approveAll, press };
}

export function useCallClose(brandId: string, streamId: string | null) {
  const api = useCallLiveApi();
  const client = useQueryClient();
  const tasks = useMutation({
    mutationFn: (body: Omit<CallTasksInput, 'brandId'>) =>
      api.tasks(streamId as string, { brandId, ...body }),
  });
  const keep = useMutation({
    mutationFn: (body: CallBoardKeepInput) => api.keep(streamId as string, body),
    onSettled: () => client.invalidateQueries({ queryKey: callLiveQueryKeys.all(brandId) }),
  });
  return { tasks, keep };
}

export function useCallBoardRefresh(brandId: string, canvasId: string | null, locale: 'es' | 'en') {
  const api = useCallLiveApi();
  const client = useQueryClient();
  return useMutation({
    // No module: "Actualizar" reads every module; a module: "Volver a leer" reads that one.
    mutationFn: (moduleId?: string) => api.refresh(brandId, canvasId as string, locale, moduleId),
    onSuccess: (view) => {
      if (canvasId) client.setQueryData(callLiveQueryKeys.board(brandId, canvasId), view);
    },
    // The modules' new reads land on the canvas by realtime; the canvas re-reads them too.
    onSettled: () =>
      canvasId ? client.invalidateQueries({ queryKey: liveQueryKeys.canvas(brandId, canvasId) }) : undefined,
  });
}

/** "Ver la transcripción": the call's stored transcript (read once; retention may have removed it). */
export function useCallTranscript(brandId: string, streamId: string | null) {
  const api = useCallLiveApi();
  return useQuery({
    queryKey: callLiveQueryKeys.transcript(brandId, streamId ?? ''),
    queryFn: () => api.transcript(brandId, streamId as string),
    enabled: streamId !== null,
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

/** Which saved boards a call runs on now (a red dot on its tab) and which are kept (a bookmark). */
export function useCallTabMarks(brandId: string, enabled: boolean) {
  const session = useCallLiveSession();
  const snapshot = useSyncExternalStore(session.subscribe, session.get, session.get);
  const streams = useLiveCallStreams(brandId, enabled);
  const boards = useCallBoards(brandId, enabled);
  const mine =
    snapshot.brandId === brandId && snapshot.stream && (snapshot.phase === 'listening' || snapshot.phase === 'ending')
      ? snapshot.stream.canvasId
      : null;
  return useMemo(() => {
    const live = new Set(
      (streams.data?.streams ?? []).filter((stream) => stream.status === 'live').map((stream) => stream.canvasId),
    );
    if (mine) live.add(mine);
    const kept = new Set((boards.data?.boards ?? []).map((board) => board.canvasId));
    return { live, kept };
  }, [streams.data, boards.data, mine]);
}
