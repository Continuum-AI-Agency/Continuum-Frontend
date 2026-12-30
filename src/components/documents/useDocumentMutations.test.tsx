import { afterEach, expect, mock, test } from 'bun:test';
import { act, cleanup } from '@testing-library/react';
import { renderHook } from '@/i18n/__tests__/render';

type Upload = import('@/lib/documents/uploadBrandDocument').UploadBrandDocumentParams;
let finish: () => void = () => {};
let current: Upload | undefined;
const upload = mock((params: Upload) => {
  current = params;
  return new Promise((resolve, reject) => {
    finish = () => resolve({ documentId: 'doc', storagePath: 'path', document: {}, state: null });
    params.signal?.addEventListener('abort', () => reject(params.signal?.reason), { once: true });
  });
});
mock.module('@/lib/documents/uploadBrandDocument', () => ({ uploadBrandDocument: upload }));
mock.module('@/app/[locale]/(post-auth)/settings/actions', () => ({
  createInlineDocumentUrlAction: mock(),
  createSignedDocumentUrlAction: mock(),
}));
mock.module('@/app/[locale]/onboarding/actions', () => ({
  archiveDocumentAction: mock(),
  deleteDocumentPermanentlyAction: mock(),
  renameDocumentAction: mock(),
  restoreDocumentAction: mock(),
  saveDocumentPermanentlyAction: mock(),
  updateDocumentCategoryAction: mock(),
}));
const { useDocumentMutations } = await import('./useDocumentMutations');

afterEach(() => {
  cleanup();
  upload.mockClear();
  current = undefined;
});

const file = new File(['hello'], 'hello.txt', { type: 'text/plain' });

test('reports acknowledged bytes and cancels before finalization', async () => {
  const { result } = renderHook(() => useDocumentMutations('brand', true));
  let pending: Promise<{ succeeded: number; failed: number }> = Promise.resolve({
    succeeded: 0,
    failed: 0,
  });
  act(() => {
    pending = result.current.uploadFiles([file]);
  });
  const key = result.current.uploads[0].key;
  act(() => current?.onProgress?.({ uploadedBytes: 3, totalBytes: 5, percentage: 60 }));
  expect(result.current.uploads[0]).toMatchObject({
    loadedBytes: 3,
    totalBytes: 5,
    canCancel: true,
  });
  await act(async () => {
    expect(result.current.cancelUpload(key)).toBe(true);
    expect(await pending).toEqual({ succeeded: 0, failed: 0 });
  });
  expect(result.current.uploads).toHaveLength(0);
});

test('does not cancel a metadata write already in flight', async () => {
  const { result } = renderHook(() => useDocumentMutations('brand'));
  let pending: Promise<{ succeeded: number; failed: number }> = Promise.resolve({
    succeeded: 0,
    failed: 0,
  });
  act(() => {
    pending = result.current.uploadFiles([file]);
  });
  const key = result.current.uploads[0].key;
  expect(current?.onProgress).toBeUndefined();
  act(() => current?.onFinalizing?.());
  expect(result.current.uploads[0].canCancel).toBe(false);
  expect(result.current.cancelUpload(key)).toBe(false);
  await act(async () => {
    finish();
    expect(await pending).toEqual({ succeeded: 1, failed: 0 });
  });
});
