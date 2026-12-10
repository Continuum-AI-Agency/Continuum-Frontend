// ElevenLabs BYOK from the browser. The key is sent once, to be verified and stored encrypted
// by the Backend; it never comes back — status answers with a four-character hint.
import {
  ELEVENLABS_KEY_ROUTE,
  ELEVENLABS_LIPSYNC_ROUTE,
  ELEVENLABS_LIPSYNC_STATUS_ROUTE,
  ELEVENLABS_SPEECH_ROUTE,
  ELEVENLABS_VOICES_ROUTE,
  type ElevenLabsKeyStatus,
  type ElevenLabsLipSyncRequest,
  type ElevenLabsLipSyncStartResponse,
  type ElevenLabsLipSyncStatus,
  type ElevenLabsSpeechRequest,
  type ElevenLabsSpeechResponse,
  type ElevenLabsVoice,
  type ElevenLabsVoicesResponse,
  elevenLabsKeyStatusSchema,
  elevenLabsLipSyncStartResponseSchema,
  elevenLabsLipSyncStatusResponseSchema,
  elevenLabsSpeechResponseSchema,
  elevenLabsVoicesResponseSchema,
} from '@continuum/contracts';
import { http } from './http';

const withBrand = (route: string, brandId: string) =>
  `${route}?${new URLSearchParams({ brandId })}`;

export const elevenLabsKeyQueryKey = (brandId: string) => ['elevenlabs-key', brandId] as const;

export const elevenLabsApi = {
  keyStatus: (brandId: string): Promise<ElevenLabsKeyStatus> =>
    http.request({
      path: withBrand(ELEVENLABS_KEY_ROUTE, brandId),
      schema: elevenLabsKeyStatusSchema,
    }),
  connectKey: (brandId: string, apiKey: string): Promise<ElevenLabsKeyStatus> =>
    http.request({
      path: ELEVENLABS_KEY_ROUTE,
      method: 'POST',
      body: { brandId, apiKey },
      schema: elevenLabsKeyStatusSchema,
    }),
  disconnectKey: (brandId: string): Promise<ElevenLabsKeyStatus> =>
    http.request({
      path: withBrand(ELEVENLABS_KEY_ROUTE, brandId),
      method: 'DELETE',
      schema: elevenLabsKeyStatusSchema,
    }),
  voices: async (brandId: string): Promise<ElevenLabsVoice[]> =>
    (
      await http.request<ElevenLabsVoicesResponse>({
        path: withBrand(ELEVENLABS_VOICES_ROUTE, brandId),
        schema: elevenLabsVoicesResponseSchema,
      })
    ).voices,
  speak: (request: ElevenLabsSpeechRequest): Promise<ElevenLabsSpeechResponse> =>
    http.request({
      path: ELEVENLABS_SPEECH_ROUTE,
      method: 'POST',
      body: request,
      schema: elevenLabsSpeechResponseSchema,
      timeoutMs: 180_000,
    }),
  startLipSync: (request: ElevenLabsLipSyncRequest): Promise<ElevenLabsLipSyncStartResponse> =>
    http.request({
      path: ELEVENLABS_LIPSYNC_ROUTE,
      method: 'POST',
      body: request,
      schema: elevenLabsLipSyncStartResponseSchema,
      timeoutMs: 300_000,
    }),
  lipSyncStatus: (brandId: string, jobId: string): Promise<ElevenLabsLipSyncStatus> =>
    http.request({
      path: ELEVENLABS_LIPSYNC_STATUS_ROUTE,
      method: 'POST',
      body: { brandId, jobId },
      schema: elevenLabsLipSyncStatusResponseSchema,
      // The read that finds every clip done also downloads, cuts and files the video.
      timeoutMs: 600_000,
    }),
};

export class LipSyncTimeoutError extends Error {
  constructor() {
    super('Lip sync is still running at ElevenLabs. Run the node again later to pick it up.');
    this.name = 'LipSyncTimeoutError';
  }
}

/**
 * Polls a lip-sync job until it ends. ElevenLabs asks for no more than one read per 10 s on
 * video, so that is the floor; the wait backs off to 30 s on a long job and gives up after
 * `maxWaitMs` (the job keeps running at ElevenLabs and the same job id picks it up later).
 */
export async function waitForLipSync(
  brandId: string,
  jobId: string,
  options: {
    signal?: AbortSignal;
    onProgress?: (status: ElevenLabsLipSyncStatus) => void;
    read?: typeof elevenLabsApi.lipSyncStatus;
    sleep?: (ms: number) => Promise<void>;
    maxWaitMs?: number;
  } = {},
): Promise<ElevenLabsLipSyncStatus> {
  const read = options.read ?? elevenLabsApi.lipSyncStatus;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const maxWaitMs = options.maxWaitMs ?? 30 * 60_000;
  let waited = 0;
  let interval = 10_000;
  for (;;) {
    if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const status = await read(brandId, jobId);
    options.onProgress?.(status);
    if (status.status !== 'running') return status;
    if (waited >= maxWaitMs) throw new LipSyncTimeoutError();
    await sleep(interval);
    waited += interval;
    interval = Math.min(30_000, Math.round(interval * 1.5));
  }
}
