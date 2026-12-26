import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { AiStudioWorkflow } from '@/lib/schemas/aiStudio';

// The saved-workflow read is a server action; the node's contract is what it does with the
// row, so the action is stubbed at its module boundary.
let rows: AiStudioWorkflow[] = [];
mock.module('@/lib/ai-studio/workflowActions', () => ({
  listAiStudioWorkflowsAction: async () => rows,
}));

const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { ReactFlowProvider } = await import('@xyflow/react');
const { cleanup, configure, fireEvent, render, screen, waitFor, within } = await import(
  '@/components/library/__tests__/renderWithCreativeI18n'
);
const { useStudioStore } = await import('../../stores/useStudioStore');
const { PipelineNode } = await import('./PipelineNode');
const { pipelineNodeDataOf, pipelineNodeFor } = await import('./pipelineNodes');

configure({ asyncUtilTimeout: 3000 });

const workflow = (revision: number): AiStudioWorkflow => ({
  id: '11111111-1111-4111-8111-111111111111',
  brandProfileId: 'brand-1',
  name: 'Product hero',
  nodes: [
    { id: 'brief', type: 'string', position: { x: 100, y: 50 }, data: { value: '' } },
    { id: 'hero', type: 'nanoGen', position: { x: 500, y: 100 }, data: {} },
  ],
  edges: [{ id: 'e1', source: 'brief', target: 'hero', targetHandle: 'prompt' }],
  metadata: {
    pipeline: {
      version: 1,
      kind: 'generation',
      familyId: '22222222-2222-4222-8222-222222222222',
      revision,
      inputPorts: [{ id: 'brief', nodeRef: 'brief', label: 'Brief', origin: 'open' }],
      outputPorts: [{ id: 'still', nodeRef: 'hero', handleId: 'image', label: 'Hero still' }],
    },
  },
  createdAt: '2026-12-01T00:00:00.000Z',
});

const pin = pipelineNodeDataOf(workflow(3));
if (!pin) throw new Error('fixture is not a published pipeline');
const box = pipelineNodeFor(pin, 'p1', { x: 300, y: 200 });

function renderNode(data: Record<string, unknown> = box.data) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ReactFlowProvider initialNodes={[{ ...box, data }]}>
        <PipelineNode
          id="p1"
          type="pipeline"
          data={data}
          selected={false}
          zIndex={0}
          isConnectable
          positionAbsoluteX={0}
          positionAbsoluteY={0}
          dragging={false}
          draggable
          selectable
          deletable
        />
      </ReactFlowProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  rows = [workflow(3)];
  useStudioStore.setState({
    brandId: 'brand-1',
    nodes: [box],
    edges: [],
    history: { past: [], future: [] },
  });
});

afterEach(cleanup);

describe('PipelineNode', () => {
  it('is one box: name, pinned revision, and the declared ports as handles', () => {
    const { container } = renderNode();

    expect(screen.getByText('Product hero')).toBeDefined();
    expect(screen.getByText('rev 3')).toBeDefined();
    const handles = [...container.querySelectorAll('[data-handleid]')].map((handle) => [
      handle.getAttribute('data-handlepos'),
      handle.getAttribute('data-handleid'),
      handle.getAttribute('data-port-type'),
    ]);
    expect(handles).toEqual([
      ['left', 'in:brief', 'text'],
      ['right', 'out:still', 'image'],
    ]);
    expect(screen.getByText('No run yet')).toBeDefined();
  });

  it('names the outputs the last run filed', () => {
    renderNode({
      ...box.data,
      pipelineOutputs: {
        still: { kind: 'image', assetId: 'a', assetVersionId: 'v', bucket: 'b', storagePath: 'p' },
      },
    });

    expect(screen.getByTestId('pipeline-last-run').textContent).toBe('Hero still');
  });

  it('says so when the pinned revision was republished', async () => {
    rows = [workflow(4)];
    renderNode();

    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('Republished since rev 3'),
    );
  });

  it('shows the pinned graph read-only from View inside', async () => {
    renderNode();
    const view = screen.getByRole('button', { name: 'View inside' });
    await waitFor(() => expect(view.hasAttribute('disabled')).toBe(false));

    fireEvent.click(view);

    const inside = await screen.findByTestId('pipeline-inside');
    expect(inside.textContent).toContain('Text Block');
    expect(inside.textContent).toContain('→');
  });

  it('detaches after a confirm: the inlined nodes replace the box, and undo brings it back', async () => {
    renderNode();
    const detach = screen.getByRole('button', { name: 'Detach' });
    await waitFor(() => expect(detach.hasAttribute('disabled')).toBe(false));

    fireEvent.click(detach);
    expect(useStudioStore.getState().nodes.map((node) => node.id)).toEqual(['p1']);
    const confirm = await screen.findByRole('alertdialog');
    expect(confirm.textContent).toContain('Detach this pipeline?');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Detach' }));

    await waitFor(() =>
      expect(useStudioStore.getState().nodes.map((node) => node.id)).toEqual([
        'p1-brief',
        'p1-hero',
      ]),
    );
    expect(useStudioStore.getState().edges.map((edge) => [edge.source, edge.target])).toEqual([
      ['p1-brief', 'p1-hero'],
    ]);

    useStudioStore.getState().undo();
    expect(useStudioStore.getState().nodes.map((node) => node.id)).toEqual(['p1']);
  });
});
