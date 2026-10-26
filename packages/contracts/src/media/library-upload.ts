import { z } from 'zod';
import { isSafeHtmlEntry } from './asset-formats';
import { assetIntegrityStateSchema } from './creative-operations';

/** Frozen branch authority, registered atomically with a separately uploaded source. */
export const nativeTemplateUploadVariantSchema = z
  .object({
    schemaVersion: z.literal('hyperframes.upload-variant/1'),
    templateId: z.uuid(),
    variantId: z.uuid(),
    parentRevisionId: z.uuid(),
    sourceAssetId: z.uuid(),
    sourceVersionId: z.uuid(),
    sourceSha256: z.string().regex(/^[a-f0-9]{64}$/),
    sceneSha256: z.string().regex(/^[a-f0-9]{64}$/),
    name: z.string().trim().min(1).max(120),
  })
  .strict();
export type NativeTemplateUploadVariant = z.infer<typeof nativeTemplateUploadVariantSchema>;

/**
 * Contracts for the `library-upload` edge function. A locally selected/dropped
 * image or video is uploaded straight from the browser to the `media-library`
 * bucket via a service-role signed upload URL minted by the edge fn (no bytes
 * proxied through Next/Vercel), then registered as a `source:"upload"` media
 * asset. Mirrors the clip pipeline (`clip.ts`); the edge fn re-validates with a
 * Deno-local `lib.ts` since it cannot import this workspace package.
 */

/** Ask the edge fn to mint a signed upload URL for one image/video file. The
 *  `assetId` it returns becomes the eventual `media.assets` row id, so the path
 *  and the row stay in lockstep. */
export const librarySignUploadRequestSchema = z
  .object({
    brandId: z.string().min(1),
    fileName: z.string().min(1),
    mimeType: z.string().min(1),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();

/** What a sign request returns: feed `path` + `token` to `uploadToSignedUrl`,
 *  then echo `assetId` back on the register call. */
export const libraryUploadTicketSchema = z
  .object({
    bucket: z.string().min(1),
    path: z.string().min(1),
    token: z.string().min(1),
    assetId: z.string().min(1),
  })
  .strict();

/** Register an already-uploaded object as a `source:"upload"` media asset.
 *  Idempotent on (bucket, storage_path). `kind` is derived from `mimeType` by
 *  the edge fn, so it is not part of the request. */
export const registerMediaRequestSchema = z
  .object({
    brandId: z.string().min(1),
    assetId: z.string().min(1),
    bucket: z.string().min(1),
    storagePath: z.string().min(1),
    fileName: z.string().min(1),
    mimeType: z.string().min(1),
    sizeBytes: z.number().int().nonnegative(),
    // sha256 hex of the uploaded bytes, computed in-browser. Seeds the future
    // creative-DNA join against paid_media content hashes. Optional: digest
    // failures must never block an upload.
    checksum: z.string().min(1).optional(),
    integrityState: assetIntegrityStateSchema.default('unknown'),
    // Reserve a separate authored AE upload for this template family.
    templateVariantOf: z.string().uuid().optional(),
    nativeVariant: nativeTemplateUploadVariantSchema.optional(),
    selectedEntry: z
      .string()
      .refine(isSafeHtmlEntry, 'Choose an exact safe HTML archive member')
      .optional(),
  })
  .strict()
  .refine((value) => value.selectedEntry === undefined || /\.zip$/i.test(value.fileName), {
    message: 'Entry selection requires a ZIP source',
  })
  .refine(
    (value) =>
      !value.nativeVariant || (!value.templateVariantOf && /\.(html?|zip)$/i.test(value.fileName)),
    {
      message: 'Native uploaded variants require an HTML/ZIP source and frozen native parent pins',
    },
  );

/** Register success: carries a fresh signed download URL so the caller can show
 *  the asset immediately without a separate sign round-trip. */
export const registerMediaResponseSchema = z
  .object({
    ok: z.literal(true),
    status: z.enum(['ready', 'exists']),
    assetId: z.string(),
    versionId: z.string().uuid(),
    /** Native source ingestion is independently tracked until parse and compile finish. */
    ingestJobId: z.string().uuid().optional(),
    storagePath: z.string(),
    signedUrl: z.string().min(1),
  })
  .strict();

export const registerMediaErrorSchema = z
  .object({
    ok: z.literal(false),
    status: z.literal('error'),
    message: z.string(),
    code: z.string().min(1).max(120).optional(),
    entryChoices: z
      .object({
        entries: z.array(z.string().refine(isSafeHtmlEntry)).max(64),
        truncated: z.boolean(),
        uploadSha256: z.string().regex(/^[a-f0-9]{64}$/),
      })
      .strict()
      .optional(),
  })
  .strict();

export type LibrarySignUploadRequest = z.infer<typeof librarySignUploadRequestSchema>;
export type LibraryUploadTicket = z.infer<typeof libraryUploadTicketSchema>;
export type RegisterMediaRequest = z.infer<typeof registerMediaRequestSchema>;
export type RegisterMediaResponse = z.infer<typeof registerMediaResponseSchema>;
export type RegisterMediaError = z.infer<typeof registerMediaErrorSchema>;
