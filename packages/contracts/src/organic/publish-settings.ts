import { z } from 'zod';

/**
 * The single release switch for "strip AI metadata on publish". While false:
 *  - Settings does not render the toggle;
 *  - PUT PUBLISH_SETTINGS_ROUTE refuses with 409;
 *  - the publish path ignores brand_profiles.publish_strip_ai_metadata, so a value written
 *    any other way (a direct PostgREST write, an ops repair) changes nothing that is posted.
 * It flips to true only on the owner's RECORDED legal sign-off (EU AI Act Art. 50 marking and
 * disclosure duties; docs/provenance/2026-12-17-measurement.md), in a reviewed code change,
 * and is deleted along with its three checks in that same change. Never an env var.
 */
export const PUBLISH_PROVENANCE_RELEASED: boolean = false;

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

/** GET ?brandId= reads, PUT (publishSettingsUpdateSchema) changes. Owner-only change, audited. */
export const PUBLISH_SETTINGS_ROUTE = '/api/brand/publish-settings';

export const publishSettingsResponseSchema = publishSettingsSchema
  .extend({
    /** Whether the caller may change it: the brand owner, once PUBLISH_PROVENANCE_RELEASED. */
    canChange: z.boolean(),
  })
  .strict();
export type PublishSettingsResponse = z.infer<typeof publishSettingsResponseSchema>;
