'use client';

import {
  CANVAS_RUN_CANCEL_ROUTE,
  CANVAS_RUNS_ROUTE,
  type CanvasRunCancelResponse,
  type CanvasRunHistoryResponse,
  type CanvasRunStartResponse,
  canvasRunCancelResponseSchema,
  canvasRunHistoryResponseSchema,
  canvasRunStartResponseSchema,
} from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useCallback } from 'react';
import { create } from 'zustand';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { ApiError } from '@/lib/api/errors';
import { http } from '@/lib/api/http';
import type { CanvasRuntime } from '../contexts/CanvasRuntimeContext';
import { useStudioStore } from '../stores/useStudioStore';
import { downstreamOf, type ServerRunProgress } from '../utils/serverRunProgress';

// Every canvas run executes on the server (App/ai-studio/canvas/runRoutes.ts). The browser
// saves, posts the request, and shows the per-node status the run's row broadcasts
// (useCanvasRunRequests → serverRunProgress); the server files each output into the graph.

type ConfirmationRequired = Extract<CanvasRunStartResponse, { status: 'confirmation_required' }>;

/** A run the server priced over the confirm threshold, waiting on the person's yes. */
export type PendingRunConfirmation = {
  response: ConfirmationRequired;
  options: CanvasRunOptions;
};

type CanvasRunState = {
  /** The open room, published by the canvas (the Toolbar renders outside its provider). */
  runtime: CanvasRuntime | null;
  /** The room's live run, or null when nothing is running. */
  run: ServerRunProgress | null;
  /** Whatever started it (Run, Enter, the composer), the price chip asks for the confirm. */
  confirmation: PendingRunConfirmation | null;
};

export const useCanvasRunStore = create<CanvasRunState>(() => ({
  runtime: null,
  run: null,
  confirmation: null,
}));

export function startCanvasRun(body: {
  brandProfileId: string;
  roomId: string;
  nodeIds?: string[];
  rerun?: boolean;
  quote?: boolean;
  confirmToken?: string;
}): Promise<CanvasRunStartResponse> {
  return http.request({
    path: CANVAS_RUNS_ROUTE,
    method: 'POST',
    body,
    schema: canvasRunStartResponseSchema,
  });
}

export async function cancelCanvasRun(
  brandProfileId: string,
  runRequestId: string,
): Promise<boolean> {
  const { cancelled } = await http.request<CanvasRunCancelResponse>({
    path: CANVAS_RUN_CANCEL_ROUTE.replace(':runRequestId', encodeURIComponent(runRequestId)),
    method: 'POST',
    body: { brandProfileId },
    schema: canvasRunCancelResponseSchema,
  });
  return cancelled;
}

export async function listCanvasRuns(brandProfileId: string, roomId: string) {
  const query = new URLSearchParams({ brandProfileId, roomId });
  const { runs } = await http.request<CanvasRunHistoryResponse>({
    path: `${CANVAS_RUNS_ROUTE}?${query.toString()}`,
    schema: canvasRunHistoryResponseSchema,
  });
  return runs;
}

const pendingRun = (runRequestId: string, roomId: string, total: number): ServerRunProgress => ({
  runRequestId,
  roomId,
  live: true,
  error: null,
  done: 0,
  total,
  nodes: {},
});

export type CanvasRunOptions = {
  /** Run these nodes (Enter). Absent: every node without an output (Run Flow). */
  nodeIds?: string[];
  /** With nodeIds: also everything wired downstream of them (Shift+Enter, run from here). */
  downstream?: boolean;
  /** Regenerate every node, outputs or not (Rerun all). */
  rerun?: boolean;
  /** The token a quote or a `confirmation_required` answer minted for this same run. */
  confirmToken?: string;
};

const runBody = (runtime: CanvasRuntime, options: CanvasRunOptions) => {
  const nodeIds =
    options.nodeIds && options.downstream
      ? downstreamOf(options.nodeIds, useStudioStore.getState().edges)
      : options.nodeIds;
  return {
    brandProfileId: runtime.brandProfileId,
    roomId: runtime.roomId,
    ...(nodeIds ? { nodeIds } : {}),
    ...(options.rerun ? { rerun: true } : {}),
    ...(options.confirmToken ? { confirmToken: options.confirmToken } : {}),
  };
};

/**
 * What `start(options)` would run and charge, queueing nothing. Null with no open room or
 * nothing to run. The server plans against the saved room, so the last edit is saved first.
 */
export async function quoteCanvasRun(
  options: CanvasRunOptions = {},
): Promise<Extract<CanvasRunStartResponse, { status: 'quoted' }> | null> {
  const { runtime } = useCanvasRunStore.getState();
  if (!runtime) return null;
  if (runtime.flushSaveChecked) {
    if (!(await runtime.flushSaveChecked())) throw new Error('Canvas not saved');
  } else await runtime.flushSave();
  if (useCanvasRunStore.getState().runtime !== runtime) return null;
  const response = await startCanvasRun({ ...runBody(runtime, options), quote: true });
  return response.status === 'quoted' ? response : null;
}

/** Run, Rerun, run-from-node and Cancel for the open canvas. */
export function useCanvasRun() {
  const translateUi = useUiTranslations('studio');
  const uiErrorText = useUiErrorMessage();
  const { show } = useToast();
  const run = useCanvasRunStore((state) => state.run);

  const start = useCallback(
    async (options: CanvasRunOptions = {}): Promise<CanvasRunStartResponse | null> => {
      const { runtime } = useCanvasRunStore.getState();
      if (!runtime) return null;
      useCanvasRunStore.setState({ confirmation: null });
      try {
        // The server plans against the saved room, so the last edit has to be in it.
        if (runtime.flushSaveChecked) {
          if (!(await runtime.flushSaveChecked())) {
            show({ title: translateUi('saveBeforeRun'), variant: 'error' });
            return null;
          }
        } else await runtime.flushSave();
        if (useCanvasRunStore.getState().runtime !== runtime) return null;
        const response = await startCanvasRun(runBody(runtime, options));
        if (response.status === 'confirmation_required') {
          // Nothing started: the price chip shows the quote and takes the yes.
          const { confirmToken: _spent, ...rest } = options;
          useCanvasRunStore.setState({ confirmation: { response, options: rest } });
          return response;
        }
        if (response.status === 'quoted') return response;
        if (response.status !== 'nothing_to_run') {
          const total = response.status === 'queued' ? response.node_ids.length : 0;
          useCanvasRunStore.setState((state) =>
            state.run?.runRequestId === response.run_request_id
              ? state
              : { run: pendingRun(response.run_request_id, runtime.roomId, total) },
          );
        }
        if (response.status !== 'already_running' && response.blocked.length > 0) {
          show({
            title:
              response.status === 'nothing_to_run'
                ? translateUi('workflow_nothing_to_run_170a141e')
                : translateUi('cannot_run_0316aea2'),
            description: response.blocked
              .map((blocker) => `${blocker.node_id}: ${blocker.reason}`)
              .join('\n'),
            variant: 'warning',
          });
        } else if (response.status === 'nothing_to_run') {
          show({ title: translateUi('workflow_nothing_to_run_170a141e'), variant: 'info' });
        }
        return response;
      } catch (error) {
        // A billing 402 already has its Buy credits / Upgrade toast (lib/api/errors).
        if (!(error instanceof ApiError && error.status === 402)) {
          show({
            title: translateUi('runFailedFallback'),
            description: uiErrorText(error),
            variant: 'error',
          });
        }
        return null;
      }
    },
    [show, translateUi, uiErrorText],
  );

  const cancel = useCallback(async () => {
    const { runtime, run: live } = useCanvasRunStore.getState();
    if (!runtime || !live) return;
    try {
      await cancelCanvasRun(runtime.brandProfileId, live.runRequestId);
    } catch (error) {
      show({
        title: translateUi('runFailedFallback'),
        description: uiErrorText(error),
        variant: 'error',
      });
    }
  }, [show, translateUi, uiErrorText]);

  /** Starts the pending run with its token: the person said yes to the price they saw. */
  const confirm = useCallback(async () => {
    const pending = useCanvasRunStore.getState().confirmation;
    if (!pending) return null;
    return start({ ...pending.options, confirmToken: pending.response.confirm_token });
  }, [start]);

  const dismissConfirmation = useCallback(() => {
    useCanvasRunStore.setState({ confirmation: null });
  }, []);

  return { run, start, cancel, confirm, dismissConfirmation };
}
