import type { OnboardingDocument } from './state';

const DOCUMENT_SOURCE_VALUES = new Set<OnboardingDocument['source']>([
  'upload',
  'canva',
  'figma',
  'google-drive',
  'sharepoint',
  'notion',
  'website',
]);

export type BrandDocumentRow = {
  id: string;
  brand_id: string;
  name: string;
  /** The label a person gave it; `name` stays the stored file's name. */
  display_name?: string | null;
  status: string | null;
  error_message: string | null;
  type: string | null;
  source: string | null;
  created_at: string;
  updated_at: string | null;
  size?: number | null;
  storage_path?: string | null;
  external_url?: string | null;
  retention?: string | null;
  expires_at?: string | null;
  archived_at?: string | null;
};

/**
 * PostgREST answers a refused or missed write in the result, never by throwing. Unread, a rename
 * that failed was still written to onboarding state and looked saved until the next load.
 * With `documentId`, a write that reached no row (gone, or not this caller's) fails too.
 */
export function requireDocumentWrite(
  result: { error: { message: string } | null; data?: ReadonlyArray<unknown> | null },
  documentId?: string,
): void {
  if (result.error) {
    throw new Error(`Could not save the document: ${result.error.message}`, {
      cause: result.error,
    });
  }
  if (documentId && !result.data?.length) {
    throw new Error(`Document ${documentId} was not found for this brand`);
  }
}

function normalizeDocumentStatus(status: string | null): OnboardingDocument['status'] {
  if (status === 'ready' || status === 'error') {
    return status;
  }
  return 'processing';
}

function normalizeDocumentSource(
  source: string | null,
  fallback: OnboardingDocument['source'],
): OnboardingDocument['source'] {
  if (source && DOCUMENT_SOURCE_VALUES.has(source as OnboardingDocument['source'])) {
    return source as OnboardingDocument['source'];
  }
  return fallback;
}

function documentsEqual(a: OnboardingDocument, b: OnboardingDocument): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    (a.displayName ?? null) === (b.displayName ?? null) &&
    a.source === b.source &&
    a.createdAt === b.createdAt &&
    a.status === b.status &&
    (a.size ?? null) === (b.size ?? null) &&
    (a.externalUrl ?? null) === (b.externalUrl ?? null) &&
    (a.storagePath ?? null) === (b.storagePath ?? null) &&
    (a.jobId ?? null) === (b.jobId ?? null) &&
    (a.errorMessage ?? null) === (b.errorMessage ?? null) &&
    (a.retention ?? 'permanent') === (b.retention ?? 'permanent') &&
    (a.expiresAt ?? null) === (b.expiresAt ?? null)
  );
}

export function mergeDocumentFromRow(
  existing: OnboardingDocument | undefined,
  row: BrandDocumentRow,
): OnboardingDocument {
  const sourceFallback = existing?.source ?? 'upload';
  const status = normalizeDocumentStatus(row.status);
  const createdAt =
    existing?.createdAt ?? row.created_at ?? row.updated_at ?? new Date().toISOString();

  const label = row.display_name?.trim();
  const merged: OnboardingDocument = {
    id: row.id,
    ...(label ? { displayName: label } : {}),
    name: label
      ? label
      : typeof row.name === 'string' && row.name.trim().length > 0
        ? row.name
        : (existing?.name ?? 'Document'),
    source: normalizeDocumentSource(row.source, sourceFallback),
    createdAt,
    status,
  };

  const size = typeof row.size === 'number' ? row.size : existing?.size;
  if (typeof size === 'number' && Number.isFinite(size) && size >= 0) {
    merged.size = size;
  }

  const externalUrl = row.external_url ?? existing?.externalUrl;
  if (typeof externalUrl === 'string' && externalUrl.length > 0) {
    merged.externalUrl = externalUrl;
  }

  const storagePath = row.storage_path ?? existing?.storagePath;
  if (typeof storagePath === 'string' && storagePath.length > 0) {
    merged.storagePath = storagePath;
  }

  if (row.retention === 'permanent' || row.retention === 'ephemeral') {
    merged.retention = row.retention;
  }

  const expiresAt = row.expires_at ? Date.parse(row.expires_at) : Number.NaN;
  if (!Number.isNaN(expiresAt)) {
    merged.expiresAt = new Date(expiresAt).toISOString();
  }

  if (existing?.jobId) {
    merged.jobId = existing.jobId;
  }

  if (status === 'error') {
    const errorMessage = row.error_message?.trim() || existing?.errorMessage;
    if (errorMessage) {
      merged.errorMessage = errorMessage;
    }
  }

  return merged;
}

/**
 * Rebuild the onboarding document list from brand_documents, the source of truth. Knowledge
 * archives a document by setting archived_at on its row and never touches onboarding state, so
 * an archived row must drop out of the list here or its id keeps being sent as intake evidence.
 */
export function reconcileDocuments(
  documents: OnboardingDocument[],
  rows: BrandDocumentRow[],
): { documents: OnboardingDocument[]; dirty: boolean } {
  const rowsById = new Map(rows.map((row) => [row.id, row]));
  const next: OnboardingDocument[] = [];
  let dirty = false;

  for (const document of documents) {
    const row = rowsById.get(document.id);
    if (!row) {
      next.push(document);
      continue;
    }
    rowsById.delete(document.id);
    if (row.archived_at) {
      dirty = true;
      continue;
    }
    const merged = mergeDocumentFromRow(document, row);
    if (!documentsEqual(document, merged)) dirty = true;
    next.push(merged);
  }

  for (const row of rowsById.values()) {
    if (row.archived_at) continue;
    next.push(mergeDocumentFromRow(undefined, row));
    dirty = true;
  }

  return { documents: next, dirty };
}

/** The fields that decide whether onboarding may continue, what the analysis reads, and the row's badge. */
const LIVE_FIELDS = [
  'status',
  'progressStep',
  'archivedAt',
  'expiresAt',
  'retention',
  'version',
  'errorMessage',
] as const;

/**
 * The wizard's copy of its documents, brought up to what the document list last heard.
 *
 * An upload saves the document as `processing` and only Realtime says when it is ready, so
 * without this the copy that holds Continue stays `processing` until the next server load.
 * A changed document takes the live one whole: the list re-seeds from this copy, and a copy
 * with a fresh status but a stale `progressStep` would show a ready file as still uploading.
 * Returns `documents` itself when nothing changed, so a caller can skip the re-render.
 */
export function adoptLiveDocuments(
  documents: OnboardingDocument[],
  live: OnboardingDocument[],
): OnboardingDocument[] {
  const liveById = new Map(live.map((doc) => [doc.id, doc]));
  let changed = false;
  const next = documents.map((doc) => {
    const current = liveById.get(doc.id);
    if (!current || LIVE_FIELDS.every((field) => doc[field] === current[field])) return doc;
    changed = true;
    return { ...doc, ...current };
  });
  return changed ? next : documents;
}
