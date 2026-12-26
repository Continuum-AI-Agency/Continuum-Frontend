import { afterEach, describe, expect, it } from 'bun:test';
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from '@/components/ui/context-menu';
import { usePublishPanelStore } from '../../components/publish/publishPanelStore';
import { useStudioStore } from '../../stores/useStudioStore';
import type { StudioNode } from '../../types';
import { PipelinePortSubmenu } from './PipelinePortMenu';

afterEach(() => {
  cleanup();
  useStudioStore.setState({ nodes: [], edges: [] });
  usePublishPanelStore.setState({ open: false, scopeNodeIds: null });
});

const marksOf = (id: string) =>
  (
    useStudioStore.getState().nodes.find((node) => node.id === id)?.data as {
      pipelinePorts?: Array<{ direction: string; id: string; label: string; handleId?: string }>;
    }
  ).pipelinePorts;

function renderMenu(nodeId: string) {
  render(
    <ContextMenu open>
      <ContextMenuTrigger>node</ContextMenuTrigger>
      <ContextMenuContent>
        <PipelinePortSubmenu nodeId={nodeId} />
      </ContextMenuContent>
    </ContextMenu>,
  );
  fireEvent.click(screen.getByText('Pipeline ports'));
}

describe('PipelinePortSubmenu', () => {
  it('marks a handle as an input and the node as the output, through the store', async () => {
    useStudioStore.setState({
      nodes: [
        { id: 'gen', type: 'nanoGen', position: { x: 0, y: 0 }, data: { label: 'Hero still' } },
      ] as StudioNode[],
    });
    renderMenu('gen');

    fireEvent.click(await screen.findByText('Mark Prompt as an input'));
    expect(marksOf('gen')).toEqual([
      { direction: 'input', id: 'prompt', label: 'Prompt', kind: 'text', handleId: 'prompt' },
    ]);

    cleanup();
    renderMenu('gen');
    fireEvent.click(await screen.findByText('Mark as an output'));
    expect(marksOf('gen')?.at(-1)).toEqual({
      direction: 'output',
      id: 'hero_still',
      label: 'Hero still',
    });
  });

  it('unmarks a port on this node and opens the publish panel to rename', async () => {
    useStudioStore.setState({
      nodes: [
        {
          id: 'gen',
          type: 'nanoGen',
          position: { x: 0, y: 0 },
          data: { pipelinePorts: [{ direction: 'output', id: 'still', label: 'Still' }] },
        },
      ] as StudioNode[],
    });
    renderMenu('gen');

    fireEvent.click(await screen.findByText('Rename ports…'));
    expect(usePublishPanelStore.getState().open).toBe(true);

    cleanup();
    renderMenu('gen');
    fireEvent.click(await screen.findByText('Unmark Still'));
    expect(marksOf('gen')).toBeUndefined();
  });

  it('offers nothing for a node that can be no port', () => {
    useStudioStore.setState({
      nodes: [{ id: 'n', type: 'note', position: { x: 0, y: 0 }, data: {} }] as StudioNode[],
    });
    render(
      <ContextMenu open>
        <ContextMenuTrigger>node</ContextMenuTrigger>
        <ContextMenuContent>
          <PipelinePortSubmenu nodeId="n" />
        </ContextMenuContent>
      </ContextMenu>,
    );
    expect(screen.queryByText('Pipeline ports')).toBeNull();
  });
});
