import { z } from 'zod';

/**
 * Direct-to-storage for Continuum Render. Any Render job may carry these two fields: Render PUTs
 * its output to the signed URL and answers with an upload receipt instead of the bytes, so the
 * file never crosses Cloud Run's 32 MiB answer path or the Backend's memory. Render keeps its own
 * copy of this shape (Continuum-Render/src/outputUpload.ts) because it does not import contracts.
 */
export const renderOutputUploadSchema = z
  .object({
    outputUploadUrl: z.string().url(),
    /**
     * The output's type. A single-file answer must match it when given; a multipart answer
     * uploads its one part of this type and keeps the others.
     */
    outputContentType: z.string().min(1).max(200).optional(),
  })
  .strict();
export type RenderOutputUpload = z.infer<typeof renderOutputUploadSchema>;

/** The answer's content type, or the uploaded part's in a multipart answer. */
export const RENDER_UPLOAD_RECEIPT_TYPE = 'application/vnd.continuum.upload-receipt+json';

export const renderUploadReceiptSchema = z
  .object({
    uploaded: z.literal(true),
    bytes: z.number().int().nonnegative(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    contentType: z.string().min(1),
  })
  .strict();
export type RenderUploadReceipt = z.infer<typeof renderUploadReceiptSchema>;
