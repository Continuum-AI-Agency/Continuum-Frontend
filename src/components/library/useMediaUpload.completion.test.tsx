import { expect, mock, test } from 'bun:test';
import { libraryUploadRefusal } from '@continuum/contracts';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { UploadMediaAssetParams } from '@/lib/library/uploadMediaAsset';

const { UploadEntryChoiceError } = await import('@/lib/library/uploadMediaAsset');

const uploaded = {
  assetId: 'asset-aep',
  versionId: 'version-aep',
  storagePath: 'brand-1/asset-aep/project.aep',
  signedUrl: 'https://signed.example/project.aep',
  thumbnailPath: null,
  previewState: 'unsupported' as const,
};
const uploadMediaAsset = mock(async (_params?: UploadMediaAssetParams) => uploaded);

// A partial mock.module deletes every other export for the whole process, so the
// size gate the hook calls before queueing is carried too.
mock.module('@/lib/library/uploadMediaAsset', () => ({
  uploadMediaAsset,
  UploadEntryChoiceError,
  uploadSizeRefusal: (file: File) =>
    libraryUploadRefusal({ fileName: file.name, mimeType: file.type, sizeBytes: file.size }),
}));

const { useMediaUpload } = await import('./useMediaUpload');

const choices = {
  entries: ['first.html', '日本語/second.html'],
  truncated: false,
  uploadSha256: 'a'.repeat(64),
};
function requireChoice() {
  uploadMediaAsset.mockImplementationOnce(async (params) => {
    params?.onResumeState?.({
      ticket: {
        bucket: 'media-source',
        path: 'brand/asset/pages.zip',
        assetId: 'asset',
        token: 'fixture',
      },
      uploadUrl: null,
      uploaded: true,
    });
    throw new UploadEntryChoiceError(choices);
  });
}

test('an awaiting choice retains its completed ticket and resumes the same queue row', async () => {
  requireChoice();
  const hook = renderHook(() => useMediaUpload('brand-1'));
  const file = new File(['project'], 'pages.zip', { type: 'application/zip' });
  await act(async () => {
    await hook.result.current.uploadFiles([file]);
  });
  await waitFor(() => expect(hook.result.current.uploads[0]?.status).toBe('choosing'));
  const id = hook.result.current.uploads[0]!.id;
  await act(async () => hook.result.current.chooseEntry(id, '日本語/second.html'));
  await waitFor(() => expect(hook.result.current.uploads[0]?.status).toBe('done'));
  expect(uploadMediaAsset).toHaveBeenLastCalledWith(
    expect.objectContaining({
      brandId: 'brand-1',
      selectedEntry: '日本語/second.html',
      expectedUploadSha256: choices.uploadSha256,
      resume: expect.objectContaining({ uploaded: true }),
    }),
  );
  hook.unmount();
});

test('canceling or switching brands while awaiting a choice cannot register the old upload', async () => {
  const hook = renderHook(({ brand }) => useMediaUpload(brand), {
    initialProps: { brand: 'brand-1' },
  });
  const file = new File(['project'], 'pages.zip', { type: 'application/zip' });
  requireChoice();
  await act(async () => {
    await hook.result.current.uploadFiles([file]);
  });
  await waitFor(() => expect(hook.result.current.uploads[0]?.status).toBe('choosing'));
  const canceled = hook.result.current.uploads[0]!.id,
    calls = uploadMediaAsset.mock.calls.length;
  await act(async () => hook.result.current.cancelUpload(canceled));
  await act(async () => hook.result.current.chooseEntry(canceled, 'first.html'));
  expect(uploadMediaAsset.mock.calls.length).toBe(calls);
  expect(hook.result.current.uploads).toHaveLength(0);
  requireChoice();
  await act(async () => {
    await hook.result.current.uploadFiles([file]);
  });
  await waitFor(() => expect(hook.result.current.uploads[0]?.status).toBe('choosing'));
  const prior = hook.result.current.uploads[0]!.id,
    before = uploadMediaAsset.mock.calls.length;
  hook.rerender({ brand: 'brand-2' });
  await waitFor(() => expect(hook.result.current.uploads).toHaveLength(0));
  await act(async () => hook.result.current.chooseEntry(prior, 'first.html'));
  expect(uploadMediaAsset.mock.calls.length).toBe(before);
  hook.unmount();
});

test('a completed AEP upload is exposed to the Library so it can show the new template', async () => {
  const onUploaded = mock(() => undefined);
  const { result } = renderHook(() => useMediaUpload('brand-1', { onUploaded }));
  const file = new File(['aep bytes'], 'project.aep', { type: 'application/octet-stream' });

  await act(async () => {
    await result.current.uploadFiles([file]);
  });

  await waitFor(() => expect(onUploaded).toHaveBeenCalledTimes(1));
  expect(onUploaded).toHaveBeenCalledWith({ file, uploaded });
});

test('every dropped file is queued; the ones it cannot take are named with the reason', async () => {
  const { result } = renderHook(() => useMediaUpload('brand-1'));
  const unknown = new File(['mail'], 'thread.msg', { type: '' });
  const font = new File(['font'], 'Brand.otf', { type: 'font/otf' });
  const huge = new File(['x'], 'shoot.mov', { type: 'video/quicktime' });
  Object.defineProperty(huge, 'size', { value: 600 * 1024 * 1024 });

  await act(async () => {
    await result.current.uploadFiles([unknown, font, huge]);
  });

  const byName = new Map(result.current.uploads.map((item) => [item.name, item]));
  expect([...byName.keys()]).toEqual(['thread.msg', 'Brand.otf', 'shoot.mov']);
  expect(byName.get('thread.msg')?.refused).toBeUndefined();
  expect(byName.get('Brand.otf')).toMatchObject({ status: 'error', refused: true });
  expect(byName.get('Brand.otf')?.error).toContain('Brand.otf is a font');
  expect(byName.get('shoot.mov')).toMatchObject({
    status: 'error',
    refused: true,
    error: 'shoot.mov is 600 MB — uploads are capped at 500 MB right now.',
  });
  await waitFor(() =>
    expect(uploadMediaAsset).toHaveBeenCalledWith(expect.objectContaining({ file: unknown })),
  );
});
