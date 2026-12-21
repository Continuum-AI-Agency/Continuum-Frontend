// Google Drive import into the brand knowledge base.
//
// The user picks files in Google's Picker under the non-sensitive `drive.file` scope:
// the app can read exactly the files picked, nothing else in the Drive. The Backend
// fetches each picked file with the user's stored Google Workspace grant, writes the
// bytes into `brand-docs` and hands them to the same ingest pipeline every upload uses.
//
// One file per import call. The browser runs the queue (bounded concurrency, per-file
// progress), so no request holds a connection for the length of a 20-file batch and a
// failed file never takes its neighbours down with it.

import { z } from 'zod';
import { documentCategorySchema } from './category';

/** Most files one Picker session may hand over. The queue runs them a few at a time. */
export const DRIVE_IMPORT_MAX_FILES = 20;

/** Google caps `files.export` output at 10 MB; past it the export call itself fails. */
export const DRIVE_EXPORT_MAX_BYTES = 10 * 1024 * 1024;

/** Mirrors the brand-docs bucket limit (MAX_DOCUMENT_UPLOAD_BYTES in the Backend ingest). */
export const DRIVE_DOWNLOAD_MAX_BYTES = 50 * 1024 * 1024;

/** The scope a Drive import needs, and the only one the browser's Picker token carries. */
export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export type DriveImportStrategy =
  | { kind: 'export'; mimeType: string; extension: string }
  | { kind: 'download' };

/**
 * How each Drive type becomes bytes the ingest pipeline reads. Google-native files have
 * no bytes of their own and are exported; everything else is downloaded as it is.
 *
 * Docs go out as Markdown rather than DOCX: headings and lists survive, the extractor
 * reads it as text with no conversion step, and it is the smallest of the formats, so
 * the 10 MB export cap is the furthest away. Sheets and Slides keep their structure as
 * XLSX and PPTX, which the extractor already reads.
 *
 * The Picker's type filter and the Backend's dispatch both read this one map, so a type
 * can never be pickable and then refused, or accepted and never offered.
 */
export const DRIVE_IMPORT_STRATEGIES: Readonly<Record<string, DriveImportStrategy>> = {
  'application/vnd.google-apps.document': {
    kind: 'export',
    mimeType: 'text/markdown',
    extension: 'md',
  },
  'application/vnd.google-apps.spreadsheet': {
    kind: 'export',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    extension: 'xlsx',
  },
  'application/vnd.google-apps.presentation': {
    kind: 'export',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    extension: 'pptx',
  },
  'application/vnd.google-apps.drawing': { kind: 'export', mimeType: 'image/png', extension: 'png' },
  'application/pdf': { kind: 'download' },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { kind: 'download' },
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': { kind: 'download' },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { kind: 'download' },
  'application/json': { kind: 'download' },
  'text/plain': { kind: 'download' },
  'text/markdown': { kind: 'download' },
  'text/csv': { kind: 'download' },
  'image/png': { kind: 'download' },
  'image/jpeg': { kind: 'download' },
  'image/webp': { kind: 'download' },
  'image/gif': { kind: 'download' },
};

/** Every Drive MIME type the import accepts, in the order the Picker filter lists them. */
export const DRIVE_IMPORT_MIME_TYPES: readonly string[] = Object.keys(DRIVE_IMPORT_STRATEGIES);

export function driveImportStrategy(mimeType: string): DriveImportStrategy | null {
  return DRIVE_IMPORT_STRATEGIES[mimeType] ?? null;
}

export const DRIVE_IMPORT_ROUTE = '/brand-knowledge/drive-imports';
export const DRIVE_PICKER_SESSION_ROUTE = '/brand-knowledge/drive-imports/session';

/** GET DRIVE_PICKER_SESSION_ROUTE — what the browser needs to open the Picker. */
export const drivePickerSessionQuerySchema = z.object({ brand_id: z.string().uuid() }).strict();
export type DrivePickerSessionQuery = z.infer<typeof drivePickerSessionQuerySchema>;

export const drivePickerSessionResponseSchema = z
  .object({
    /** Short-lived Google access token for the Picker. Never carries more than `drive.file`. */
    accessToken: z.string().min(1),
    expiresAt: z.string().datetime(),
    /** Picker API key (browser key, HTTP-referrer restricted). */
    developerKey: z.string().min(1),
    /** Cloud project number of the OAuth client; files picked are granted to this app. */
    appId: z.string().regex(/^\d+$/),
    accountEmail: z.string().email().nullable(),
  })
  .strict();
export type DrivePickerSessionResponse = z.infer<typeof drivePickerSessionResponseSchema>;

export const drivePickedFileSchema = z
  .object({
    id: z.string().min(1).max(200),
    /** Set for files shared by link under Drive's resource-key security update. */
    resourceKey: z.string().min(1).max(200).optional(),
    name: z.string().min(1).max(500),
    mimeType: z.string().min(1).max(200),
  })
  .strict();
export type DrivePickedFile = z.infer<typeof drivePickedFileSchema>;

/** POST DRIVE_IMPORT_ROUTE */
export const driveImportRequestSchema = z
  .object({
    brand_id: z.string().uuid(),
    file: drivePickedFileSchema,
    /** Omit to have the document classified from its name. */
    category: documentCategorySchema.optional(),
  })
  .strict();
export type DriveImportRequest = z.infer<typeof driveImportRequestSchema>;

export const driveImportResultStatusSchema = z.enum([
  /** Bytes stored; extraction and embedding are running. The document row tracks progress. */
  'processing',
  /** Already imported and unchanged in Drive since: nothing was fetched or written. */
  'unchanged',
]);
export type DriveImportResultStatus = z.infer<typeof driveImportResultStatusSchema>;

export const driveImportResultSchema = z
  .object({
    documentId: z.string().uuid(),
    status: driveImportResultStatusSchema,
    category: documentCategorySchema,
    driveFileId: z.string().min(1),
    /** True when this import superseded an earlier copy of the same Drive file. */
    replaced: z.boolean(),
  })
  .strict();
export type DriveImportResult = z.infer<typeof driveImportResultSchema>;

export const driveImportErrorCodeSchema = z.enum([
  /** No Google Workspace connection for this user. */
  'google_drive_not_connected',
  /** Connected, but the grant does not include drive.file (an older Sheets-only consent). */
  'drive_scope_missing',
  /** Google refused the file: not picked through this app, trashed, or download disabled. */
  'file_not_accessible',
  /** A type the ingest pipeline cannot read (a folder, a video, a form…). */
  'unsupported_type',
  /** Larger than the brand-docs limit. */
  'file_too_large',
  /** A Google-native file whose export is past Google's 10 MB cap. */
  'export_too_large',
  /** The caller may not add knowledge to this brand. */
  'brand_forbidden',
  /** Google was unreachable or failed; safe to retry. */
  'drive_upstream_error',
]);
export type DriveImportErrorCode = z.infer<typeof driveImportErrorCodeSchema>;

export const driveImportErrorSchema = z.object({
  error: driveImportErrorCodeSchema,
  /** Plain-language sentence safe to show the user. */
  message: z.string(),
});
export type DriveImportError = z.infer<typeof driveImportErrorSchema>;

/** One imported Drive file as the MCP status read and the documents surface report it. */
export const driveImportRecordSchema = z
  .object({
    documentId: z.string().uuid(),
    driveFileId: z.string().min(1),
    name: z.string(),
    /** brand_documents.status: processing | ready | error. */
    status: z.string(),
    externalUrl: z.string().url().nullable(),
    importedAt: z.string(),
  })
  .strict();
export type DriveImportRecord = z.infer<typeof driveImportRecordSchema>;
