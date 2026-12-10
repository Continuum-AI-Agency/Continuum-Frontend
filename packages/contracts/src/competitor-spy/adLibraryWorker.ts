// Wire contract between Continuum-Backend (competitor-ad-spy/meta/adLibraryLane.ts)
// and the Continuum-AdLibrary Cloud Run worker, which reads the PUBLIC Meta Ad
// Library UI logged out. It exists because the ads_archive Graph API only returns
// commercial ads that reached the EU, so the Americas need the UI lane.
//
// The worker is batched: one boot serves up to AD_LIBRARY_MAX_TARGETS Pages in
// sequence, which is how a weekly sweep across every client stays a handful of
// cold starts instead of one per Page.

import { z } from 'zod';

export const AD_LIBRARY_MAX_TARGETS = 10;
export const AD_LIBRARY_MAX_ADS_PER_PAGE = 200;

const isoCountrySchema = z.string().regex(/^[A-Z]{2}$/, 'ISO-3166 alpha-2, uppercase');
const pageIdSchema = z.string().regex(/^\d+$/, 'numeric Meta Page id');

export const adLibraryTargetSchema = z
  .object({
    pageId: pageIdSchema,
    country: isoCountrySchema,
    limit: z.number().int().min(1).max(AD_LIBRARY_MAX_ADS_PER_PAGE),
  })
  .strict();
export type AdLibraryTarget = z.infer<typeof adLibraryTargetSchema>;

export const adLibraryAdsRequestSchema = z
  .object({ targets: z.array(adLibraryTargetSchema).min(1).max(AD_LIBRARY_MAX_TARGETS) })
  .strict();
export type AdLibraryAdsRequest = z.infer<typeof adLibraryAdsRequestSchema>;

export const workerAdSchema = z.object({
  adArchiveId: z.string().min(1),
  pageId: z.string().nullable(),
  pageName: z.string().nullable(),
  isActive: z.boolean(),
  startDate: z.iso.datetime().nullable(),
  endDate: z.iso.datetime().nullable(),
  /** Lowercase, the casing Graph's `publisher_platforms` uses (facebook, instagram, …). */
  platforms: z.array(z.string()),
  body: z.string().nullable(),
  title: z.string().nullable(),
  caption: z.string().nullable(),
  cta: z.string().nullable(),
  linkUrl: z.string().nullable(),
  imageUrls: z.array(z.string().url()),
  videoUrls: z.array(z.string().url()),
});
export type WorkerAd = z.infer<typeof workerAdSchema>;

/**
 * Why a target produced no ads. `no_ads` is reserved for the Library itself answering
 * "this Page runs nothing here"; anything we could not read is `parse_failed`, so an
 * empty result is never silently mistaken for an inactive competitor.
 */
export const adLibraryErrorCodeSchema = z.enum([
  'login_wall',
  'no_ads',
  'timeout',
  'parse_failed',
  'blocked',
]);
export type AdLibraryErrorCode = z.infer<typeof adLibraryErrorCodeSchema>;

export const adLibraryTargetErrorSchema = z.object({
  code: adLibraryErrorCodeSchema,
  message: z.string(),
});
export type AdLibraryTargetError = z.infer<typeof adLibraryTargetErrorSchema>;

export const adLibraryTargetResultSchema = z.object({
  pageId: pageIdSchema,
  country: isoCountrySchema,
  status: z.enum(['ok', 'error']),
  error: adLibraryTargetErrorSchema.optional(),
  ads: z.array(workerAdSchema),
});
export type AdLibraryTargetResult = z.infer<typeof adLibraryTargetResultSchema>;

export const adLibraryAdsResponseSchema = z.object({
  results: z.array(adLibraryTargetResultSchema),
});
export type AdLibraryAdsResponse = z.infer<typeof adLibraryAdsResponseSchema>;

/**
 * One NDJSON line of /v1/ads/stream (same request as /v1/ads). A Page with more than one
 * page of ads first sends its first page (~30 ads, ~1.5 s) so the caller can store them
 * while the rest is read; every Page then sends its full result, first-page ads included.
 */
export const adLibraryAdsStreamLineSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('first_page'),
    pageId: pageIdSchema,
    country: isoCountrySchema,
    ads: z.array(workerAdSchema),
  }),
  z.object({ type: z.literal('result'), result: adLibraryTargetResultSchema }),
]);
export type AdLibraryAdsStreamLine = z.infer<typeof adLibraryAdsStreamLineSchema>;

export const adLibraryPagesRequestSchema = z
  .object({
    query: z.string().trim().min(1).max(120),
    country: isoCountrySchema,
  })
  .strict();
export type AdLibraryPagesRequest = z.infer<typeof adLibraryPagesRequestSchema>;

export const adLibraryPageCandidateSchema = z.object({
  pageId: pageIdSchema,
  pageName: z.string(),
  igUsername: z.string().nullable().optional(),
  verified: z.boolean().optional(),
  likes: z.number().int().nonnegative().nullable().optional(),
});
export type AdLibraryPageCandidate = z.infer<typeof adLibraryPageCandidateSchema>;

export const adLibraryPagesResponseSchema = z.object({
  candidates: z.array(adLibraryPageCandidateSchema),
});
export type AdLibraryPagesResponse = z.infer<typeof adLibraryPagesResponseSchema>;
