// The canvas menu's content is pure props — no store, no ReactFlowProvider. It only
// needs a ContextMenu root because Base UI's Popup reads the root's open state, so the
// wrapper here mirrors src/components/ui/context-menu.test.tsx. Add Node is one item that
// opens the Add palette; the palette's own contract is AddPalette.test.tsx.
import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, render } from '@/components/library/__tests__/renderWithCreativeI18n';

import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu';
import { CanvasContextMenuContent } from './CanvasContextMenuContent';

afterEach(() => {
  cleanup();
});

function renderMenu(overrides: { hasSelection?: boolean } = {}) {
  const props = {
    addGenerator: mock((_type: string) => {}),
    openAddPalette: mock(() => {}),
    openLoadWorkflow: mock(() => {}),
    openSave: mock(() => {}),
    enforceBrandBookOnSelection: mock(() => {}),
    clearCanvas: mock(() => {}),
    hasSelection: overrides.hasSelection ?? false,
    interactionMode: 'select' as const,
    setInteractionMode: mock(() => {}),
    zoomIn: mock(() => {}),
    zoomOut: mock(() => {}),
    fitView: mock(() => {}),
  };

  const view = render(
    <ContextMenu open>
      <ContextMenuTrigger>canvas</ContextMenuTrigger>
      <CanvasContextMenuContent {...props} />
    </ContextMenu>,
  );

  return { ...view, props };
}

// Save is deliberately absent: its label depends on whether anything is selected, so it is
// asserted by the two Save tests rather than by a fixed list.
const TOP_LEVEL_LABELS = [
  'Canvas Actions',
  'Add Node',
  'Load Workflow',
  'Enforce brand book on selection',
  'View and Interaction',
  'Clear Canvas',
];

describe('CanvasContextMenuContent', () => {
  it('renders every top-level entry by its visible label', () => {
    const { getByText } = renderMenu();

    for (const label of TOP_LEVEL_LABELS) {
      expect(getByText(label)).toBeDefined();
    }
  });

  it('disables the selection-only items when nothing is selected', () => {
    const { getByText } = renderMenu({ hasSelection: false });

    const item = getByText('Enforce brand book on selection').closest('[role="menuitem"]');
    expect(item).not.toBeNull();
    expect(item?.getAttribute('aria-disabled')).toBe('true');
  });

  it('enables the selection-only items when a selection exists', () => {
    const { getByText } = renderMenu({ hasSelection: true });

    const item = getByText('Enforce brand book on selection').closest('[role="menuitem"]');
    expect(item).not.toBeNull();
    expect(item?.getAttribute('aria-disabled')).not.toBe('true');
  });

  // Save is the one item that is never disabled — with nothing selected it saves the whole
  // canvas, which is the same act the header's Save button performs. It used to be gated on
  // a selection, so a right-click on empty canvas offered no way to save at all.
  it('offers Save with nothing selected and saves the whole canvas', () => {
    const { getByText, props } = renderMenu({ hasSelection: false });

    const item = getByText('Save').closest('[role="menuitem"]');
    expect(item?.getAttribute('aria-disabled')).not.toBe('true');

    fireEvent.click(getByText('Save'));
    expect(props.openSave).toHaveBeenCalledTimes(1);
  });

  it('names the scope when a selection exists', () => {
    const { getByText, props } = renderMenu({ hasSelection: true });

    fireEvent.click(getByText('Save selection'));
    expect(props.openSave).toHaveBeenCalledTimes(1);
  });

  it('clears the canvas when Clear Canvas is clicked', () => {
    const { getByText, props } = renderMenu();

    fireEvent.click(getByText('Clear Canvas'));

    expect(props.clearCanvas).toHaveBeenCalledTimes(1);
  });

  // The 4–5 level hover tree is gone: Add Node is a plain item that opens the one palette,
  // and it advertises the key that opens it everywhere else.
  it('opens the Add palette from a single Add Node item', () => {
    const { getByText, props } = renderMenu();
    const item = getByText('Add Node').closest('[data-slot]');

    expect(item?.getAttribute('data-slot')).toBe('context-menu-item');
    expect(item?.textContent).toContain('Tab');
    expect(document.querySelector('[data-slot="context-menu-sub-trigger"]')).toBeNull();
    fireEvent.click(getByText('Add Node'));

    expect(props.openAddPalette).toHaveBeenCalledTimes(1);
  });

  it('opens the operations catalog directly', () => {
    const { getByText, props } = renderMenu();
    fireEvent.click(getByText('Tools'));
    expect(props.openAddPalette).toHaveBeenCalledWith('tools');
  });

  it('adds each generator without opening the search palette', () => {
    const { getByText, props } = renderMenu();
    fireEvent.click(getByText('Image Generator'));
    fireEvent.click(getByText('Video Generator'));
    expect(props.addGenerator.mock.calls).toEqual([['nanoGen'], ['videoGen']]);
    expect(props.openAddPalette).not.toHaveBeenCalled();
  });

  // WAS A LIVE BUG (Radix leftover): Base UI's Menu.Item has no `onSelect`, so all four of
  // these were inert in production — React bound the prop to the DOM text-selection event
  // and a click never reached the handler. The fix is in the shared ui/context-menu
  // wrapper, which now translates onSelect to onClick; this is the canvas-side proof.
  it('opens the load-workflow dialog when Load Workflow is clicked', () => {
    const { getByText, props } = renderMenu();

    fireEvent.click(getByText('Load Workflow'));

    expect(props.openLoadWorkflow).toHaveBeenCalledTimes(1);
  });

  it('fires the other onSelect items too', () => {
    const { getByText, props } = renderMenu({ hasSelection: true });

    fireEvent.click(getByText('Enforce brand book on selection'));

    expect(props.enforceBrandBookOnSelection).toHaveBeenCalledTimes(1);
  });

  it('leaves the selection-only items inert while nothing is selected', () => {
    const { getByText, props } = renderMenu({ hasSelection: false });

    fireEvent.click(getByText('Enforce brand book on selection'));

    expect(props.enforceBrandBookOnSelection).toHaveBeenCalledTimes(0);
  });
});
