// ElevenLabs, bring-your-own-key: the brand's own ElevenLabs API key pays for every
// generation here, never Continuum credits. The key is stored encrypted on the Backend and
// never crosses back to the browser; the browser only ever sees a four-character hint.
//
// Lip sync is the ElevenLabs Image & Video API (POST /v1/flows/video, model creatify-aurora-2):
// one face image + one audio file in, one talking video out. A dialogue is N of those, one per
// turn in spoken order, cut together into one video on the Backend.
import { z } from 'zod';

export const ELEVENLABS_KEY_ROUTE = '/api/ai-studio/elevenlabs/key';
export const ELEVENLABS_VOICES_ROUTE = '/api/ai-studio/elevenlabs/voices';
export const ELEVENLABS_SPEECH_ROUTE = '/api/ai-studio/elevenlabs/speech';
export const ELEVENLABS_LIPSYNC_ROUTE = '/api/ai-studio/elevenlabs/lipsync';
export const ELEVENLABS_LIPSYNC_STATUS_ROUTE = '/api/ai-studio/elevenlabs/lipsync/status';

export const ELEVENLABS_DEFAULT_TTS_MODEL = 'eleven_multilingual_v2';
export const ELEVENLABS_LIPSYNC_MODELS = ['creatify-aurora-2', 'creatify-aurora'] as const;
export const ELEVENLABS_LIPSYNC_RESOLUTIONS = ['480p', '720p', '1080p'] as const;
export const ELEVENLABS_MAX_SPEAKERS = 4;
export const ELEVENLABS_MAX_TURNS = 20;
export const ELEVENLABS_MAX_TTS_CHARS = 5000;

const brandId = z.string().uuid();

export const elevenLabsKeyStatusSchema = z
  .object({
    connected: z.boolean(),
    /** Last four characters of the key, so a person can tell which key is on file. */
    keyHint: z.string().nullable(),
    /** ElevenLabs subscription tier when the key may read it (Image & Video needs Pro+). */
    tier: z.string().nullable(),
    /** True when the caller is the person whose key it is (only they may replace it). */
    ownedByCaller: z.boolean(),
    connectedAt: z.string().nullable(),
  })
  .strict();
export type ElevenLabsKeyStatus = z.infer<typeof elevenLabsKeyStatusSchema>;

export const elevenLabsConnectKeyRequestSchema = z
  .object({
    brandId,
    apiKey: z.string().trim().min(20).max(256),
  })
  .strict();
export type ElevenLabsConnectKeyRequest = z.infer<typeof elevenLabsConnectKeyRequestSchema>;

export const elevenLabsVoiceSchema = z
  .object({
    voiceId: z.string(),
    name: z.string(),
    category: z.string().nullable(),
    previewUrl: z.string().nullable(),
  })
  .strict();
export type ElevenLabsVoice = z.infer<typeof elevenLabsVoiceSchema>;

export const elevenLabsVoicesResponseSchema = z
  .object({ voices: z.array(elevenLabsVoiceSchema) })
  .strict();
export type ElevenLabsVoicesResponse = z.infer<typeof elevenLabsVoicesResponseSchema>;

export const elevenLabsSpeechRequestSchema = z
  .object({
    brandId,
    voiceId: z.string().trim().min(1).max(64),
    text: z.string().trim().min(1).max(ELEVENLABS_MAX_TTS_CHARS),
    modelId: z.string().trim().min(1).max(64).default(ELEVENLABS_DEFAULT_TTS_MODEL),
  })
  .strict();
export type ElevenLabsSpeechRequest = z.input<typeof elevenLabsSpeechRequestSchema>;

/** A stored Library file: the asset id to reuse it, its exact version when registered, and a signed playback URL. */
export const elevenLabsStoredMediaSchema = z
  .object({
    assetId: z.string().nullable(),
    versionId: z.string().uuid().nullable().optional(),
    sha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .nullable()
      .optional(),
    urlTtlSeconds: z.number().int().positive().optional(),
    bucket: z.string(),
    storagePath: z.string(),
    url: z.string(),
    mimeType: z.string(),
  })
  .strict();
export type ElevenLabsStoredMedia = z.infer<typeof elevenLabsStoredMediaSchema>;

export const elevenLabsSpeechResponseSchema = z
  .object({ audio: elevenLabsStoredMediaSchema, characters: z.number().int().nonnegative() })
  .strict();
export type ElevenLabsSpeechResponse = z.infer<typeof elevenLabsSpeechResponseSchema>;

/**
 * A face or an audio file: a Library asset of this brand, a public https URL, or inline bytes.
 * The asset form is preferred — it needs no outbound fetch and cannot point anywhere it should not.
 */
export const elevenLabsMediaInputSchema = z.union([
  z.object({ assetId: z.string().uuid() }).strict(),
  z.object({ url: z.string().url().startsWith('https://') }).strict(),
  /** Bytes the open canvas already holds (an uploaded or freshly generated node). */
  z
    .object({ base64: z.string().min(16).max(36_000_000), mimeType: z.string().min(3).max(100) })
    .strict(),
]);
export type ElevenLabsMediaInput = z.infer<typeof elevenLabsMediaInputSchema>;

export const elevenLabsLipSyncRequestSchema = z
  .object({
    brandId,
    /** Each speaker's face. A one-speaker clip has one entry. */
    speakers: z
      .array(
        z
          .object({ id: z.string().trim().min(1).max(40), image: elevenLabsMediaInputSchema })
          .strict(),
      )
      .min(1)
      .max(ELEVENLABS_MAX_SPEAKERS),
    /** The lines in SPOKEN ORDER; the finished video plays them in exactly this order. */
    turns: z
      .array(
        z
          .object({
            speakerId: z.string().trim().min(1).max(40),
            audio: elevenLabsMediaInputSchema,
          })
          .strict(),
      )
      .min(1)
      .max(ELEVENLABS_MAX_TURNS),
    model: z.enum(ELEVENLABS_LIPSYNC_MODELS).default('creatify-aurora-2'),
    resolution: z.enum(ELEVENLABS_LIPSYNC_RESOLUTIONS).default('720p'),
  })
  .strict()
  .superRefine((value, ctx) => {
    const ids = new Set(value.speakers.map((s) => s.id));
    if (ids.size !== value.speakers.length) {
      ctx.addIssue({ code: 'custom', path: ['speakers'], message: 'Speaker ids must be unique.' });
    }
    value.turns.forEach((turn, index) => {
      if (!ids.has(turn.speakerId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['turns', index, 'speakerId'],
          message: `Turn ${index + 1} names speaker "${turn.speakerId}", which is not in speakers.`,
        });
      }
    });
    if (value.model === 'creatify-aurora' && value.resolution === '1080p') {
      ctx.addIssue({
        code: 'custom',
        path: ['resolution'],
        message: 'creatify-aurora renders at most 720p; use creatify-aurora-2 for 1080p.',
      });
    }
  });
export type ElevenLabsLipSyncRequest = z.input<typeof elevenLabsLipSyncRequestSchema>;

/**
 * A lip-sync job id names the ElevenLabs generations behind it, one per turn, in spoken
 * order. It carries no state of its own: the status read asks ElevenLabs about each one.
 */
export const ELEVENLABS_LIPSYNC_JOB_ID = /^ell_[A-Za-z0-9_-]{1,64}(\.[A-Za-z0-9_-]{1,64}){0,19}$/;

export const elevenLabsLipSyncStartResponseSchema = z
  .object({
    jobId: z.string().regex(ELEVENLABS_LIPSYNC_JOB_ID),
    clips: z.number().int().positive(),
  })
  .strict();
export type ElevenLabsLipSyncStartResponse = z.infer<typeof elevenLabsLipSyncStartResponseSchema>;

export const elevenLabsLipSyncStatusRequestSchema = z
  .object({ brandId, jobId: z.string().regex(ELEVENLABS_LIPSYNC_JOB_ID) })
  .strict();

export const elevenLabsLipSyncStatusResponseSchema = z
  .object({
    jobId: z.string(),
    status: z.enum(['running', 'completed', 'failed']),
    completedClips: z.number().int().nonnegative(),
    totalClips: z.number().int().positive(),
    video: elevenLabsStoredMediaSchema.nullable(),
    error: z.string().nullable(),
  })
  .strict();
export type ElevenLabsLipSyncStatus = z.infer<typeof elevenLabsLipSyncStatusResponseSchema>;

export const encodeElevenLabsLipSyncJobId = (generationIds: readonly string[]): string =>
  `ell_${generationIds.join('.')}`;

export const decodeElevenLabsLipSyncJobId = (jobId: string): string[] | null =>
  ELEVENLABS_LIPSYNC_JOB_ID.test(jobId) ? jobId.slice(4).split('.') : null;
