import { describe, expect, test } from 'bun:test';
import {
  DRIVE_IMPORT_MIME_TYPES,
  driveImportErrorCodeSchema,
  driveImportRequestSchema,
  driveImportStrategy,
  drivePickerSessionResponseSchema,
} from './drive-import';

// The Backend ingest accepts exactly these (Continuum-Backend ingest.ts INGESTIBLE_DOCUMENT_MIME).
const INGESTIBLE =
  /^(?:text\/|image\/(?:png|jpeg|webp|gif)$|application\/(?:pdf|json|vnd\.openxmlformats-officedocument\.(?:wordprocessingml\.document|presentationml\.presentation|spreadsheetml\.sheet))$)/;

describe('drive import strategies', () => {
  test('every accepted type ends up as bytes the ingest pipeline reads', () => {
    for (const mimeType of DRIVE_IMPORT_MIME_TYPES) {
      const strategy = driveImportStrategy(mimeType);
      expect(strategy).not.toBeNull();
      const stored = strategy?.kind === 'export' ? strategy.mimeType : mimeType;
      expect(INGESTIBLE.test(stored)).toBe(true);
    }
  });

  test('Google-native files are exported, binaries downloaded', () => {
    expect(driveImportStrategy('application/vnd.google-apps.document')).toEqual({
      kind: 'export',
      mimeType: 'text/markdown',
      extension: 'md',
    });
    expect(driveImportStrategy('application/pdf')).toEqual({ kind: 'download' });
  });

  test('folders, forms and video are refused', () => {
    expect(driveImportStrategy('application/vnd.google-apps.folder')).toBeNull();
    expect(driveImportStrategy('application/vnd.google-apps.form')).toBeNull();
    expect(driveImportStrategy('video/mp4')).toBeNull();
  });
});

describe('drive import request', () => {
  const brand = '7b0e4a1c-5d2f-4b8e-9a61-3c2d1e0f9a8b';

  test('accepts a picked file', () => {
    const parsed = driveImportRequestSchema.parse({
      brand_id: brand,
      file: { id: '1AbC', name: 'Brand book', mimeType: 'application/pdf' },
    });
    expect(parsed.file.id).toBe('1AbC');
  });

  test('rejects unknown keys and a non-uuid brand', () => {
    expect(
      driveImportRequestSchema.safeParse({
        brand_id: brand,
        file: { id: '1', name: 'a', mimeType: 'text/plain', url: 'x' },
      }).success,
    ).toBe(false);
    expect(
      driveImportRequestSchema.safeParse({
        brand_id: 'brand',
        file: { id: '1', name: 'a', mimeType: 'text/plain' },
      }).success,
    ).toBe(false);
  });

  test('picker session requires a numeric app id', () => {
    const base = {
      accessToken: 'ya29.x',
      expiresAt: '2026-12-15T10:00:00.000Z',
      developerKey: 'AIza',
      accountEmail: null,
    };
    expect(drivePickerSessionResponseSchema.safeParse({ ...base, appId: '1234567890' }).success).toBe(true);
    expect(drivePickerSessionResponseSchema.safeParse({ ...base, appId: 'my-project' }).success).toBe(false);
  });

  test('error codes are stable', () => {
    expect(driveImportErrorCodeSchema.options).toContain('google_drive_not_connected');
    expect(driveImportErrorCodeSchema.options).toContain('export_too_large');
  });
});
