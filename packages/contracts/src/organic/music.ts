import { z } from 'zod';

export const organicMusicUnavailablePolicySchema = z.enum(['block', 'publish_without']);
const accountIdSchema = z.string().trim().min(1).max(200);
export const instagramSongSchema = z.object({
  audioId: z.string().regex(/^\d+$/).max(100),
  title: z.string().trim().min(1).max(500),
  artist: z.string().max(500).nullable(),
});
export const instagramMusicSchema = instagramSongSchema
  .extend({
    accountId: accountIdSchema,
    songVolume: z.number().int().min(1).max(100),
    videoVolume: z.number().int().min(1).max(100),
  })
  .strict();
export type InstagramMusic = z.infer<typeof instagramMusicSchema>;
/** The mix a song starts at, on the web and in chat: under the video's own sound. */
export const INSTAGRAM_MUSIC_DEFAULT_MIX = { songVolume: 35, videoVolume: 100 } as const;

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

/** Instagram's two catalogs: licensed songs, and the original audio of other creators' Reels. */
export const organicAudioTypeSchema = z.enum(['music', 'original_sound']);
export type OrganicAudioType = z.infer<typeof organicAudioTypeSchema>;
export const organicAudioCatalogQuerySchema = organicMusicSettingsQuerySchema.extend({
  accountId: accountIdSchema,
  platform: z.literal('instagram'),
  q: z.string().trim().max(200).optional(),
  /** Absent means licensed music. */
  audioType: organicAudioTypeSchema.optional(),
});
export type OrganicAudioCatalogQuery = z.infer<typeof organicAudioCatalogQuerySchema>;
export const organicAudioCatalogResponseSchema = z.object({
  eligibility: z.object({
    eligible: z.boolean(),
    reason: z.string().nullable(),
    authMode: z.string().optional(),
  }),
  settings: organicMusicSettingsSchema,
  tracks: z.array(
    instagramSongSchema.extend({
      previewUrl: z
        .string()
        .url()
        .max(8192)
        .regex(/^https:\/\//i)
        .nullable(),
    }),
  ),
});
export type OrganicAudioCatalogResponse = z.infer<typeof organicAudioCatalogResponseSchema>;
