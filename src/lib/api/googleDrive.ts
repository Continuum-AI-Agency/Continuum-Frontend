import {
  DRIVE_IMPORT_ROUTE,
  DRIVE_PICKER_SESSION_ROUTE,
  type DriveImportErrorCode,
  type DriveImportRequest,
  type DriveImportResult,
  type DrivePickerSessionResponse,
  driveImportErrorCodeSchema,
  driveImportRequestSchema,
  driveImportResultSchema,
  drivePickerSessionResponseSchema,
} from '@continuum/contracts';
import { ApiError, isFetchFailure } from '@/lib/api/errors';
import { http } from '@/lib/api/http';

// The brand-knowledge Google Drive import (App/brand-knowledge/drive/ on the Backend). The
// session hands the browser a short-lived drive.file token for Google's Picker; each picked file
// is then imported by its own call, so the queue owns concurrency and per-file progress.

export function getDrivePickerSession(
  brandId: string,
  signal?: AbortSignal,
): Promise<DrivePickerSessionResponse> {
  const query = new URLSearchParams({ brand_id: brandId });
  return http.request({
    path: `${DRIVE_PICKER_SESSION_ROUTE}?${query.toString()}`,
    method: 'GET',
    schema: drivePickerSessionResponseSchema,
    cache: 'no-store',
    signal,
  });
}

export function importDriveFile(
  request: DriveImportRequest,
  signal?: AbortSignal,
): Promise<DriveImportResult> {
  return http.request({
    path: DRIVE_IMPORT_ROUTE,
    method: 'POST',
    body: driveImportRequestSchema.parse(request),
    schema: driveImportResultSchema,
    cache: 'no-store',
    signal,
  });
}

/** Every way a Drive session or import can fail, as the UI words it. */
export type DriveFailure =
  | DriveImportErrorCode
  | 'picker_not_configured'
  | 'rate_limited'
  | 'popup_blocked'
  | 'consent_not_given'
  | 'network'
  | 'unknown';

export function driveFailureOf(error: unknown): DriveFailure {
  if (error instanceof ApiError) {
    const said =
      error.code ?? (typeof error.payload?.error === 'string' ? error.payload.error : undefined);
    const known = driveImportErrorCodeSchema.safeParse(said);
    if (known.success) return known.data;
    if (said === 'drive_picker_not_configured') return 'picker_not_configured';
    if (error.status === 429) return 'rate_limited';
    if (error.status === 403) return 'brand_forbidden';
    return 'unknown';
  }
  if (isFetchFailure(error)) return 'network';
  return 'unknown';
}

/** Failures a fresh Google consent fixes. */
export function needsDriveConsent(failure: DriveFailure): boolean {
  return failure === 'google_drive_not_connected' || failure === 'drive_scope_missing';
}
