import { afterEach, expect, it, mock, spyOn } from 'bun:test';
import { ReactFlowProvider } from '@xyflow/react';
import { installPickerDomGlobals } from '@/components/automations/workspace/pickers/pickerTestHarness';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { storeLiveAdBrief } from '@/lib/ai-studio/liveAdHandoff';
import { http } from '@/lib/api/http';
import { useCanvasRunStore } from '../hooks/useCanvasRun';
import { useStudioStore } from '../stores/useStudioStore';

installPickerDomGlobals();
const token = crypto.randomUUID();
const brandId = crypto.randomUUID();
const roomId = crypto.randomUUID();
mock.module('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams({ liveAd: token }),
  useRouter: () => ({}),
  usePathname: () => '/ai-studio',
}));
const { LiveAdHandoff } = await import('./LiveAdHandoff');
const before = useStudioStore.getState();
const beforeRun = useCanvasRunStore.getState();
afterEach(() => {
  cleanup();
  useStudioStore.setState(before);
  useCanvasRunStore.setState(beforeRun);
  mock.restore();
});

it('stages a pinned source and three drafts, sends only those drafts on user action and stops at the real run confirmation', async () => {
  const source = {
    roomId,
    nodeId: 'original',
    assetId: crypto.randomUUID(),
    versionId: crypto.randomUUID(),
    kind: 'image' as const,
  };
  storeLiveAdBrief({
    brandId,
    createdAt: Date.now(),
    token,
    source,
    kind: 'image',
    adId: '777',
    name: 'Original campaign',
    performance: 'Below average',
    target: null,
  });
  useStudioStore.setState({
    brandId,
    activeRoomId: roomId,
    nodes: [
      {
        id: source.nodeId,
        type: 'image',
        position: { x: 0, y: 0 },
        data: {
          image: 'sample.png',
          sourcePath: 'sample.png',
          bucket: 'library',
          assetId: source.assetId,
          assetVersionId: source.versionId,
        },
      },
    ],
    edges: [],
  });
  const flushSave = mock(async () => {});
  const review = mock((_ids: string[]) => {});
  useCanvasRunStore.setState({ runtime: { brandProfileId: brandId, roomId, flushSave } });
  const post = spyOn(http, 'request').mockResolvedValue({
    status: 'confirmation_required',
    confirm_token: 'preview',
    node_ids: [],
    blocked: [],
  });
  render(
    <ToastProvider>
      <ReactFlowProvider>
        <LiveAdHandoff ready brandId={brandId} roomId={roomId} onReview={review} />
      </ReactFlowProvider>
    </ToastProvider>,
  );
  const add = await screen.findByText('Add 3 drafts');
  fireEvent.click(add);
  const graph = useStudioStore.getState();
  const ids = graph.nodes.filter((n) => n.selected).map((n) => n.id);
  expect(graph.nodes).toHaveLength(5);
  expect(ids).toHaveLength(3);
  expect(graph.edges).toHaveLength(3);
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Generate variations'));
  await waitFor(() =>
    expect(useCanvasRunStore.getState().confirmation?.response.confirm_token).toBe('preview'),
  );
  expect(flushSave).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledTimes(1);
  expect(post.mock.calls[0]?.[0].body).toEqual({ brandProfileId: brandId, roomId, nodeIds: ids });
  expect(review).not.toHaveBeenCalled();
  act(() => {
    useCanvasRunStore.setState({ confirmation: null });
    const [id] = ids;
    if (id)
      graph.updateNodeData(id, {
        renderOutputAssetId: crypto.randomUUID(),
        renderOutputAssetVersionId: crypto.randomUUID(),
      });
  });
  fireEvent.click(screen.getByText('Review results'));
  expect(review).toHaveBeenCalledWith(ids);
  expect(post).toHaveBeenCalledTimes(1);
});
