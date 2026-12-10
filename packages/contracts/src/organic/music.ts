import { z } from 'zod';

export const organicMusicPlatformSchema = z.enum(['instagram', 'tiktok']);
export const organicMusicProviderSchema = z.enum(['instagram', 'tiktok_cml']);
export const organicMusicUnavailablePolicySchema = z.enum(['block', 'publish_without']);
const audioIdSchema = z.string().regex(/^\d+$/).max(100);
const accountIdSchema = z.string().min(1).max(200);
const httpUrlSchema = z
  .string()
  .url()
  .max(8192)
  .refine(
    (value) => ['http:', 'https:'].includes(new URL(value).protocol),
    'A web URL is required',
  );

export const organicAudioTrackSchema = z
  .object({
    provider: organicMusicProviderSchema,
    audioId: audioIdSchema,
    title: z.string().min(1).max(500),
    artist: z.string().max(500).nullable(),
    coverUrl: httpUrlSchema.nullable(),
    durationMs: z.number().int().nonnegative().nullable(),
    previewUrl: httpUrlSchema.nullable(),
    catalogId: z.string().min(1).max(100).optional(),
    adsEligible: z.boolean().nullable().optional(),
  })
  .strict();
export type OrganicAudioTrack = z.infer<typeof organicAudioTrackSchema>;

export const organicAudioSelectionSchema = organicAudioTrackSchema
  .extend({
    accountId: accountIdSchema,
    songVolume: z.number().int().min(0).max(100),
    videoVolume: z.number().int().min(0).max(100),
    unavailablePolicy: organicMusicUnavailablePolicySchema,
    songStartMs: z.number().int().nonnegative().optional(),
    songEndMs: z.number().int().positive().optional(),
    selectedBy: z.string().uuid().optional(),
    selectedAt: z.string().datetime({ offset: true }).optional(),
  })
  .superRefine((audio, context) => {
    if (audio.provider === 'instagram') {
      if (audio.songVolume < 1 || audio.videoVolume < 1)
        context.addIssue({
          code: 'custom',
          message: 'Instagram music levels must be between 1 and 100',
          path: ['songVolume'],
        });
      if (audio.songStartMs !== undefined || audio.songEndMs !== undefined)
        context.addIssue({
          code: 'custom',
          message: 'Track offsets are only supported for TikTok CML',
          path: ['songStartMs'],
        });
    } else if (!audio.catalogId) {
      context.addIssue({
        code: 'custom',
        message: 'A TikTok CML selection must preserve its catalog ID',
        path: ['catalogId'],
      });
    }
    if (audio.songEndMs !== undefined && audio.songEndMs <= (audio.songStartMs ?? 0))
      context.addIssue({
        code: 'custom',
        message: 'The track end must be after its start',
        path: ['songEndMs'],
      });
    if (
      audio.durationMs !== null &&
      audio.songStartMs !== undefined &&
      audio.songStartMs >= audio.durationMs
    )
      context.addIssue({
        code: 'custom',
        message: 'The track start must be before its duration',
        path: ['songStartMs'],
      });
    if (
      audio.durationMs !== null &&
      audio.songEndMs !== undefined &&
      audio.songEndMs > audio.durationMs
    )
      context.addIssue({
        code: 'custom',
        message: 'The selected segment exceeds the track duration',
        path: ['songEndMs'],
      });
  });
export type OrganicAudioSelection = z.infer<typeof organicAudioSelectionSchema>;

/** Only the effective publish choice invalidates approval; refreshed artwork does not. */
export function organicAudioIntent(audio: OrganicAudioSelection | null | undefined): string {
  return JSON.stringify(
    audio
      ? [
          audio.provider,
          audio.audioId,
          audio.accountId,
          audio.songVolume,
          audio.videoVolume,
          audio.songStartMs ?? null,
          audio.songEndMs ?? null,
          audio.unavailablePolicy,
        ]
      : null,
  );
}

export const organicMusicSettingsSchema = z
  .object({
    enabled: z.boolean(),
    unavailablePolicy: organicMusicUnavailablePolicySchema,
  })
  .strict();
export type OrganicMusicSettings = z.infer<typeof organicMusicSettingsSchema>;
export const organicMusicSettingsQuerySchema = z.object({ brandId: z.string().uuid() }).strict();
export const organicMusicSettingsPatchSchema = organicMusicSettingsSchema
  .partial()
  .extend({
    brandId: z.string().uuid(),
  })
  .strict()
  .refine(
    (patch) => patch.enabled !== undefined || patch.unavailablePolicy !== undefined,
    'Choose at least one setting to update',
  );

export const organicAudioCatalogQuerySchema = z
  .object({
    brandId: z.string().uuid(),
    accountId: accountIdSchema,
    platform: organicMusicPlatformSchema,
    q: z.string().trim().max(200).optional(),
    countryCode: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional(),
    genre: z
      .string()
      .regex(/^[A-Z_]+$/)
      .max(50)
      .optional(),
    dateRange: z.enum(['1DAY', '7DAY', '30DAY', '90DAY']).optional(),
  })
  .strict();
export type OrganicAudioCatalogQuery = z.infer<typeof organicAudioCatalogQuerySchema>;
export const organicAudioEligibilitySchema = z
  .object({
    eligible: z.boolean(),
    reason: z.string().nullable(),
    authMode: z.string().optional(),
  })
  .strict();
export const organicAudioCatalogResponseSchema = z
  .object({
    tracks: z.array(organicAudioTrackSchema),
    eligibility: organicAudioEligibilitySchema,
    settings: organicMusicSettingsSchema,
    filterMode: z.enum(['search', 'trending_filter']),
    countryCode: z.string().optional(),
  })
  .strict();
export type OrganicAudioCatalogResponse = z.infer<typeof organicAudioCatalogResponseSchema>;

export const organicAudioAuditSchema = z
  .object({
    requested: organicAudioSelectionSchema,
    sent: organicAudioSelectionSchema.nullable(),
    availability: z.enum(['available', 'unavailable', 'unknown']),
    outcome: z.enum(['attached', 'published_without', 'blocked']),
    readback: z
      .object({
        status: z.enum(['pending', 'category_verified', 'failed', 'not_supported']),
        mediaAudioType: z.string().optional(),
        errorCode: z.string().optional(),
      })
      .strict(),
    providerIds: z
      .object({
        containerId: z.string().optional(),
        mediaId: z.string().optional(),
        publishId: z.string().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type OrganicAudioAudit = z.infer<typeof organicAudioAuditSchema>;
