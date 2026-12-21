import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { ReactFlow, ReactFlowProvider } from '@xyflow/react';
import {
  act,
  cleanup,
  fireEvent,
  render,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';
import { NoteNode } from './NoteNode';

// The Organic agent writes a note's `data.content` on the server; the mounted note must show
// that change, keep what the person is typing, read older plain-text notes and never render
// executable HTML. Driven through a real ReactFlow so data arrives the way it does on Canvas.

(globalThis as any).ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const nodeTypes = { note: NoteNode };
const seed = (data: Record<string, unknown>): StudioNode =>
  ({ id: 'n1', type: 'note', position: { x: 0, y: 0 }, data }) as unknown as StudioNode;

function Canvas() {
  const nodes = useStudioStore((state) => state.nodes);
  return (
    <ReactFlowProvider>
      <div style={{ width: 800, height: 600 }}>
        <ReactFlow nodes={nodes} edges={[]} nodeTypes={nodeTypes} />
      </div>
    </ReactFlowProvider>
  );
}

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

const mount = async (data: Record<string, unknown>) => {
  useStudioStore.setState({ brandId: undefined, nodes: [seed(data)], edges: [] });
  const utils = render(<Canvas />);
  await settle();
  return { ...utils, editor: utils.getByTestId('studio-note-editor') as HTMLDivElement };
};

const agentWrites = async (content: string) => {
  await act(async () => {
    useStudioStore.getState().setNodes([seed({ content })]);
  });
  await settle();
};
const stored = () => (useStudioStore.getState().nodes[0]?.data as { content?: string }).content;

describe('NoteNode', () => {
  beforeEach(() => useStudioStore.setState({ brandId: undefined, nodes: [], edges: [] }));
  afterEach(cleanup);

  it('shows canonical content, and an older text-only note escaped', async () => {
    const { editor, unmount } = await mount({ content: '<b>Hook</b> first' });
    expect(editor.innerHTML).toBe('<b>Hook</b> first');
    unmount();
    const legacy = await mount({ text: 'Call 3 <b>' });
    expect(legacy.editor.innerHTML).toBe('Call 3 &lt;b&gt;');
    expect(legacy.editor.textContent).toBe('Call 3 <b>');
  });

  it('never renders executable HTML from stored content', async () => {
    const { editor } = await mount({
      content: '<img src=x onerror="window.__noteXss=1"><b onclick="x()">ok</b>',
    });
    expect(editor.querySelector('img')).toBeNull();
    expect(editor.innerHTML).toBe('<b>ok</b>');
    expect((globalThis as { __noteXss?: number }).__noteXss).toBeUndefined();
  });

  it('updates a mounted note when the agent changes it', async () => {
    const { editor } = await mount({ content: 'old' });
    await agentWrites('Agent <b>revision</b>');
    expect(editor.innerHTML).toBe('Agent <b>revision</b>');
  });

  it('keeps the person typing over an agent change, and stores their text on leave', async () => {
    const { editor } = await mount({ content: 'old' });
    await act(async () => {
      fireEvent.focus(editor);
      editor.innerHTML = 'old, mine';
      fireEvent.input(editor);
    });
    expect(stored()).toBe('old, mine');
    await agentWrites('Agent revision');
    expect(editor.innerHTML).toBe('old, mine');
    await act(async () => {
      fireEvent.blur(editor);
    });
    await settle();
    expect(editor.innerHTML).toBe('old, mine');
    expect(stored()).toBe('old, mine');
  });

  it('shows an agent change that arrived while the note was only focused', async () => {
    const { editor } = await mount({ content: 'old' });
    await act(async () => {
      fireEvent.focus(editor);
    });
    await agentWrites('Agent revision');
    expect(editor.innerHTML).toBe('old');
    await act(async () => {
      fireEvent.blur(editor);
    });
    expect(editor.innerHTML).toBe('Agent revision');
    expect(stored()).toBe('Agent revision');
  });

  it('stores typed formatting as inert content', async () => {
    const { editor } = await mount({ content: '' });
    await act(async () => {
      fireEvent.focus(editor);
      editor.innerHTML = '<b style="color:red">Bold</b> <span onclick="x()">plain</span>';
      fireEvent.input(editor);
    });
    expect(stored()).toBe('<b>Bold</b> plain');
  });
});
