'use client';

import {
  type CanvasRenderContinuation,
  type CanvasRenderContinuationClaimRequest,
  type CanvasRenderContinuationClaimResponse,
  type CanvasRenderContinuationFinishRequest,
  type CanvasRenderContinuationFinishResponse,
  canvasRenderContinuationSchema,
} from '@continuum/contracts';
import { useEffect, useRef, useState } from 'react';
import {
  claimCanvasRenderContinuation,
  finishCanvasRenderContinuation,
} from '@/lib/api/canvasRender.client';
import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';
import { useCanvasRun } from './useCanvasRun';

type PendingContinuation = {
  nodeId: string;
  continuation: CanvasRenderContinuation;
};

function readPendingContinuations(nodes: StudioNode[]): PendingContinuation[] {
  return nodes.flatMap((node) => {
    if (node.type !== 'timelineEditor') return [];
    const parsed = canvasRenderContinuationSchema.safeParse(node.data.renderContinuation);
    if (!parsed.success) return [];
    const leaseExpired =
      parsed.data.status === 'running' &&
      parsed.data.leaseExpiresAt !== undefined &&
      new Date(parsed.data.leaseExpiresAt).getTime() <= Date.now();
    if (parsed.data.status !== 'pending' && !leaseExpired) return [];
    return [{ nodeId: node.id, continuation: parsed.data }];
  });
}

function continuationKey(nodeId: string, jobId: string): string {
  return `${nodeId}:${jobId}`;
}

type ResumeContinuationDependencies = {
  claim(
    request: CanvasRenderContinuationClaimRequest,
  ): Promise<CanvasRenderContinuationClaimResponse>;
  /** Queue a server run of these nodes: false when another run already holds the room. */
  runOnServer(nodeIds: string[]): Promise<boolean>;
  finish(
    request: CanvasRenderContinuationFinishRequest,
  ): Promise<CanvasRenderContinuationFinishResponse>;
};

/**
 * Hand a finished timeline render's downstream leaves to the server, once.
 *
 * The claim keeps two open tabs from queuing the same leaves twice. Once the run is queued its
 * row is the durable record, so the handoff is done; a run that cannot start yet (another run
 * holds the room) leaves the claim to lapse and a later pass picks it up again.
 */
export async function resumeTimelineRenderContinuation(
  request: CanvasRenderContinuationClaimRequest,
  dependencies: ResumeContinuationDependencies,
): Promise<boolean> {
  const claim = await dependencies.claim(request);
  if (!claim.claimed) return false;
  if (!claim.claimToken) throw new Error('Continuation claim did not return a lease token');
  const claimToken = claim.claimToken;
  const remaining = claim.downstreamLeafIds.filter((id) => !claim.completedLeafIds.includes(id));

  let queued: boolean;
  try {
    queued = remaining.length === 0 || (await dependencies.runOnServer(remaining));
  } catch (cause) {
    const error = cause instanceof Error ? cause : new Error('Downstream run failed to start');
    await dependencies
      .finish({
        ...request,
        claimToken,
        completedLeafIds: claim.completedLeafIds,
        status: 'error',
        error: error.message,
      })
      .catch(() => undefined);
    throw error;
  }
  if (!queued) return false;

  await dependencies.finish({
    ...request,
    claimToken,
    completedLeafIds: claim.downstreamLeafIds,
    status: 'done',
  });
  return true;
}

export function useTimelineRenderContinuations(
  brandProfileId: string | undefined,
  roomId: string | undefined,
): void {
  const { start } = useCanvasRun();
  const nodes = useStudioStore((state) => state.nodes) as StudioNode[];
  const attemptedRef = useRef(new Set<string>());
  const runningRef = useRef(false);
  const mountedRef = useRef(true);
  const [, requestResumePass] = useState(0);
  const pending = readPendingContinuations(nodes);
  const claimantIdRef = useRef(crypto.randomUUID());

  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  useEffect(() => {
    if (!brandProfileId || !roomId || runningRef.current) return;
    const next = pending.find(
      ({ nodeId, continuation }) =>
        !attemptedRef.current.has(continuationKey(nodeId, continuation.jobId)),
    );
    if (!next) return;

    const key = continuationKey(next.nodeId, next.continuation.jobId);
    attemptedRef.current.add(key);
    runningRef.current = true;
    let retry = false;

    void (async () => {
      try {
        const handed = await resumeTimelineRenderContinuation(
          {
            jobId: next.continuation.jobId,
            brandProfileId,
            roomId,
            nodeId: next.nodeId,
            claimantId: claimantIdRef.current,
          },
          {
            claim: claimCanvasRenderContinuation,
            finish: finishCanvasRenderContinuation,
            runOnServer: async (nodeIds) => {
              const response = await start({ nodeIds });
              if (!response) throw new Error('The downstream run could not start');
              return response.status !== 'already_running';
            },
          },
        );
        // Not handed over yet: it is pending again only once nobody holds its claim.
        if (!handed) {
          attemptedRef.current.delete(key);
          retry = true;
        }
      } catch {
        attemptedRef.current.delete(key);
        retry = true;
      } finally {
        runningRef.current = false;
        window.setTimeout(
          () => {
            if (mountedRef.current) requestResumePass((current) => current + 1);
          },
          retry ? 2_000 : 0,
        );
      }
    })();
  }, [brandProfileId, start, pending, roomId]);
}
