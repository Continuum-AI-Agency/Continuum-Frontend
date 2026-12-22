import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import type { VideoEditorOpOutput } from '@continuum/contracts';
import { ReactFlowProvider } from '@xyflow/react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { CanvasRuntimeProvider } from '../../contexts/CanvasRuntimeContext';
import { useStudioStore } from '../../stores/useStudioStore';

import { editorDialogIsOpen, useTimelineKeymap } from './useTimelineKeymap';

let applyOutput: (status: VideoEditorOpOutput<'export_status'>) => Promise<void>;
const togglePlay = mock(() => {});
let role = 'operator';
let binding = 'project';
let summarized = 'project';
const readBinding = mock(async () => binding);
const createProject = mock(async () => {
  binding = 'project';
  return { projectId: binding };
});
mock.module('@/lib/library/useBrandRole', () => ({ useBrandRole: () => role }));
mock.module('@/lib/api/videoProjects.client', () => ({
  resolveVideoProject: readBinding,
  createVideoProject: createProject,
  getVideoProjectSummary: async () => ({
    projectId: summarized,
    revision: 1,
    fingerprint: 'current',
  }),
}));
mock.module('./VideoProductionWorkspaceDialog', () => ({
  VideoStudioWorkspace: ({
    view,
    inPane,
    onClose,
    onUseOutput,
  }: {
    view: string;
    inPane?: boolean;
    onClose: () => void;
    onUseOutput: typeof applyOutput;
  }) => {
    applyOutput = onUseOutput;
    useTimelineKeymap({
      enabled: true,
      inPane,
      getPlayheadSec: () => 0,
      totalSec: 10,
      onSeek: () => {},
      handlers: { togglePlay },
    });
    return (
      <button type="button" data-pane={inPane} onClick={onClose}>
        {view}
      </button>
    );
  },
}));
afterAll(() => mock.restore());

import {
  CanvasVideoEditorProvider,
  useCanvasEditorPane,
  useOpenCanvasEditor,
} from './CanvasVideoEditor';
import { useStartVideoEdit } from './VideoEditMenuItem';

function Launcher() {
  const open = useOpenCanvasEditor();
  const editing = useCanvasEditorPane();
  const edit = useStartVideoEdit();
  return (
    <>
      <button
        type="button"
        data-editing={editing ?? undefined}
        disabled={!edit}
        onClick={() => edit?.()}
      >
        Edit selection
      </button>
      <button type="button" disabled={!open} onClick={() => open?.('cut', 'project', 'motion')}>
        Launch
      </button>
    </>
  );
}

function mount(saved = true, launch = true, inPane = false) {
  useStudioStore.setState({
    brandId: 'brand',
    activeRoomId: 'room',
    nodes: [
      {
        id: 'cut',
        selected: true,
        type: 'timelineEditor',
        position: { x: 3, y: 4 },
        data: { items: [], videoProjectId: 'project' },
      },
    ],
  });
  const flush = mock(async () => saved);
  const page = render(
    <ToastProvider>
      <CanvasRuntimeProvider
        value={{
          brandProfileId: 'brand',
          roomId: 'room',
          flushSave: async () => {},
          flushSaveChecked: flush,
        }}
      >
        <ReactFlowProvider>
          <button type="button">Organic chat</button>
          <CanvasVideoEditorProvider inPane={inPane}>
            <Launcher />
          </CanvasVideoEditorProvider>
        </ReactFlowProvider>
      </CanvasRuntimeProvider>
    </ToastProvider>,
  );
  if (launch) fireEvent.click(page.getByText('Launch'));
  return { ...page, flush };
}

afterEach(() => {
  cleanup();
  binding = 'project';
  summarized = 'project';
  role = 'operator';
  readBinding.mockClear();
  createProject.mockClear();
  togglePlay.mockClear();
});

test('Organic keeps its chat interactive and returns to the same graph on Back', async () => {
  const page = mount(true, false, true);
  const launch = page.getByText('Launch');
  launch.focus();
  fireEvent.click(launch);
  const back = await page.findByText('motion');
  const pane = page.getByRole('region', { name: 'Video Editor' });
  expect(pane.contains(back)).toBe(true);
  expect(back.dataset.pane).toBe('true');
  expect(page.queryByRole('dialog')).toBeNull();
  expect(launch.closest('[inert]')).toBeTruthy();
  expect(page.getByText('Edit selection').dataset.editing).toBe('cut');
  const chat = page.getByText('Organic chat');
  chat.focus();
  expect(document.activeElement).toBe(chat);
  fireEvent.keyDown(chat, { key: ' ' });
  expect(togglePlay).not.toHaveBeenCalled();
  pane.focus();
  fireEvent.keyDown(pane, { key: ' ' });
  expect(togglePlay).toHaveBeenCalledTimes(1);
  fireEvent.click(back);
  await waitFor(() => expect(page.queryByText('motion')).toBeNull());
  expect(page.getByText('Launch')).toBe(launch);
  expect(launch.closest('[inert]')).toBeNull();
  expect(page.getByText('Edit selection').dataset.editing).toBeUndefined();
  expect(useStudioStore.getState().keyboardScope).toBe('canvas');
});

test('Motion owns the keyboard until Back and preserves the selected node', async () => {
  const page = mount();
  const back = await page.findByText('motion');
  expect(back.closest('[data-slot="dialog-content"]')).toBeTruthy();
  expect(page.flush).toHaveBeenCalledTimes(1);
  expect(useStudioStore.getState().keyboardScope).toBe('modal');
  expect(editorDialogIsOpen()).toBe(false);
  const exportDialog = document.createElement('div');
  exportDialog.dataset.slot = 'dialog-content';
  back.parentElement?.append(exportDialog);
  expect(editorDialogIsOpen()).toBe(true);
  fireEvent.click(back);
  await waitFor(() => expect(useStudioStore.getState().keyboardScope).toBe('canvas'));
  expect(useStudioStore.getState().nodes[0]).toMatchObject({
    selected: true,
    position: { x: 3, y: 4 },
  });
});

test('a viewer cannot launch the editor or write the room', () => {
  role = 'viewer';
  const page = mount();
  expect(page.flush).not.toHaveBeenCalled();
  expect(readBinding).not.toHaveBeenCalled();
});

test('a stale binding or failed write leaves the editor closed', async () => {
  binding = 'another-project';
  const first = mount();
  await waitFor(() => expect(readBinding).toHaveBeenCalled());
  expect(first.queryByText('motion')).toBeNull();
  cleanup();
  binding = 'project';
  const second = mount(false);
  await waitFor(() => expect(second.flush).toHaveBeenCalled());
  expect(second.queryByText('motion')).toBeNull();
});

test('applies only an approved export of the current edit and pins its exact version', async () => {
  const page = mount();
  await page.findByText('motion');
  const output = {
    jobId: 'export-1',
    state: 'completed' as const,
    assetId: 'asset',
    canvasOutput: {
      sourceRevision: 'export:old:tiktok:burn_in',
      bucket: 'library',
      storagePath: 'cut.mp4',
      versionId: 'version',
    },
  };
  await expect(applyOutput(output)).rejects.toThrow();
  expect(useStudioStore.getState().nodes[0]?.data.renderOutputAssetId).toBeUndefined();
  output.canvasOutput.sourceRevision = 'export:current:tiktok:burn_in';
  binding = 'replacement';
  await expect(applyOutput(output)).rejects.toThrow();
  expect(readBinding).toHaveBeenLastCalledWith({
    brandId: 'brand',
    binding: { bindingType: 'canvas_node', externalId: 'room/cut' },
  });
  binding = 'project';
  summarized = 'replacement';
  await expect(applyOutput(output)).rejects.toThrow();
  expect(useStudioStore.getState().nodes[0]?.data.renderOutputAssetId).toBeUndefined();
  summarized = 'project';
  await act(async () => {
    await applyOutput(output);
  });
  expect(useStudioStore.getState().nodes[0]?.data).toMatchObject({
    renderOutputAssetId: 'asset',
    renderOutputAssetVersionId: 'version',
    generatedVideoStoragePath: 'cut.mp4',
    generatedVideoBucket: 'library',
    committed: true,
  });
  expect(page.flush).toHaveBeenCalledTimes(2);
});

test('Back cancels an output selection still waiting on the server', async () => {
  const page = mount();
  const back = await page.findByText('motion');
  const applying = applyOutput({
    jobId: 'export-1',
    state: 'completed',
    assetId: 'asset',
    canvasOutput: {
      sourceRevision: 'export:current:tiktok:burn_in',
      bucket: 'library',
      storagePath: 'cut.mp4',
      versionId: 'version',
    },
  });
  fireEvent.click(back);
  await applying;
  expect(useStudioStore.getState().nodes[0]?.data.renderOutputAssetId).toBeUndefined();
  expect(page.flush).toHaveBeenCalledTimes(1);
});

test('a replaced project closes the workspace, even if a copied node retained its id', async () => {
  const page = mount();
  await page.findByText('motion');
  act(() => useStudioStore.getState().updateNodeData('cut', { videoProjectId: 'replacement' }));
  await waitFor(() => expect(page.queryByText('motion')).toBeNull());
  expect(useStudioStore.getState().keyboardScope).toBe('canvas');
});

test('the editor shortcut creates an empty project only once on double click', async () => {
  const page = mount(true, false);
  binding = '';
  useStudioStore.setState({ nodes: [], edges: [] });
  fireEvent.click(page.getByText('Edit selection'));
  fireEvent.click(page.getByText('Edit selection'));
  await page.findByText('assembly');
  expect(createProject).toHaveBeenCalledTimes(1);
  const nodeId = useStudioStore.getState().nodes[0].id;
  const address = {
    brandId: 'brand',
    binding: { bindingType: 'canvas_node', externalId: `room/${nodeId}` },
  };
  expect(readBinding).toHaveBeenNthCalledWith(1, { ...address, intent: 'prepare' });
  expect(readBinding).toHaveBeenLastCalledWith(address);
  expect(useStudioStore.getState().nodes).toHaveLength(1);
  expect(useStudioStore.getState().nodes[0].data.videoProjectId).toBe('project');
});

test('opens a clip and still together, then resumes their edit without new nodes', async () => {
  const page = mount(true, false);
  useStudioStore.setState({
    nodes: ['video', 'image'].map((type) => ({
      type,
      id: type,
      position: { x: 0, y: 0 },
      selected: true,
      data: {},
    })),
    edges: [],
  });
  fireEvent.click(page.getByText('Edit selection'));
  const back = await page.findByText('assembly');
  const { nodes, edges } = useStudioStore.getState();
  expect(nodes).toHaveLength(3);
  expect(edges.map((e) => [e.source, e.target, e.targetHandle])).toEqual([
    ['video', nodes[2].id, 'media-in'],
    ['image', nodes[2].id, 'media-in'],
  ]);
  expect(page.flush).toHaveBeenCalled();
  fireEvent.click(back);
  act(() =>
    useStudioStore.setState({
      nodes: nodes.map((n) => ({ ...n, selected: n.type !== 'timelineEditor' })),
    }),
  );
  fireEvent.click(page.getByText('Edit selection'));
  await page.findByText('assembly');
  expect(useStudioStore.getState().nodes).toHaveLength(3);
});

test('incompatible selection leaves the graph untouched', () => {
  const page = mount(true, false);
  const nodes = ['video', 'note'].map((type) => ({
    type,
    id: type,
    position: { x: 0, y: 0 },
    selected: true,
    data: {},
  }));
  useStudioStore.setState({ nodes, edges: [] });
  fireEvent.click(page.getByText('Edit selection'));
  expect(useStudioStore.getState().nodes).toBe(nodes);
  expect(useStudioStore.getState().edges).toHaveLength(0);
  expect(page.flush).not.toHaveBeenCalled();
});
