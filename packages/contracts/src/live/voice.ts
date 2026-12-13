// Continuum Live — voice (stage 6 §4): talking to Jaina and the spoken brief. Both run on
// Continuum's own Google speech services, so every Live brand has voice with nothing to connect.
// Byte-identical in both contracts copies.
//
//   POST /api/live/voice/transcribe?brandId=&language=es|en[&durationSec=]
//        body: the raw recording (Content-Type audio/webm, audio/ogg or audio/wav), at most
//        LIVE_VOICE_LIMITS.maxAudioBytes and maxAudioSeconds         → LiveVoiceTranscription
//   GET  /api/live/voice/brief?brandId=&locale=es|en                  → LiveVoiceBriefResponse
//
// The transcription is shown in the chat box before it is sent: this route only turns speech into
// text, it never sends anything to Jaina. The brief's `cues` say when each figure of the home-brief
// narrative is being spoken, so the page can highlight `figures[figureIndex]` from startMs to endMs.

import { z } from 'zod';
import { liveLocaleSchema } from './catalog';

export const LIVE_VOICE_PATHS = {
  transcribe: '/api/live/voice/transcribe',
  brief: '/api/live/voice/brief',
} as const;

export const LIVE_VOICE_LIMITS = {
  /** A push-to-talk recording, as uploaded. */
  maxAudioBytes: 2 * 1024 * 1024,
  /** Longest recording accepted, in seconds. */
  maxAudioSeconds: 60,
} as const;

/** What a recording may be uploaded as (MediaRecorder's webm/opus, or wav). */
export const LIVE_VOICE_AUDIO_TYPES = [
  'audio/webm',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
] as const;

export const liveVoiceTranscriptionSchema = z.object({
  /** What was said, as text to put in the chat box (empty when nothing was heard). */
  text: z.string(),
  /** The language heard: `es`, `en` or `pt-BR` when it is one of those, else the provider's code. */
  language: z.string().min(2),
  /** How long the recording was, in seconds. */
  durationSec: z.number().nonnegative(),
});
export type LiveVoiceTranscription = z.infer<typeof liveVoiceTranscriptionSchema>;

/** One figure being spoken: highlight `narrative.figures[figureIndex]` between the two times. */
export const liveVoiceCueSchema = z.object({
  figureIndex: z.number().int().nonnegative(),
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().nonnegative(),
});
export type LiveVoiceCue = z.infer<typeof liveVoiceCueSchema>;

/** The audio: a signed URL to a stored mp3, or the mp3 inline when it is not stored. */
export const liveVoiceAudioSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('url'),
    url: z.string().url(),
    /** When the signed URL stops working (ISO datetime); ask the route again after it. */
    expiresAt: z.string(),
    mimeType: z.literal('audio/mpeg'),
  }),
  z.object({
    kind: z.literal('base64'),
    base64: z.string().min(1),
    mimeType: z.literal('audio/mpeg'),
  }),
]);
export type LiveVoiceAudio = z.infer<typeof liveVoiceAudioSchema>;

export const liveVoiceBriefResponseSchema = z.object({
  brandId: z.string().uuid(),
  locale: liveLocaleSchema,
  /** When the brief read was true, as the home-brief module says. */
  asOf: z.string().nullable(),
  voiceId: z.string().min(1),
  modelId: z.string().min(1),
  audio: liveVoiceAudioSchema,
  durationMs: z.number().int().nonnegative(),
  /** The words spoken: the brief's sentences, markers removed and figures said in full. */
  script: z.string().min(1),
  cues: z.array(liveVoiceCueSchema),
  /** True when this brief was already synthesized (no speech spend this time). */
  cached: z.boolean(),
});
export type LiveVoiceBriefResponse = z.infer<typeof liveVoiceBriefResponseSchema>;
