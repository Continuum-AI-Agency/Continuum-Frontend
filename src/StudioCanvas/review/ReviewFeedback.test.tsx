import { afterEach, expect, it, mock } from 'bun:test';
import {
  canvasLibraryAssetContextSchema,
  canvasLibraryVersionContextSchema,
} from '@continuum/contracts';
import type { ComponentProps } from 'react';
import { installPickerDomGlobals } from '@/components/automations/workspace/pickers/pickerTestHarness';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import type { ImageAnnotationLayer } from '@/components/library/detail/ImageAnnotationLayer';
import type { VideoAnnotationPlayer } from '@/components/library/detail/VideoAnnotationPlayer';
import { ToastProvider } from '@/components/ui/ToastProvider';

installPickerDomGlobals();
const annotation = { kind: 'point', x: 0.25, y: 0.6 } as const;
const post = mock(async (input: unknown) => input);
const assetId = crypto.randomUUID();
const versionId = crypto.randomUUID();
const nextId = crypto.randomUUID();
const brandId = crypto.randomUUID();
const request = mock(async () => ({ versionId }));
const ping = mock(async () => ({ notified: 1, emailed: 0 }));
let latest = versionId;
mock.module('@/components/library/detail/useAssetComments', () => ({
  useAssetComments: () => ({
    comments: [
      { id: 'old', versionId, body: 'Old', annotation },
      { id: 'new', versionId: nextId, body: 'New', annotation },
    ].map((c) => ({
      ...c,
      createdAt: '2026-02-01T00:00:00Z',
      parentCommentId: null,
      resolvedAt: null,
    })),
    postComment: post,
    pendingIds: new Set(),
  }),
}));
mock.module('@/components/library/detail/ImageAnnotationLayer', () => ({
  ImageAnnotationLayer: ({
    pins,
    onPostAnnotated,
  }: ComponentProps<typeof ImageAnnotationLayer>) => (
    <button
      type="button"
      onClick={() =>
        onPostAnnotated('pin', annotation, { visibility: 'internal', attachments: [] })
      }
    >
      {pins.map((p) => p.id).join(',')}
    </button>
  ),
}));
mock.module('@/components/library/detail/VideoAnnotationPlayer', () => ({
  VideoAnnotationPlayer: ({ onPostAtTime }: ComponentProps<typeof VideoAnnotationPlayer>) => (
    <button
      type="button"
      onClick={() =>
        onPostAtTime({
          body: 'frame',
          timeMs: 2000,
          endMs: null,
          box: null,
          annotation: { kind: 'time', timeMs: 2000 },
          extras: { visibility: 'internal', attachments: [] },
        })
      }
    >
      Frame
    </button>
  ),
}));
mock.module('@/components/library/detail/ReviewStatusControl', () => ({
  ReviewStatusControl: ({ version }: { version: { id: string } }) => <span>{version.id}</span>,
}));
mock.module('@/components/library/detail/CommentThreads', () => ({ CommentThreads: () => null }));
mock.module('@/components/library/detail/CommentComposer', () => ({ CommentComposer: () => null }));
mock.module('@/lib/supabase/client', () => ({ createSupabaseBrowserClient: () => ({}) }));
mock.module('@/components/ui/checkbox', () => ({
  Checkbox: ({
    checked,
    onCheckedChange,
  }: {
    checked: boolean;
    onCheckedChange: (value: boolean) => void;
  }) => <input type="checkbox" checked={checked} onChange={() => onCheckedChange(!checked)} />,
}));
mock.module('@/hooks/useSession', () => ({ useSession: () => ({ user: { id: 'owner' } }) }));
const preflight = mock(async () => ({ assets: [{ id: assetId, headVersionId: latest }] }));
mock.module('@/lib/creative-assets/canvasLibrarySource', () => ({
  readCanvasLibraryContext: preflight,
}));
const operations = await import('@/lib/library/creativeOperations');
mock.module('@/lib/library/creativeOperations', () => ({
  ...operations,
  requestAssetReviewOperation: request,
}));
mock.module('@/lib/notifications/reviewPing', () => ({
  selectablePingTargets: (targets: unknown) => targets,
  fetchReviewPingTargets: async () => [
    { id: 'peer', email: 'reviewer@example.test', role: 'editor' },
  ],
  sendReviewPing: ping,
}));
const { ReviewFeedback } = await import('./ReviewFeedback');
afterEach(() => {
  cleanup();
  post.mockClear();
  request.mockClear();
  preflight.mockClear();
  ping.mockClear();
  latest = versionId;
});
function mount(headVersionId: string, kind = 'image') {
  const fileName = 'output.png';
  const mimeType = kind === 'image' ? 'image/png' : 'video/mp4';
  const asset = canvasLibraryAssetContextSchema.parse({
    id: assetId,
    kind,
    headVersionId,
    headVersionNumber: 2,
    commentCount: 2,
    openThreadCount: 2,
    fileName,
    mimeType,
    updatedAt: new Date().toISOString(),
  });
  const version = canvasLibraryVersionContextSchema.parse({
    id: versionId,
    assetId,
    versionNumber: 1,
    bucket: 'library',
    storagePath: fileName,
    fileName,
    mimeType,
  });
  render(
    <ToastProvider>
      <ReviewFeedback brandId={brandId} asset={asset} version={version} url={fileName} />
    </ToastProvider>,
  );
}
it('only draws pins for the viewed version and never requests approval on an old version', async () => {
  mount(nextId);
  await act(async () => {
    fireEvent.click(screen.getByText('old'));
  });
  expect(post).toHaveBeenCalledWith(expect.objectContaining({ annotation, versionId }));
  expect(screen.getByText(versionId)).toBeTruthy();
  expect(screen.queryByText('Request review')).toBeNull();
});
it('posts the playhead and exact version together', async () => {
  mount(nextId, 'video');
  await act(async () => {
    fireEvent.click(screen.getByText('Frame'));
  });
  expect(post).toHaveBeenCalledWith(
    expect.objectContaining({ annotation: { kind: 'time', timeMs: 2000 }, versionId }),
  );
});
for (const changed of [true, false])
  it('rechecks the Library head at submit, changed=' + changed, async () => {
    mount(versionId);
    fireEvent.click(screen.getByText('Request review'));
    fireEvent.click(await screen.findByRole('checkbox'));
    expect(screen.getByText('Send ping').closest('button')?.disabled).toBe(false);
    if (changed) latest = nextId;
    await act(async () => {
      fireEvent.click(screen.getByText('Send ping'));
    });
    await waitFor(() => expect(preflight).toHaveBeenCalledTimes(1));
    expect(request).toHaveBeenCalledTimes(changed ? 0 : 1);
    expect(ping).toHaveBeenCalledTimes(changed ? 0 : 1);
  });
