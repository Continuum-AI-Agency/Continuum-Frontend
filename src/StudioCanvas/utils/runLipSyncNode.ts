// Runs a lipSync node: one ElevenLabs generation per line (that line's speaker's face + that
// line's audio), cut together by the Backend in spoken order, on the brand's own key.
//
// A run that outlives the poll ceiling leaves `lipSyncPendingJobId` on the node; the next run
// resumes that job instead of paying ElevenLabs for the same clips twice.
import type { Edge } from '@xyflow/react';
import { elevenLabsApi, waitForLipSync } from '@/lib/api/elevenlabs.client';
import { ApiError } from '@/lib/api/errors';
import type { NodeOutput } from '../types/execution';
import { buildLipSyncRequest } from './lipSyncRequest';
import { type WorkflowUiFailure, workflowFailure } from './workflowUiFailure';

type VideoOutput = Extract<NodeOutput, { type: 'video' }>;

export type LipSyncRun =
  | { ok: true; output: VideoOutput }
  | { ok: false; error: string; uiFailure: WorkflowUiFailure };

const LIP_SYNC_FAILED = workflowFailure('workflow_lip_sync_failed_check_the_face_5cd971c1');

export async function runLipSyncNode(params: {
  brandId: string;
  node: { id: string; type?: string; data: unknown };
  edges: Edge[];
  nodeById: Map<string, { id: string; type?: string; data: unknown }>;
  resolvedOutputs: Map<string, NodeOutput>;
  onJob: (jobId: string | null, inputHash?: string) => void;
  onProgress: (completed: number, total: number) => void;
  api?: Pick<typeof elevenLabsApi, 'startLipSync' | 'lipSyncStatus'>;
  sleep?: (ms: number) => Promise<void>;
}): Promise<LipSyncRun> {
  const api = params.api ?? elevenLabsApi;
  const data = (params.node.data ?? {}) as Record<string, unknown>;
  try {
    const built = buildLipSyncRequest(params);
    if (!built.ok) {
      const position = String((built.index ?? 0) + 1);
      return {
        ok: false,
        error: `lip sync input: ${built.reason}`,
        uiFailure:
          built.reason === 'face_missing'
            ? workflowFailure('workflow_face_value0_has_no_image_yet_93f69b3a', {
                value0: position,
              })
            : built.reason === 'line_missing'
              ? workflowFailure('workflow_line_value0_has_no_audio_yet_u_a1001492', {
                  value0: position,
                })
              : workflowFailure('workflow_wire_a_face_into_faces_and_an_c4bf4715'),
      };
    }
    const bytes = new TextEncoder().encode(JSON.stringify(built.request));
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const inputHash = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
    let jobId =
      typeof data.lipSyncPendingJobId === 'string' && data.lipSyncPendingInputHash === inputHash
        ? data.lipSyncPendingJobId
        : null;
    if (!jobId) {
      jobId = (await api.startLipSync(built.request)).jobId;
      params.onJob(jobId, inputHash);
    }

    const status = await waitForLipSync(params.brandId, jobId, {
      read: api.lipSyncStatus,
      sleep: params.sleep,
      onProgress: (s) => params.onProgress(s.completedClips, s.totalClips),
    });
    params.onJob(null);
    if (status.status !== 'completed' || !status.video) {
      return { ok: false, error: status.error ?? 'lip sync failed', uiFailure: LIP_SYNC_FAILED };
    }
    const video = status.video;
    return {
      ok: true,
      output: {
        type: 'video',
        url: video.url,
        mimeType: video.mimeType,
        storagePath: video.storagePath,
        storageBucket: video.bucket,
        assetId: video.assetId ?? undefined,
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (error instanceof ApiError && error.payload?.error === 'elevenlabs_key_missing') {
      return {
        ok: false,
        error: message,
        uiFailure: workflowFailure('workflow_connect_an_elevenlabs_key_in_s_5a9adbfb'),
      };
    }
    return {
      ok: false,
      error: message,
      uiFailure:
        error instanceof ApiError && error.status === 401
          ? workflowFailure('workflow_your_session_expired_sign_in_a_14f32048')
          : error instanceof ApiError && error.status === 403
            ? workflowFailure('workflow_you_don_t_have_permission_to_r_6fbeb6b7')
            : error instanceof ApiError && (error.status === 429 || error.status >= 500)
              ? workflowFailure('workflow_the_service_is_busy_wait_a_mom_814cd728')
              : LIP_SYNC_FAILED,
    };
  }
}
