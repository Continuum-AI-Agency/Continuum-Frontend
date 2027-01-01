'use client';

// Live project tabs — a saved tab bound to one Canvas room — and the creative proposal in it,
// over the Backend `/api/live/projects` routes (paths and schemas: contracts live/projects.ts).
//
// The proposal is the Organic engine's (Canvas V2). Live reads it and sends the person's
// decisions; the Backend re-reads before acting and, on a refusal, answers with the proposal read
// again (re-priced when the price moved), so the card always shows what the engine holds now.
//
// Only types come from contracts here. Its live/projects.ts reads a proposal with the whole
// creative-workspace graph, and the project tabs (LiveProjectTabBody, the chat's tab picker) sit in
// Live's first load: the schemas load as their own chunk (projectContracts.ts) alongside the
// first read, and a refusal's words come from projectFailure.ts. The paths are spelled here,
// typed by contracts' table, so a route that moves fails the build.

import type {
  LIVE_PROJECT_HTTP_PATHS,
  LiveProject,
  LiveProjectCampaign,
  LiveProjectDecideResponse,
  LiveProjectDecisionAction,
  LiveProjectProposalResponse,
  LiveProjectResponse,
  LiveProjectsResponse,
} from '@continuum/contracts';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '@/lib/api/errors';
import { request } from '@/lib/api/http';
import { liveQueryKeys } from './cache';
import { campaignIsMoving } from './projectCampaign';

const PATHS: typeof LIVE_PROJECT_HTTP_PATHS = {
  projects: '/api/live/projects',
  proposal: '/api/live/projects/:id/proposal',
  decide: '/api/live/projects/:id/decide',
  turnOn: '/api/live/projects/:id/turn-on',
};

/** contracts' `liveProjectHttpPath`, over the same table (projects.test.ts holds them equal). */
export function liveProjectPath(name: keyof typeof PATHS, id?: string): string {
  const path: string = PATHS[name];
  return id === undefined ? path : path.replace(':id', encodeURIComponent(id));
}

type ProjectContracts = typeof import('./projectContracts');
let contracts: Promise<ProjectContracts> | null = null;

/** The response schemas' chunk, once; one that failed (a deploy in between) is fetched again. */
export function loadProjectContracts(): Promise<ProjectContracts> {
  contracts ??= import('./projectContracts').catch((error: unknown) => {
    contracts = null;
    throw error;
  });
  return contracts;
}

/** Sends the call and loads the schemas at once, then reads the answer with its schema. */
async function read<T>(
  call: Parameters<typeof request>[0],
  schemaOf: (loaded: ProjectContracts) => { parse: (value: unknown) => T },
): Promise<T> {
  const [json, loaded] = await Promise.all([request<unknown>(call), loadProjectContracts()]);
  return schemaOf(loaded).parse(json);
}

export const liveProjectKeys = {
  list: (brandId: string) => ['live', brandId, 'projects'] as const,
  proposal: (brandId: string, canvasId: string, sessionId: string | null) =>
    ['live', brandId, 'project', canvasId, 'proposal', sessionId ?? ''] as const,
  /** Every read of one project's proposal: the chat's cards and the tab's pane. */
  proposals: (brandId: string, canvasId: string) =>
    ['live', brandId, 'project', canvasId, 'proposal'] as const,
};

/**
 * After a decision, the reader that sent it holds the fresh read; every other read of the same
 * project (the tab's pane, another card) reads again, so none shows the state before it.
 */
export function rereadProjectProposals(
  queryClient: QueryClient,
  brandId: string,
  canvasId: string,
  fresh: readonly unknown[],
): Promise<void> {
  const own = JSON.stringify(fresh);
  return queryClient.invalidateQueries({
    queryKey: liveProjectKeys.proposals(brandId, canvasId),
    predicate: (query) => JSON.stringify(query.queryKey) !== own,
  });
}

export const liveProjectsApi = {
  list: (brandId: string): Promise<LiveProjectsResponse> =>
    read(
      { path: `${liveProjectPath('projects')}?brandId=${encodeURIComponent(brandId)}` },
      (loaded) => loaded.liveProjectsResponseSchema,
    ),
  create: (brandId: string, name: string): Promise<LiveProjectResponse> =>
    read(
      { path: liveProjectPath('projects'), method: 'POST', body: { brandId, name } },
      (loaded) => loaded.liveProjectResponseSchema,
    ),
  proposal: (
    brandId: string,
    canvasId: string,
    options: { sessionId?: string | null; reprice?: boolean } = {},
  ): Promise<LiveProjectProposalResponse> =>
    read(
      {
        path: liveProjectPath('proposal', canvasId),
        method: 'POST',
        body: {
          brandId,
          ...(options.sessionId ? { sessionId: options.sessionId } : {}),
          ...(options.reprice ? { reprice: true } : {}),
        },
      },
      (loaded) => loaded.liveProjectProposalResponseSchema,
    ),
  decide: (
    brandId: string,
    canvasId: string,
    sessionId: string,
    decision: { id: string; revision: number; action: LiveProjectDecisionAction },
  ): Promise<LiveProjectDecideResponse> =>
    read(
      {
        path: liveProjectPath('decide', canvasId),
        method: 'POST',
        body: { brandId, sessionId, decision },
      },
      (loaded) => loaded.liveProjectDecideResponseSchema,
    ),
  /** Turns on the paused ads the project created: from here the campaign's budget is spent. */
  turnOn: (
    brandId: string,
    canvasId: string,
    input: { sessionId: string; proposalId: string },
  ): Promise<LiveProjectCampaign> =>
    read(
      { path: liveProjectPath('turnOn', canvasId), method: 'POST', body: { brandId, ...input } },
      (loaded) => loaded.liveProjectCampaignSchema,
    ),
};

const noRetryOnAnswer = (count: number, error: unknown) =>
  !(error instanceof ApiError) && count < 2;

export function useLiveProjects(brandId: string, enabled = true) {
  return useQuery({
    queryKey: liveProjectKeys.list(brandId),
    queryFn: () => liveProjectsApi.list(brandId),
    select: (response): LiveProject[] => response.projects,
    staleTime: 60_000,
    enabled,
    retry: noRetryOnAnswer,
  });
}

/** Makes a project tab by name: its Canvas room and its saved tab, both in one call. */
export function useCreateLiveProject(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => liveProjectsApi.create(brandId, name),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: liveProjectKeys.list(brandId) });
      void queryClient.invalidateQueries({ queryKey: liveQueryKeys.canvases(brandId) });
    },
  });
}

/** Between reads of a proposal whose free sketches are being drawn; after the last one, no more. */
export const SKETCH_READ_WAITS_MS = [1_500, 2_500, 4_000, 6_000, 10_000, 15_000, 20_000, 30_000];

/**
 * When an open card reads its proposal again. A run in progress finishes on the engine's side, and
 * a plan on Ejecutar's: every 4 s meanwhile. Sketches being drawn are read again at growing waits,
 * counted per revision, and given up on after the last one (they are decoration). One per reader:
 * it holds where the count started.
 */
export function proposalPolling() {
  let drawing: { revision: string; from: number } | null = null;
  return (state: {
    data?: LiveProjectProposalResponse;
    dataUpdateCount: number;
    errorUpdateCount: number;
  }): number | false => {
    const { proposal, campaign, previews } = state.data ?? {};
    if (
      campaignIsMoving(campaign) ||
      proposal?.status === 'applying' ||
      (proposal?.status === 'running' && proposal.receipts.some((r) => r.status === 'queued'))
    )
      return 4_000;
    if (!proposal || previews?.status !== 'pending') {
      drawing = null;
      return false;
    }
    const revision = `${proposal.id}:${proposal.revision}`;
    const reads = state.dataUpdateCount + state.errorUpdateCount;
    if (drawing?.revision !== revision) drawing = { revision, from: reads };
    return SKETCH_READ_WAITS_MS[reads - drawing.from] ?? false;
  };
}

/** The project's current proposal (the conversation named, else the newest one in the room). */
export function useLiveProjectProposal(
  brandId: string,
  canvasId: string | null,
  sessionId: string | null,
) {
  const [polling] = useState(proposalPolling);
  return useQuery({
    queryKey: liveProjectKeys.proposal(brandId, canvasId ?? '', sessionId),
    queryFn: () => liveProjectsApi.proposal(brandId, canvasId ?? '', { sessionId }),
    enabled: Boolean(canvasId),
    // A chat frame only points at the proposal: every card that appears reads it again.
    refetchOnMount: 'always',
    staleTime: 5_000,
    retry: noRetryOnAnswer,
    // Paused while the page is hidden (refetchIntervalInBackground stays off).
    refetchInterval: (query) => polling(query.state),
  });
}

/**
 * Sends one decision. The answer says applied or refused (with the proposal the Backend re-read);
 * the caller reads the project again before saying anything is done.
 */
export function useDecideLiveProject(brandId: string, canvasId: string) {
  return useMutation({
    mutationFn: (input: {
      sessionId: string;
      decision: { id: string; revision: number; action: LiveProjectDecisionAction };
    }) => liveProjectsApi.decide(brandId, canvasId, input.sessionId, input.decision),
  });
}

/** Its own approval, after "Subir a la campaña". The caller reads the project again after it. */
export function useTurnOnLiveProject(brandId: string, canvasId: string) {
  return useMutation({
    mutationFn: (input: { sessionId: string; proposalId: string }) =>
      liveProjectsApi.turnOn(brandId, canvasId, input),
  });
}
