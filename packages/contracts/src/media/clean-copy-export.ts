import { z } from 'zod';

export const CLEAN_COPY_EXPORT_ROUTE = '/api/media/clean-copy/export';

export const cleanCopyMimeSchema = z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
export type CleanCopyMime = z.infer<typeof cleanCopyMimeSchema>;

/** A Library image re-encoded from its decoded pixels, without EXIF, XMP, IPTC or C2PA (JUMBF)
 *  segments. Opt-in: the default download keeps the original bytes and their provenance. The
 *  stored original is never changed and no Library version is created. Images only. */
export const cleanCopyExportRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    assetId: z.string().uuid(),
    versionId: z.string().uuid().optional(),
  })
  .strict();
export type CleanCopyExportRequest = z.infer<typeof cleanCopyExportRequestSchema>;

export const cleanCopyExportResponseSchema = z
  .object({
    assetId: z.string().uuid(),
    versionId: z.string().uuid(),
    fileName: z.string(),
    mimeType: cleanCopyMimeSchema,
    signedUrl: z.string().url(),
  })
  .strict();
export type CleanCopyExportResponse = z.infer<typeof cleanCopyExportResponseSchema>;
