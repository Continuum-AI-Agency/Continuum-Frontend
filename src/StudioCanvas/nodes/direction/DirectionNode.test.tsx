import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import type { DirectionSequence } from '@continuum/contracts';
import { ReactFlowProvider } from '@xyflow/react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@/components/library/__tests__/renderWithCreativeI18n';

import { useStudioStore } from '../../stores/useStudioStore';
import type { DirectionNodeData, StudioNode } from '../../types';
import { DirectionCard, DirectionNode } from './DirectionNode';
import { formatDirection } from './directionDraft';

const NODE_ID = 'dir-1';
const ASSET = '11111111-1111-4111-8111-111111111111';

const SEQUENCE: DirectionSequence = [
  { id: 'open', durationSec: 1.5, assetId: ASSET, label: 'Opening' },
  { id: 'mid', durationSec: 0.75, assetId: ASSET, inSec: 1 },
  { id: 'hero', durationSec: 2.2, prompt: 'a red car on a coastal road at dusk' },
];

const storedSequence = () =>
  (useStudioStore.getState().nodes.find((node) => node.id === NODE_ID)?.data as DirectionNodeData)
    .sequence;

function Harness() {
  const data = useStudioStore(
    (state) => state.nodes.find((node) => node.id === NODE_ID)?.data as DirectionNodeData,
  );
  return (
    <DirectionNode
      id={NODE_ID}
      type="direction"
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
  );
}

const renderNode = (sequence: unknown = SEQUENCE) => {
  useStudioStore.setState({
    brandId: 'brand-1',
    edges: [],
    nodes: [
      {
        id: NODE_ID,
        type: 'direction',
        position: { x: 0, y: 0 },
        data: { sequence },
      } as StudioNode,
    ],
  });
  return render(
    <ReactFlowProvider>
      <Harness />
    </ReactFlowProvider>,
  );
};

const editor = () => screen.getByTestId('direction-editor-text') as HTMLTextAreaElement;
const openEditor = () => fireEvent.click(screen.getByTestId('direction-edit-json'));
const typeJson = (value: unknown) =>
  fireEvent.change(editor(), {
    target: { value: typeof value === 'string' ? value : formatDirection(value) },
  });
const agentWrites = (sequence: unknown) =>
  act(() => useStudioStore.getState().updateNodeData(NODE_ID, { sequence }));

describe('DirectionNode strip', () => {
  beforeEach(() => useStudioStore.setState({ nodes: [], edges: [] }));
  afterEach(cleanup);

  it('draws one block per shot, in order, as wide as its duration', () => {
    renderNode();
    const blocks = screen.getAllByTestId('direction-shot');
    expect(blocks.map((block) => block.dataset.shotId)).toEqual(['open', 'mid', 'hero']);
    expect(blocks.map((block) => block.style.flexGrow)).toEqual(['1.5', '0.75', '2.2']);
    expect(blocks.map((block) => block.style.flexBasis)).toEqual(['0px', '0px', '0px']);
  });

  it('labels each block with its label or prompt and its seconds, and shows the total', () => {
    renderNode();
    const [open, mid, hero] = screen.getAllByTestId('direction-shot');
    expect(open.textContent).toBe('Opening1.5s');
    expect(mid.textContent).toBe('Library clip0.77s');
    expect(hero.textContent).toBe('a red car on a coastal road at dusk2.2s');
    expect(screen.getByTestId('direction-total').textContent).toBe('3 shots · 4.47s');
  });

  it('marks each transition at the leading edge of the shot it brings in', () => {
    renderNode([
      { ...SEQUENCE[0], transition: { type: 'fade', durationSec: 0.5 } },
      { ...SEQUENCE[1], transition: { type: 'crossDissolve', durationSec: 0.2 } },
      { ...SEQUENCE[2], transition: { type: 'dipWhite', durationSec: 0.3 } },
    ]);
    const blocks = screen.getAllByTestId('direction-shot');
    expect(blocks.map((block) => block.dataset.transition)).toEqual([
      'fade',
      'crossDissolve',
      'dipWhite',
    ]);
    expect(
      blocks.map((block) =>
        within(block).getByTestId('direction-transition').getAttribute('aria-label'),
      ),
    ).toEqual(['Fade through black 0.5s', 'Cross dissolve 0.2s', 'Dip to white 0.3s']);
    // The dissolve overlaps the shot before it, so the cut runs 6 frames shorter.
    expect(screen.getByTestId('direction-total').textContent).toBe('3 shots · 4.27s');
  });

  it('draws no marker on a hard cut', () => {
    renderNode();
    expect(screen.queryAllByTestId('direction-transition')).toHaveLength(0);
    expect(
      screen.getAllByTestId('direction-shot').every((block) => !block.dataset.transition),
    ).toBe(true);
  });

  it('says a stored sequence is invalid instead of drawing it', () => {
    renderNode([{ id: 'x', durationSec: 99, prompt: 'p' }]);
    expect(screen.queryByTestId('direction-strip')).toBeNull();
    expect(screen.getByTestId('direction-stored-invalid')).toBeTruthy();
  });

  it('keeps the strip and the total on the zoomed-out card', () => {
    render(<DirectionCard data={{ sequence: SEQUENCE }} />);
    const card = screen.getByTestId('direction-card');
    expect(within(card).getAllByTestId('direction-shot')).toHaveLength(3);
    expect(within(card).getByTestId('direction-total').textContent).toBe('3 shots · 4.47s');
  });
});

describe('DirectionNode JSON editor', () => {
  beforeEach(() => useStudioStore.setState({ nodes: [], edges: [] }));
  afterEach(cleanup);

  it('opens data.sequence as JSON text, growing the node body to hold the editor and its Save', () => {
    renderNode();
    expect(screen.getByTestId('direction-node').dataset.editing).toBeUndefined();
    openEditor();
    expect(JSON.parse(editor().value)).toEqual(SEQUENCE);
    const body = screen.getByTestId('direction-node');
    expect(body.dataset.editing).toBe('true');
    expect(body.className).toContain('min-h-[480px]');
    expect(body.contains(screen.getByTestId('direction-editor-save'))).toBe(true);
    const save = screen.getByTestId('direction-editor-save');
    // Save precedes the textarea in the editor, so a long sequence never pushes it off-screen.
    expect(save.compareDocumentPosition(editor()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('never saves an invalid edit, and names the shot and the field', () => {
    renderNode();
    openEditor();
    typeJson([{ ...SEQUENCE[0] }, { ...SEQUENCE[2], durationSec: 45 }]);
    const problems = screen.getAllByTestId('direction-editor-problem').map((p) => p.textContent);
    expect(problems).toEqual([expect.stringMatching(/^shot "hero" · durationSec: /)]);
    const save = screen.getByTestId('direction-editor-save') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(save);
    fireEvent.keyDown(editor(), { key: 'Enter', ctrlKey: true });
    expect(storedSequence()).toEqual(SEQUENCE);
  });

  it('names a JSON syntax error and does not save it', () => {
    renderNode();
    openEditor();
    typeJson('[{"id": "open",');
    expect(screen.getByTestId('direction-editor-problem').textContent).toMatch(/^Not valid JSON/);
    expect(storedSequence()).toEqual(SEQUENCE);
  });

  it('saves a valid edit through the store and asks for the canvas save', () => {
    renderNode();
    const saves = useStudioStore.getState().saveTrigger;
    openEditor();
    const reordered = [SEQUENCE[2], SEQUENCE[0], SEQUENCE[1]];
    typeJson(reordered);
    fireEvent.click(screen.getByTestId('direction-editor-save'));
    expect(storedSequence()).toEqual(reordered);
    expect(useStudioStore.getState().saveTrigger).toBe(saves + 1);
    expect(screen.queryByTestId('direction-editor')).toBeNull();
    expect(screen.getAllByTestId('direction-shot').map((b) => b.dataset.shotId)).toEqual([
      'hero',
      'open',
      'mid',
    ]);
  });

  it('follows an agent write when the person has not typed', () => {
    renderNode();
    openEditor();
    const agent = [SEQUENCE[1]];
    agentWrites(agent);
    expect(JSON.parse(editor().value)).toEqual(agent);
    expect(screen.queryByTestId('direction-editor-changed')).toBeNull();
  });

  it('keeps the person’s unsaved text over an agent write and says it changed', () => {
    renderNode();
    openEditor();
    const mine = [SEQUENCE[0]];
    typeJson(mine);
    const agent = [SEQUENCE[2]];
    agentWrites(agent);
    expect(JSON.parse(editor().value)).toEqual(mine);
    expect(screen.getByTestId('direction-editor-changed')).toBeTruthy();

    fireEvent.click(screen.getByText('Load the new version'));
    expect(JSON.parse(editor().value)).toEqual(agent);
    expect(screen.queryByTestId('direction-editor-changed')).toBeNull();
  });

  it('saves the person’s text over an agent write only when they press save', () => {
    renderNode();
    openEditor();
    const mine = [SEQUENCE[0]];
    typeJson(mine);
    agentWrites([SEQUENCE[2]]);
    fireEvent.keyDown(editor(), { key: 'Enter', metaKey: true });
    expect(storedSequence()).toEqual(mine);
  });
});
