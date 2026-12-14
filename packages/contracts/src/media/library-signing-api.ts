import { z } from 'zod';
import { mediaAssetSchema, mediaKindSchema } from './asset';
import { LIBRARY_SIGN_FAILURES } from './library-signing';

/**
 * The Library's signing routes (LIBRARY_API.sign, stills, playback, derived, timelineDrafts,
 * commentAttachments): each hands back short-lived URLs for rows the caller can read under RLS.
 */

export const librarySignRequestSchema = z.object({
  brandId: z.string().uuid(),
  assetId: z.string().uuid(),
  // Optional exact immutable version. Without it the asset HEAD is signed, which is what a
  // thumbnail wants; a canvas reference pinned to one render output wants the bytes it was
  // created from, which the head moves away from on the next upload.
  versionId: z.string().uuid().optional(),
  /** Save as this file name: a GCS URL carries it inside its signature. */
  download: z.string().min(1).max(255).optional(),
});
export type LibrarySignRequest = z.infer<typeof librarySignRequestSchema>;

/**
 * The head, its poster (a video whose URL expired needs both back to paint again) and its type.
 * An exact version answers `thumbnailUrl: null` and no type: the poster follows the head.
 */
export const librarySignResponseSchema = z.object({
  signedUrl: z.string().min(1),
  thumbnailUrl: z.string().min(1).nullable(),
  mimeType: z.string().nullable().optional(),
});
export type LibrarySignResponse = z.infer<typeof librarySignResponseSchema>;

/** Why storage refused: 404 not_found (a placeholder, not a fault), 403 forbidden, 500 other. */
export const librarySignFailureSchema = z.object({
  error: z.string(),
  reason: z.enum(LIBRARY_SIGN_FAILURES),
});

/** A few fixed sizes, so the reuse memo and Supabase's render cache see few variants. */
export const LIBRARY_STILL_EDGES = [96, 160, 320, 480] as const;
export type LibraryStillEdge = (typeof LIBRARY_STILL_EDGES)[number];

export const libraryStillsRequestSchema = z.object({
  brandId: z.string().uuid(),
  assetIds: z.array(z.string().uuid()).min(1).max(100),
  edge: z.union([z.literal(96), z.literal(160), z.literal(320), z.literal(480)]),
});
export type LibraryStillsRequest = z.infer<typeof libraryStillsRequestSchema>;

/** Every asked id, with its still's URL or null when it has none. */
export const libraryStillsResponseSchema = z.object({
  stills: z.record(z.string(), z.string().nullable()),
});

export const libraryPlaybackQuerySchema = z.object({
  brandId: z.string().uuid(),
  assetId: z.string().uuid(),
  // Omitted plays the head: a grid card scrubs whatever the asset currently is.
  versionId: z.string().uuid().optional(),
});

export const libraryDerivedQuerySchema = z.object({
  brandId: z.string().min(1),
  assetId: z.string().min(1),
});

/** Every asset generated FROM one asset, newest first, signed. */
export const libraryDerivedResponseSchema = z.object({ assets: z.array(mediaAssetSchema) });

export const libraryTimelineDraftQuerySchema = z.object({
  brandId: z.string().uuid(),
  assetId: z.string().uuid(),
});

/** The GET takes `ids` comma-joined. */
export const libraryCommentAttachmentsQuerySchema = z.object({
  brandId: z.string().uuid(),
  ids: z.array(z.string().uuid()).min(1).max(50),
});

/** What a comment thread needs to preview one attachment inline. */
export const libraryCommentAttachmentSchema = z.object({
  assetId: z.string(),
  kind: mediaKindSchema,
  name: z.string(),
  mimeType: z.string().nullable(),
  url: z.string().nullable(),
  thumbnailUrl: z.string().nullable(),
});
export type LibraryCommentAttachment = z.infer<typeof libraryCommentAttachmentSchema>;

export const libraryCommentAttachmentsResponseSchema = z.object({
  attachments: z.array(libraryCommentAttachmentSchema),
});
