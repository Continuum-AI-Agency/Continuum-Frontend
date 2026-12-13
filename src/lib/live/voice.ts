'use client';

// Live — voice (stage 6 §4): push-to-talk transcription for the chat box and the spoken brief.
// Both routes run on the brand's own ElevenLabs key; a brand without one answers 409
// `voice_not_connected`. The brief read goes through `src/lib/api/http.ts`; the transcription
// sends the recording as a raw body, so it builds its own request with the same bearer, Live
// language header, timeout and error shape (ApiError) the HTTP client uses.

import {
  LIVE_VOICE_LIMITS,
  LIVE_VOICE_PATHS,
  type LiveLocale,
  type LiveVoiceAudio,
  type LiveVoiceBriefResponse,
  type LiveVoiceCue,
  type LiveVoiceTranscription,
  liveVoiceBriefResponseSchema,
  liveVoiceTranscriptionSchema,
} from '@continuum/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { getApiBaseUrl } from '@/lib/api/config';
import { ApiError, assertOk, markFetchFailure } from '@/lib/api/errors';
import { request } from '@/lib/api/http';
import { backendTimeoutPolicy, fetchWithTimeout } from '@/lib/api/timeout';
import { getBrowserAccessToken } from '@/lib/auth/getBrowserAccessToken';
import { liveLocaleHeaders } from './requestLocale';

/** Why a voice call failed, as the UI words it. */
export type LiveVoiceFailure =
  | 'not_connected'
  | 'rate_limited'
  | 'no_brief'
  | 'too_long'
  | 'failed';

export function voiceFailureOf(error: unknown): LiveVoiceFailure {
  if (!(error instanceof ApiError)) return 'failed';
  const said = typeof error.payload?.error === 'string' ? error.payload.error : error.code;
  if (error.status === 409 && said === 'voice_not_connected') return 'not_connected';
  if (error.status === 429) return 'rate_limited';
  if (error.status === 404 && said === 'no_brief') return 'no_brief';
  if (error.status === 413) return 'too_long';
  return 'failed';
}

/** The Content-Type a recording is uploaded as (the codec suffix dropped). */
export function uploadTypeOf(blobType: string): string {
  const base = blobType.split(';')[0]?.trim().toLowerCase() ?? '';
  return base.startsWith('audio/') ? base : 'audio/webm';
}

export async function transcribeRecording(input: {
  brandId: string;
  language: LiveLocale;
  audio: Blob;
  durationSec: number;
}): Promise<LiveVoiceTranscription> {
  const durationSec = Math.min(
    LIVE_VOICE_LIMITS.maxAudioSeconds,
    Math.max(0, Math.round(input.durationSec * 10) / 10),
  );
  const query = new URLSearchParams({
    brandId: input.brandId,
    language: input.language,
    durationSec: String(durationSec),
  });
  const path = `${LIVE_VOICE_PATHS.transcribe}?${query}`;
  const token = await getBrowserAccessToken();
  const bounded = fetchWithTimeout(backendTimeoutPolicy);
  const response = await bounded(`${getApiBaseUrl()}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': uploadTypeOf(input.audio.type),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...liveLocaleHeaders(path),
    },
    body: input.audio,
  }).catch((error: unknown) => {
    throw markFetchFailure(error);
  });
  await assertOk(response);
  return liveVoiceTranscriptionSchema.parse(await response.json());
}

export const liveVoiceApi = {
  transcribe: transcribeRecording,
  brief: (brandId: string, locale: LiveLocale) =>
    request<LiveVoiceBriefResponse>({
      path: `${LIVE_VOICE_PATHS.brief}?${new URLSearchParams({ brandId, locale })}`,
      schema: liveVoiceBriefResponseSchema,
    }),
};

export const liveVoiceQueryKeys = {
  brief: (brandId: string, locale: LiveLocale) =>
    ['live', brandId, 'voice', 'brief', locale] as const,
};

export function useTranscribeRecording(brandId: string, language: LiveLocale) {
  return useMutation({
    mutationFn: ({ audio, durationSec }: { audio: Blob; durationSec: number }) =>
      transcribeRecording({ brandId, language, audio, durationSec }),
  });
}

/** The spoken brief, read only once the person asks to hear it. */
export function useVoiceBrief(brandId: string, locale: LiveLocale, enabled: boolean) {
  return useQuery({
    queryKey: liveVoiceQueryKeys.brief(brandId, locale),
    queryFn: () => liveVoiceApi.brief(brandId, locale),
    enabled: enabled && Boolean(brandId),
    staleTime: 10 * 60_000,
    retry: (failures, error) => voiceFailureOf(error) === 'failed' && failures < 1,
  });
}

/** Something an <audio> element can play. */
export function audioSourceOf(audio: LiveVoiceAudio): string {
  return audio.kind === 'url' ? audio.url : `data:${audio.mimeType};base64,${audio.base64}`;
}

/** The figure being spoken at `ms` into the audio, or null between figures. */
export function cueAt(cues: readonly LiveVoiceCue[], ms: number): number | null {
  for (const cue of cues) {
    if (ms >= cue.startMs && ms < cue.endMs) return cue.figureIndex;
  }
  return null;
}
