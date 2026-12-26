import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { createEditorProjectV2 } from '@continuum/contracts';
import { cleanup, fireEvent, render } from '@/components/library/__tests__/renderWithCreativeI18n';
import { ToastProvider } from '@/components/ui/ToastProvider';

const project = createEditorProjectV2({
  projectId: '22222222-2222-4222-8222-222222222222',
  title: 'Cut',
  width: 640,
  height: 640,
});
const controller = { project, runOp: async () => ({ assets: [] }), apply: async () => undefined };
mock.module('./workspace/useEditorProject', () => ({ useEditorProject: () => controller }));
mock.module('./workspace/EditStage', () => ({ EditStage: () => null }));
mock.module('./workspace/EditTimeline', () => ({ EditTimeline: () => null }));
mock.module('./workspace/WorkspaceInspector', () => ({
  WorkspaceInspector: () => <div>Inspector content</div>,
}));
mock.module('./workspace/CommandPalette', () => ({
  CommandPalette: ({ groups }: { groups: { actions: { id: string }[] }[] }) => (
    <output>
      {groups.some((g) => g.actions.some((a) => a.id === 'agent'))
        ? 'agent command'
        : 'no agent command'}
    </output>
  ),
}));
mock.module('./EditorProjectV2Assembly', () => ({ EditorProjectV2Assembly: () => null }));
mock.module('./EditorAgentPanel', () => ({
  EditorAgentPanel: () => <div>Production assistant</div>,
}));
mock.module('@/components/video-studio/agent/EditorAgentPanel', () => ({
  EditorAgentPanel: () => <div>Edit assistant</div>,
}));

const { VideoStudioWorkspace } = await import('./VideoProductionWorkspaceDialog');
afterEach(cleanup);
afterAll(() => mock.restore());

function mount(inPane: boolean, view: 'assembly' | 'motion' = 'assembly') {
  return render(
    <ToastProvider>
      <VideoStudioWorkspace
        projectId={project.projectId}
        brandId="brand"
        origin="canvas"
        view={view}
        inPane={inPane}
        onClose={() => {}}
      />
    </ToastProvider>,
  );
}

test('Organic exposes the inspector without the second chat or its palette command', () => {
  const page = mount(true);
  expect(page.getByText('Inspector content')).toBeTruthy();
  expect(page.queryByRole('tab', { name: 'Agent' })).toBeNull();
  expect(page.getByText('no agent command')).toBeTruthy();
});

test('standalone edit still loads its assistant on request', async () => {
  const page = mount(false);
  expect(page.getByText('agent command')).toBeTruthy();
  fireEvent.click(page.getByRole('tab', { name: 'Agent' }));
  expect(await page.findByText('Edit assistant')).toBeTruthy();
});

test('production mode also keeps the workspace chat as the only assistant', async () => {
  const page = mount(true, 'motion');
  expect(page.queryByRole('button', { name: 'Agent' })).toBeNull();
  page.unmount();
  const standalone = mount(false, 'motion');
  fireEvent.click(standalone.getByRole('button', { name: 'Agent' }));
  expect(await standalone.findByText('Production assistant')).toBeTruthy();
});
