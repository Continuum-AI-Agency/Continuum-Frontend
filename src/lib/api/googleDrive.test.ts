import { describe, expect, test } from 'bun:test';
import { ApiError, markFetchFailure } from '@/lib/api/errors';
import { driveFailureOf, needsDriveConsent } from './googleDrive';

describe('driveFailureOf', () => {
  test('reads the Backend code from ApiError.code or the payload', () => {
    expect(driveFailureOf(new ApiError('x', 409, 'google_drive_not_connected'))).toBe(
      'google_drive_not_connected',
    );
    expect(
      driveFailureOf(new ApiError('x', 413, undefined, { error: 'export_too_large', message: 'm' })),
    ).toBe('export_too_large');
    expect(
      driveFailureOf(new ApiError('x', 503, undefined, { error: 'drive_picker_not_configured' })),
    ).toBe('picker_not_configured');
  });

  test('falls back on the status, a dropped connection, then unknown', () => {
    expect(driveFailureOf(new ApiError('x', 429))).toBe('rate_limited');
    expect(driveFailureOf(new ApiError('x', 403, 'BRAND_ACCESS_DENIED'))).toBe('brand_forbidden');
    expect(driveFailureOf(markFetchFailure(new TypeError('Failed to fetch')))).toBe('network');
    expect(driveFailureOf(new Error('boom'))).toBe('unknown');
  });

  test('only a missing connection or scope asks for consent again', () => {
    expect(needsDriveConsent('google_drive_not_connected')).toBe(true);
    expect(needsDriveConsent('drive_scope_missing')).toBe(true);
    expect(needsDriveConsent('file_not_accessible')).toBe(false);
  });
});
