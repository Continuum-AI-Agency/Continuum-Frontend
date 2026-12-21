import {
  DRIVE_IMPORT_MAX_FILES,
  type DriveImportResult,
  type DrivePickedFile,
  drivePickedFileSchema,
} from '@continuum/contracts';
import { z } from 'zod';
import type { DocumentView } from '@/components/documents/types';
import { ingestPercent } from '@/components/documents/types';
import { type DriveFailure, driveFailureOf } from '@/lib/api/googleDrive';

export type DriveQueueStatus = 'queued' | 'importing' | 'added' | 'updated' | 'unchanged' | 'failed';

export type DriveQueueItem = {
  file: DrivePickedFile;
  status: DriveQueueStatus;
  documentId?: string;
  failure?: DriveFailure;
};

/** Imports in flight at once: enough to hide Drive latency, few enough to stay under the
 *  Backend's 30-per-minute limit for a full 20-file pick. */
export const DRIVE_IMPORT_CONCURRENCY = 3;

// Google's Picker ResponseObject, read at the boundary: only the fields the import needs.
const pickerDocSchema = z.object({
  id: z.string().min(1),
  name: z.string().optional(),
  mimeType: z.string().optional(),
  resourceKey: z.string().optional(),
});
const pickerResponseSchema = z.object({
  action: z.string(),
  docs: z.array(pickerDocSchema).optional(),
});

/** The picked files in the Picker's event detail, de-duplicated and capped. */
export function pickedFilesFromPicker(detail: unknown): DrivePickedFile[] {
  const response = pickerResponseSchema.safeParse(detail);
  if (!response.success || response.data.action !== 'picked') return [];
  const seen = new Set<string>();
  const files: DrivePickedFile[] = [];
  for (const doc of response.data.docs ?? []) {
    if (seen.has(doc.id)) continue;
    seen.add(doc.id);
    const file = drivePickedFileSchema.safeParse({
      id: doc.id,
      name: doc.name?.trim() || doc.id,
      // The Backend re-reads the type from Drive; this is only the label until it answers.
      mimeType: doc.mimeType || 'application/octet-stream',
      ...(doc.resourceKey ? { resourceKey: doc.resourceKey } : {}),
    });
    if (file.success) files.push(file.data);
    if (files.length === DRIVE_IMPORT_MAX_FILES) break;
  }
  return files;
}

export function statusOfResult(result: DriveImportResult): DriveQueueStatus {
  if (result.status === 'unchanged') return 'unchanged';
  return result.replaced ? 'updated' : 'added';
}

/** Whether a finished import created or replaced a document (an unchanged one did neither). */
export const changedDocuments = (items: readonly DriveQueueItem[]): boolean =>
  items.some((item) => item.status === 'added' || item.status === 'updated');

export const isSettled = (status: DriveQueueStatus): boolean =>
  status !== 'queued' && status !== 'importing';

/** Runs every file through `importOne`, `concurrency` at a time; one failure never stops the rest. */
export async function runDriveImports(
  files: readonly DrivePickedFile[],
  importOne: (file: DrivePickedFile) => Promise<DriveImportResult>,
  onUpdate: (index: number, patch: Partial<DriveQueueItem>) => void,
  concurrency = DRIVE_IMPORT_CONCURRENCY,
): Promise<void> {
  let next = 0;
  async function worker(): Promise<void> {
    while (next < files.length) {
      const index = next++;
      const file = files[index];
      if (!file) continue;
      onUpdate(index, { status: 'importing' });
      try {
        const result = await importOne(file);
        onUpdate(index, { status: statusOfResult(result), documentId: result.documentId });
      } catch (error) {
        onUpdate(index, { status: 'failed', failure: driveFailureOf(error) });
      }
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, files.length) }, () => worker());
  await Promise.all(workers);
}

/** The ingested document behind an item, when the caller can see the brand's documents. */
export type DriveDocumentLookup = ReadonlyMap<string, DocumentView>;

const documentOf = (item: DriveQueueItem, documents?: DriveDocumentLookup) =>
  item.documentId ? documents?.get(item.documentId) : undefined;

/** One item's share of the bar: the import call, then (when visible) the document's ingest. */
function itemPercent(item: DriveQueueItem, documents?: DriveDocumentLookup): number {
  if (item.status === 'queued') return 0;
  if (item.status === 'importing') return 5;
  if (item.status === 'failed') return 100;
  const doc = documentOf(item, documents);
  return doc ? ingestPercent(doc) : 100;
}

/** Done means usable or failed: an imported file still being parsed is not done yet. */
function itemDone(item: DriveQueueItem, documents?: DriveDocumentLookup): boolean {
  if (!isSettled(item.status)) return false;
  if (item.status === 'failed') return true;
  const doc = documentOf(item, documents);
  return !doc || doc.status === 'ready' || doc.status === 'error';
}

export function queueProgress(
  items: readonly DriveQueueItem[],
  documents?: DriveDocumentLookup,
): {
  settled: number;
  failed: number;
  total: number;
  percent: number;
} {
  const total = items.length;
  const settled = items.filter((item) => itemDone(item, documents)).length;
  const failed = items.filter((item) => item.status === 'failed').length;
  const sum = items.reduce((acc, item) => acc + itemPercent(item, documents), 0);
  return { settled, failed, total, percent: total === 0 ? 0 : Math.round(sum / total) };
}

export function queueDocument(
  item: DriveQueueItem,
  documents?: DriveDocumentLookup,
): DocumentView | undefined {
  return item.status === 'failed' ? undefined : documentOf(item, documents);
}
