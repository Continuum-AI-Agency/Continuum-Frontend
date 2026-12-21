import type { DriveFailure } from '@/lib/api/googleDrive';
import type { DriveQueueStatus } from './driveImportQueue';

// Message keys (messages/common) for every queue state and failure, so each one has copy.

export const DRIVE_STATUS_KEYS = {
  queued: 'driveImportStatusQueued',
  importing: 'driveImportStatusImporting',
  added: 'driveImportStatusAdded',
  updated: 'driveImportStatusUpdated',
  unchanged: 'driveImportStatusUnchanged',
  failed: 'driveImportStatusFailed',
} as const satisfies Record<DriveQueueStatus, string>;

export const DRIVE_STATUS_BADGES = {
  queued: 'muted',
  importing: 'secondary',
  added: 'success',
  updated: 'success',
  unchanged: 'muted',
  failed: 'destructive',
} as const satisfies Record<DriveQueueStatus, string>;

export const DRIVE_FAILURE_KEYS = {
  google_drive_not_connected: 'driveImportErrorNotConnected',
  drive_scope_missing: 'driveImportErrorScopeMissing',
  file_not_accessible: 'driveImportErrorNotAccessible',
  unsupported_type: 'driveImportErrorUnsupported',
  file_too_large: 'driveImportErrorTooLarge',
  export_too_large: 'driveImportErrorExportTooLarge',
  brand_forbidden: 'driveImportErrorForbidden',
  drive_upstream_error: 'driveImportErrorUpstream',
  picker_not_configured: 'driveImportErrorNotConfigured',
  rate_limited: 'driveImportErrorRateLimited',
  popup_blocked: 'driveImportErrorPopupBlocked',
  consent_not_given: 'driveImportErrorConsent',
  network: 'driveImportErrorNetwork',
  unknown: 'driveImportErrorUnknown',
} as const satisfies Record<DriveFailure, string>;
