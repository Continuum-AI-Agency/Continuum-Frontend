import { afterEach, expect, it, mock } from 'bun:test';
import { buildCustomActionTechnique, CUSTOM_ACTION_DRAFT_ROUTE } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactFlowProvider } from '@xyflow/react';
import {
  chooseOption,
  installPickerDomGlobals,
  openSelect,
} from '@/components/automations/workspace/pickers/pickerTestHarness';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { ToastProvider } from '@/components/ui/ToastProvider';

installPickerDomGlobals();
const brandProfileId = '11111111-1111-4111-8111-111111111111';
const recipe = {
  name: 'Square',
  steps: [{ actionId: 'image.crop', config: { aspectRatio: '1:1' } }],
};
const draft = mock(async (_options: unknown) => ({ status: 'ready', recipe }));
const save = mock(async (input: Record<string, unknown>) => ({ ...input, id: 'response-id' }));
mock.module('@/lib/api/http', () => ({ request: draft, http: { request: draft } }));
mock.module('@/lib/ai-studio/workflowActions', () => ({
  createAiStudioWorkflowAction: save,
  listAiStudioWorkflowsAction: async () => [
    {
      id: 'existing',
      brandProfileId,
      ...buildCustomActionTechnique({
        name: 'My old crop',
        steps: [{ actionId: 'image.crop', config: { aspectRatio: '16:9' } }],
      }),
    },
  ],
}));
mock.module('@/lib/ai-studio/useWorkflowLibrary', () => ({
  useWorkflowLibrary: () => ({ items: [], isLoading: false }),
}));
const { CustomActionDialog } = await import('./CustomActionDialog');
const { useStudioStore } = await import('../stores/useStudioStore');

afterEach(() => {
  cleanup();
  draft.mockClear();
  save.mockClear();
  useStudioStore.setState({ brandId: undefined, nodes: [], edges: [] });
});

function mountDialog() {
  const changed = mock((_value: boolean) => {});
  useStudioStore.setState({ brandId: brandProfileId, nodes: [], edges: [] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ReactFlowProvider>
          <CustomActionDialog open brandProfileId={brandProfileId} onOpenChange={changed} />
        </ReactFlowProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return changed;
}

it('keeps an AI draft off the live canvas until its reviewed settings and typed ports are saved', async () => {
  const changed = mountDialog();
  const instruction = 'Square crop';
  fireEvent.change(screen.getByLabelText('What should it do?'), {
    target: { value: instruction },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Draft with AI' }));
  await screen.findByDisplayValue('1:1');
  expect(draft.mock.calls[0]?.[0]).toMatchObject({
    path: CUSTOM_ACTION_DRAFT_ROUTE,
    body: { brandProfileId, instruction },
  });
  expect(useStudioStore.getState().nodes).toHaveLength(0);
  expect(save).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('What should it do?'), {
    target: { value: 'Keep it square' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Revise with AI' }));
  await waitFor(() => expect(draft).toHaveBeenCalledTimes(2));
  expect(draft.mock.calls[1]?.[0]).toMatchObject({
    body: { instruction: 'Keep it square', current: recipe },
  });
  const reviewed = await screen.findByDisplayValue('1:1');
  fireEvent.change(reviewed, { target: { value: '0:3' } });
  const button = screen.getByRole('button', { name: 'Save and insert' });
  expect(button.hasAttribute('disabled')).toBe(true);
  fireEvent.change(reviewed, { target: { value: '4:5' } });
  fireEvent.click(button);
  await waitFor(() => expect(changed).toHaveBeenCalledWith(false));
  expect(save.mock.calls[0]?.[0]).toMatchObject({
    brandProfileId,
    metadata: {
      customAction: {
        name: 'Square',
        steps: [{ actionId: 'image.crop', config: { aspectRatio: '4:5' } }],
      },
      technique: { inputPorts: [{ dataType: 'image' }], outputPorts: [{ dataType: 'image' }] },
    },
  });
  expect(useStudioStore.getState().nodes[0]?.data).toMatchObject({
    actionId: 'image.crop',
    config: { aspectRatio: '4:5' },
  });
}, 30000);

it('reopens a saved action and inserts an edited copy without a model request', async () => {
  const changed = mountDialog();
  await screen.findByText('Open saved action');
  openSelect('Open saved action');
  chooseOption('My old crop');
  const aspect = await screen.findByDisplayValue('16:9');
  fireEvent.change(aspect, { target: { value: '9:16' } });
  fireEvent.change(screen.getByLabelText('Action name'), { target: { value: 'Story crop' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save copy and insert' }));
  await waitFor(() => expect(changed).toHaveBeenCalledWith(false));
  expect(draft).not.toHaveBeenCalled();
  expect(save).toHaveBeenCalledTimes(1);
  expect(save.mock.calls[0]?.[0]).toMatchObject({
    brandProfileId,
    name: 'Story crop',
    nodes: [{ type: 'action', data: { actionId: 'image.crop', config: { aspectRatio: '9:16' } } }],
  });
}, 30000);
