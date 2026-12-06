import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';
import { createNodeConfig } from '../utils/createNodeConfig';
import { BulkInspector, bulkEditableType, mixedFields } from './BulkInspector';

const generator = (id: string, data: Record<string, unknown>): StudioNode =>
  ({
    id,
    type: 'nanoGen',
    position: { x: 0, y: 0 },
    selected: true,
    data: { ...createNodeConfig('nanoGen').data, ...data },
  }) as unknown as StudioNode;

const rowFor = (label: string) => {
  const caption = screen.getByText(label, { selector: 'span' });
  return caption.closest('div') as HTMLElement;
};

beforeEach(() => {
  useStudioStore.setState({
    brandId: undefined,
    nodes: [],
    edges: [],
    history: { past: [], future: [] },
  });
});

afterEach(cleanup);

describe('mixedFields', () => {
  it('names only the fields whose values differ, comparing structured values by content', () => {
    expect(
      mixedFields([
        { model: 'a', aspectRatio: '1:1', skillIds: ['x'] },
        { model: 'a', aspectRatio: '9:16', skillIds: ['x'] },
        { model: 'a', aspectRatio: '1:1', skillIds: ['x'], seed: 4 },
      ]),
    ).toEqual(new Set(['aspectRatio', 'seed']));
  });
});

describe('bulkEditableType', () => {
  it('is the shared type of two or more editable nodes, else null', () => {
    const a = generator('a', {});
    const b = generator('b', {});
    expect(bulkEditableType([a, b])).toBe('nanoGen');
    expect(bulkEditableType([a])).toBeNull();
    expect(bulkEditableType([a, { ...b, type: 'videoGen' } as StudioNode])).toBeNull();
    expect(
      bulkEditableType([
        { ...a, type: 'action' } as StudioNode,
        { ...b, type: 'action' } as StudioNode,
      ]),
    ).toBeNull();
  });
});

describe('BulkInspector', () => {
  const selection = () => [
    generator('a', { aspectRatio: '1:1' }),
    generator('b', { aspectRatio: '16:9' }),
    generator('c', { aspectRatio: '1:1' }),
  ];

  it('shows Mixed where the selection disagrees, and the shared value where it agrees', () => {
    const nodes = selection();
    useStudioStore.setState({ nodes });
    render(<BulkInspector nodes={nodes} />);

    const aspect = rowFor('Aspect ratio');
    expect(within(aspect).getByTestId('mixed-value').textContent).toBe('Mixed');
    expect(within(aspect).queryAllByRole('button', { pressed: true })).toHaveLength(0);

    const generatorRow = rowFor('Generator');
    expect(within(generatorRow).queryByTestId('mixed-value')).toBeNull();
    expect(within(generatorRow).getAllByRole('button', { pressed: true })).toHaveLength(1);
  });

  it('writes a chosen value to every node, as one undo step', async () => {
    const nodes = selection();
    useStudioStore.setState({ nodes });
    render(<BulkInspector nodes={nodes} />);

    await act(async () => {
      fireEvent.click(within(rowFor('Aspect ratio')).getByRole('button', { name: '9:16' }));
    });

    const ratios = useStudioStore
      .getState()
      .nodes.map((node) => (node.data as { aspectRatio?: string }).aspectRatio);
    expect(ratios).toEqual(['9:16', '9:16', '9:16']);
    expect(useStudioStore.getState().history.past).toHaveLength(1);
  });
});
