import { describe, expect, test } from 'bun:test';
import type { DriveImportResult, DrivePickedFile } from '@continuum/contracts';
import type { DocumentView } from '@/components/documents/types';
import { ApiError } from '@/lib/api/errors';
import {
  changedDocuments,
  type DriveQueueItem,
  pickedFilesFromPicker,
  queueProgress,
  runDriveImports,
  statusOfResult,
} from './driveImportQueue';

const file = (id: string): DrivePickedFile => ({ id, name: `${id}.pdf`, mimeType: 'application/pdf' });
const result = (patch: Partial<DriveImportResult> = {}): DriveImportResult => ({
  documentId: '7b0e4a1c-5d2f-4b8e-9a61-3c2d1e0f9a8b',
  status: 'processing',
  category: 'misc',
  driveFileId: 'f',
  replaced: false,
  ...patch,
});

describe('pickedFilesFromPicker', () => {
  test('reads picked docs, keeps resource keys, drops duplicates and cancels', () => {
    const files = pickedFilesFromPicker({
      action: 'picked',
      docs: [
        { id: 'a', name: 'Brief', mimeType: 'application/vnd.google-apps.document', url: 'x' },
        { id: 'a', name: 'Brief again', mimeType: 'application/pdf' },
        { id: 'b', name: '  ', resourceKey: 'rk-1' },
      ],
    });
    expect(files).toEqual([
      { id: 'a', name: 'Brief', mimeType: 'application/vnd.google-apps.document' },
      { id: 'b', name: 'b', mimeType: 'application/octet-stream', resourceKey: 'rk-1' },
    ]);
    expect(pickedFilesFromPicker({ action: 'cancel' })).toEqual([]);
    expect(pickedFilesFromPicker('nonsense')).toEqual([]);
  });

  test('caps a pick at 20 files', () => {
    const docs = Array.from({ length: 25 }, (_, index) => ({ id: `f${index}`, name: 'x' }));
    expect(pickedFilesFromPicker({ action: 'picked', docs })).toHaveLength(20);
  });
});

describe('runDriveImports', () => {
  test('never runs more than the concurrency limit at once, and one failure spares the rest', async () => {
    const files = ['a', 'b', 'c', 'd', 'e'].map(file);
    const items: DriveQueueItem[] = files.map((f) => ({ file: f, status: 'queued' }));
    let inFlight = 0;
    let peak = 0;
    await runDriveImports(
      files,
      async (f) => {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 5));
        inFlight -= 1;
        if (f.id === 'b') throw new ApiError('too big', 413, 'file_too_large');
        if (f.id === 'c') return result({ status: 'unchanged' });
        if (f.id === 'd') return result({ replaced: true });
        return result();
      },
      (index, patch) => {
        const current = items[index];
        if (current) items[index] = { ...current, ...patch };
      },
      2,
    );
    expect(peak).toBe(2);
    expect(items.map((item) => item.status)).toEqual([
      'added',
      'failed',
      'unchanged',
      'updated',
      'added',
    ]);
    expect(items[1]?.failure).toBe('file_too_large');
    expect(queueProgress(items)).toEqual({ settled: 5, failed: 1, total: 5, percent: 100 });
  });

  test('reports nothing for an empty pick', async () => {
    let calls = 0;
    await runDriveImports([], async () => {
      calls += 1;
      return result();
    }, () => {});
    expect(calls).toBe(0);
    expect(queueProgress([]).percent).toBe(0);
  });
});

test('statusOfResult tells a new document from an update and an unchanged file', () => {
  expect(statusOfResult(result())).toBe('added');
  expect(statusOfResult(result({ replaced: true }))).toBe('updated');
  expect(statusOfResult(result({ status: 'unchanged', replaced: true }))).toBe('unchanged');
});

describe('queueProgress with the documents in view', () => {
  const doc = (id: string, patch: Partial<DocumentView>): DocumentView => ({
    id,
    name: id,
    source: 'google-drive',
    createdAt: '2026-12-15T00:00:00.000Z',
    status: 'processing',
    ...patch,
  });

  test('an imported file still being parsed is not done, and its parse moves the bar', () => {
    const items: DriveQueueItem[] = [
      { file: file('a'), status: 'added', documentId: 'doc-a' },
      { file: file('b'), status: 'unchanged', documentId: 'doc-b' },
      { file: file('c'), status: 'failed', failure: 'unsupported_type' },
    ];
    const parsing = new Map([
      ['doc-a', doc('doc-a', { progressStep: 'extracting', progressPercent: 80 })],
      ['doc-b', doc('doc-b', { status: 'ready', progressStep: 'ready' })],
    ]);
    expect(queueProgress(items, parsing)).toEqual({ settled: 2, failed: 1, total: 3, percent: 83 });

    const ready = new Map(parsing);
    ready.set('doc-a', doc('doc-a', { status: 'ready', progressStep: 'ready' }));
    expect(queueProgress(items, ready)).toMatchObject({ settled: 3, percent: 100 });
  });

  test('without documents it counts the import calls alone, as before', () => {
    const items: DriveQueueItem[] = [
      { file: file('a'), status: 'added', documentId: 'doc-a' },
      { file: file('b'), status: 'importing' },
    ];
    expect(queueProgress(items)).toEqual({ settled: 1, failed: 0, total: 2, percent: 53 });
  });
});

describe('changedDocuments', () => {
  const file = { id: 'f', name: 'Brand book.pdf', mimeType: 'application/pdf' };
  const item = (status: DriveQueueItem['status']): DriveQueueItem => ({ file, status });

  test('is true once an import added or replaced a document, which onboarding must reload for', () => {
    expect(changedDocuments([item('unchanged'), item('added')])).toBe(true);
    expect(changedDocuments([item('updated')])).toBe(true);
  });

  test('is false when every file was unchanged or failed', () => {
    expect(changedDocuments([item('unchanged'), item('failed')])).toBe(false);
    expect(changedDocuments([])).toBe(false);
  });
});
