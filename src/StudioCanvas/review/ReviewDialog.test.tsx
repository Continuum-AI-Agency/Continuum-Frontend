import { afterEach, expect, it, mock } from 'bun:test';
import { ReactFlowProvider } from '@xyflow/react';
import { installPickerDomGlobals } from '@/components/automations/workspace/pickers/pickerTestHarness';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { useStudioStore } from '../stores/useStudioStore';

installPickerDomGlobals();
const context = mock(async () => ({
  assets: [{ id: 'a', kind: 'image', headVersionId: 'new' }],
  versions: [
    { id: 'old', assetId: 'a', versionNumber: 1, storagePath: 'old.png', bucket: 'library' },
  ],
}));
const actualContext = await import('../library/libraryContextStore');
mock.module('../library/libraryContextStore', () => ({
  ...actualContext,
  fetchCanvasLibraryContext: context,
}));
const { ReviewDialog } = await import('./ReviewDialog');
const before = useStudioStore.getState();
afterEach(() => {
  cleanup();
  useStudioStore.setState(before);
  context.mockClear();
});
function mount() {
  const close = mock(() => {});
  useStudioStore.setState({
    brandId: 'brand',
    activeRoomId: 'room',
    edges: [],
    nodes: [
      {
        id: 'one',
        type: 'image',
        position: { x: 0, y: 0 },
        data: { fileName: 'First', image: 'old.png', assetId: 'a', assetVersionId: 'old' },
      },
      {
        id: 'two',
        type: 'image',
        position: { x: 0, y: 0 },
        data: { fileName: 'Second', image: 'other.png' },
      },
    ],
  });
  render(
    <ToastProvider>
      <ReactFlowProvider>
        <ReviewDialog selection={{ ids: [] }} onClose={close} brandId="brand" roomId="room" />
      </ReactFlowProvider>
    </ToastProvider>,
  );
  return close;
}
it('shortlists in the real dialog and stages an earlier version as one undoable Planner draft', async () => {
  const close = mount();
  const stage = screen.getByText('Stage for Planner').closest('button');
  if (!stage) throw new Error('Missing button');
  expect(stage.disabled).toBe(true);
  fireEvent.click(screen.getByLabelText('Shortlist First'));
  await waitFor(() => expect(stage.disabled).toBe(false));
  fireEvent.click(screen.getByText('Shortlist · 1'));
  expect(screen.queryByLabelText('Shortlist Second')).toBeNull();
  fireEvent.click(stage);
  expect(close).toHaveBeenCalledTimes(1);
  expect(context).toHaveBeenCalledTimes(1);
  const graph = useStudioStore.getState();
  expect(graph.nodes[2]?.data.assetVersionId).toBe('old');
  expect(graph.nodes[3]?.type).toBe('plannerDraft');
  expect(graph.edges).toHaveLength(1);
  graph.undo();
  expect(useStudioStore.getState().nodes).toHaveLength(2);
  expect(useStudioStore.getState().edges).toHaveLength(0);
});
it('rejects unpinned drafts and a room switch while comparing', async () => {
  const close = mount();
  const stage = screen.getByText('Stage for Ads').closest('button');
  if (!stage) throw new Error('Missing button');
  fireEvent.click(screen.getByLabelText('Shortlist Second'));
  expect(stage.disabled).toBe(true);
  fireEvent.click(screen.getByLabelText('Shortlist Second'));
  fireEvent.click(screen.getByLabelText('Shortlist First'));
  await waitFor(() => expect(stage.disabled).toBe(false));
  useStudioStore.setState({ activeRoomId: 'different' });
  fireEvent.click(stage);
  expect(close).not.toHaveBeenCalled();
  expect(useStudioStore.getState().edges).toHaveLength(0);
});
