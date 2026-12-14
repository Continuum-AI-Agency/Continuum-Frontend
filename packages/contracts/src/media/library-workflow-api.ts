import { z } from 'zod';
import { paidMetricWindowSchema } from '../creative-strategy/paid';
import { assetPerformanceSchema, assetUsageSchema } from './deployments';

/**
 * Inputs and answers of the Library's review, ping, performance, poster and version routes
 * (LIBRARY_API): the Backend validates the query with these, the Frontend parses the answer.
 */

const assetQuery = z.object({
  brandId: z.string().uuid(),
  assetId: z.string().uuid(),
});

export const libraryReviewEventsQuerySchema = assetQuery;
export type LibraryReviewEventsQuery = z.infer<typeof libraryReviewEventsQuerySchema>;

export const libraryReviewLabelsQuerySchema = z.object({
  brandId: z.string().uuid(),
  // Older clients validate a strict envelope, so the stored states' provenance is opt-in.
  includeOrigins: z.literal('1').optional(),
});
export type LibraryReviewLabelsQuery = z.infer<typeof libraryReviewLabelsQuerySchema>;

/** The approval audit: brand-wide by default, narrowed to one collection or one asset. */
export const libraryApprovalReportQuerySchema = z.object({
  brandId: z.string().uuid(),
  collectionId: z.string().uuid().optional(),
  assetId: z.string().uuid().optional(),
});
export type LibraryApprovalReportQuery = z.infer<typeof libraryApprovalReportQuerySchema>;

export const libraryPingTargetsQuerySchema = z.object({ brandId: z.string().uuid() });

/** The brand members a review ping or an @mention can address. */
export const libraryPingTargetSchema = z.object({
  id: z.string(),
  email: z.string().nullable(),
  role: z.string(),
});
export type LibraryPingTarget = z.infer<typeof libraryPingTargetSchema>;

export const libraryPingTargetsResponseSchema = z.object({
  members: z.array(libraryPingTargetSchema),
});
export type LibraryPingTargetsResponse = z.infer<typeof libraryPingTargetsResponseSchema>;

export const libraryAssetPerformanceQuerySchema = assetQuery.extend({
  window: paidMetricWindowSchema.default('d30'),
});
export type LibraryAssetPerformanceQuery = z.infer<typeof libraryAssetPerformanceQuerySchema>;

/** The Creative DNA read: where a creative ran, what it earned, which version ran where. */
export const libraryAssetPerformanceResponseSchema = z.object({
  performance: assetPerformanceSchema,
  usage: assetUsageSchema,
});
export type LibraryAssetPerformanceResponse = z.infer<typeof libraryAssetPerformanceResponseSchema>;

/**
 * The text fields of a video poster upload (multipart, beside the `poster` file). The source
 * metadata is best effort: a blank or unreadable value is dropped, never a reason to refuse.
 */
const optionalDimension = z.coerce.number().int().positive().optional().catch(undefined);
const optionalDuration = z.coerce.number().int().nonnegative().optional().catch(undefined);

export const libraryPosterFieldsSchema = assetQuery.extend({
  sourceWidth: optionalDimension,
  sourceHeight: optionalDimension,
  durationMs: optionalDuration,
});
export type LibraryPosterFields = z.infer<typeof libraryPosterFieldsSchema>;

export const libraryPosterResponseSchema = z.object({
  assetId: z.string(),
  bucket: z.string(),
  thumbnailPath: z.string(),
});
export type LibraryPosterResponse = z.infer<typeof libraryPosterResponseSchema>;

export const libraryVersionsQuerySchema = assetQuery;
export type LibraryVersionsQuery = z.infer<typeof libraryVersionsQuerySchema>;
