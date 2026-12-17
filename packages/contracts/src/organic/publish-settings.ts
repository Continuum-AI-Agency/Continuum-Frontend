import { z } from 'zod';

/** Brand-level publish settings that change the bytes a platform receives.
 *
 *  stripAiMetadata (brand_profiles.publish_strip_ai_metadata, default false): when on, still
 *  images are re-encoded from their pixels into a new staging copy before publish, dropping
 *  EXIF, XMP, IPTC and C2PA segments. Video is unchanged. Pixel watermarks (SynthID) remain,
 *  and platforms may still label content from other signals. Owner-only. */
export const publishSettingsSchema = z
  .object({
    stripAiMetadata: z.boolean(),
  })
  .strict();
export type PublishSettings = z.infer<typeof publishSettingsSchema>;

export const publishSettingsUpdateSchema = z
  .object({
    brandId: z.string().uuid(),
    stripAiMetadata: z.boolean(),
  })
  .strict();
export type PublishSettingsUpdate = z.infer<typeof publishSettingsUpdateSchema>;
