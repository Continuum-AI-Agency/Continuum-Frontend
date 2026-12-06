import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, renderHook } from '@/components/library/__tests__/renderWithCreativeI18n';

// Pins the keyboard contract lifted verbatim out of StudioCanvas: modal scope stands
// every key down, editable targets are never hijacked, and Delete snapshots before it
// deletes. Two orderings are load-bearing and asserted rather than assumed — Meta+V
// pastes instead of switching to select mode, and takeSnapshot runs before
// deleteElements so the delete is undoable.

const callOrder: string[] = [];

const takeSnapshot = mock(() => {
  callOrder.push('takeSnapshot');
});
const deleteElements = mock((_payload: unknown) => {
  callOrder.push('deleteElements');
});
const undo = mock(() => {});
const redo = mock(() => {});
const setInteractionMode = mock((_mode: string) => {});
const copySelectedNodes = mock(() => {});
const cutSelectedNodes = mock(() => {});
const pasteNodes = mock(() => {});
const openAddPalette = mock(() => {});
const startRun = mock(async (_options: { nodeIds?: string[]; downstream?: boolean }) => null);

type StoreShape = {
  nodes: { id: string; position: { x: number; y: number }; data: unknown; selected?: boolean }[];
  edges: { id: string; source: string; target: string; selected?: boolean }[];
  keyboardScope: string;
  takeSnapshot: typeof takeSnapshot;
  undo: typeof undo;
  redo: typeof redo;
  setInteractionMode: typeof setInteractionMode;
  copySelectedNodes: typeof copySelectedNodes;
  cutSelectedNodes: typeof cutSelectedNodes;
  pasteNodes: typeof pasteNodes;
};

const store: StoreShape = {
  nodes: [],
  edges: [],
  keyboardScope: 'canvas',
  takeSnapshot,
  undo,
  redo,
  setInteractionMode,
  copySelectedNodes,
  cutSelectedNodes,
  pasteNodes,
};

const useStudioStoreMock = () => store;
useStudioStoreMock.getState = () => store;

// A plain copy taken BEFORE the mocks: bun re-points an imported namespace at the mock.
const actualRunHooks = { ...(await import('./useCanvasRun')) };
mock.module('./useCanvasRun', () => ({
  ...actualRunHooks,
  useCanvasRun: () => ({ run: null, start: startRun, cancel: async () => {} }),
}));
mock.module('@xyflow/react', () => ({
  useReactFlow: () => ({ deleteElements }),
}));
mock.module('../stores/useStudioStore', () => ({
  useStudioStore: useStudioStoreMock,
}));

const { useCanvasKeyboardShortcuts } = await import('./useCanvasKeyboardShortcuts');

const node = (id: string, selected: boolean) => ({
  id,
  position: { x: 0, y: 0 },
  data: {},
  selected,
});
const edge = (id: string, selected: boolean) => ({
  id,
  source: 'a',
  target: 'b',
  selected,
});

const press = (init: KeyboardEventInit, target?: HTMLElement) => {
  act(() => {
    const event = new KeyboardEvent('keydown', { bubbles: true, ...init });
    (target ?? window).dispatchEvent(event);
  });
};

const appendTarget = (tagName: string, contentEditable = false) => {
  const element = document.createElement(tagName);
  if (contentEditable) element.contentEditable = 'true';
  document.body.append(element);
  return element;
};

const noCallsAtAll = () => {
  expect(undo).not.toHaveBeenCalled();
  expect(redo).not.toHaveBeenCalled();
  expect(copySelectedNodes).not.toHaveBeenCalled();
  expect(cutSelectedNodes).not.toHaveBeenCalled();
  expect(pasteNodes).not.toHaveBeenCalled();
  expect(setInteractionMode).not.toHaveBeenCalled();
  expect(takeSnapshot).not.toHaveBeenCalled();
  expect(deleteElements).not.toHaveBeenCalled();
  expect(openAddPalette).not.toHaveBeenCalled();
  expect(startRun).not.toHaveBeenCalled();
};

describe('useCanvasKeyboardShortcuts', () => {
  beforeEach(() => {
    callOrder.length = 0;
    for (const spy of [
      takeSnapshot,
      deleteElements,
      undo,
      redo,
      setInteractionMode,
      copySelectedNodes,
      cutSelectedNodes,
      pasteNodes,
      openAddPalette,
      startRun,
    ]) {
      spy.mockClear();
    }
    store.nodes = [];
    store.edges = [];
    store.keyboardScope = 'canvas';
    document.body.innerHTML = '';
  });

  afterEach(cleanup);

  describe('modal scope stands every handled key down', () => {
    it('turns undo, clipboard, the mode letters and Delete into no-ops', () => {
      store.keyboardScope = 'modal';
      store.nodes = [node('n1', true)];
      store.edges = [edge('e1', true)];

      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));

      press({ key: 'z', metaKey: true });
      press({ key: 'z', metaKey: true, shiftKey: true });
      press({ key: 'y', metaKey: true });
      press({ key: 'c', metaKey: true });
      press({ key: 'x', metaKey: true });
      press({ key: 'v', metaKey: true });
      press({ key: 'h' });
      press({ key: 'v' });
      press({ key: 'Delete' });
      press({ key: 'Backspace' });
      press({ key: 'Tab' }, document.body);
      press({ key: '/' }, document.body);
      press({ key: 'Enter' }, document.body);
      press({ key: 'Enter', shiftKey: true }, document.body);

      noCallsAtAll();
    });
  });

  describe('Tab and / open the Add palette', () => {
    const canvasTarget = () => {
      const pane = document.createElement('div');
      pane.className = 'react-flow';
      const inner = document.createElement('div');
      pane.append(inner);
      document.body.append(pane);
      return inner;
    };

    it('opens it from the canvas or with nothing focused, and keeps Tab from moving focus', () => {
      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));
      const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
      act(() => {
        document.body.dispatchEvent(tab);
      });
      press({ key: '/' }, canvasTarget());

      expect(openAddPalette).toHaveBeenCalledTimes(2);
      expect(tab.defaultPrevented).toBe(true);
    });

    it('leaves Shift+Tab, modified keys and focus outside the canvas to the browser', () => {
      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));
      const headerButton = appendTarget('button');

      press({ key: 'Tab', shiftKey: true }, document.body);
      press({ key: 'Tab', metaKey: true }, document.body);
      press({ key: 'Tab' }, headerButton);
      press({ key: '/' }, appendTarget('input'));

      expect(openAddPalette).not.toHaveBeenCalled();
    });

    it('never fires from inside an open dialog, which owns its own keys', () => {
      store.nodes = [node('n1', true)];
      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));
      const dialog = document.createElement('div');
      dialog.setAttribute('role', 'dialog');
      const row = document.createElement('div');
      dialog.append(row);
      document.querySelector('.react-flow')?.append(dialog) ?? document.body.append(dialog);

      press({ key: 'Tab' }, row);
      press({ key: 'Delete' }, row);
      press({ key: 'h' }, row);

      noCallsAtAll();
    });
  });

  describe('editable targets are never hijacked', () => {
    it.each([
      ['INPUT', 'input'] as const,
      ['TEXTAREA', 'textarea'] as const,
    ])('ignores keys typed inside a %s', (_label, tagName) => {
      store.nodes = [node('n1', true)];
      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));
      const target = appendTarget(tagName);

      press({ key: 'z', metaKey: true }, target);
      press({ key: 'v', metaKey: true }, target);
      press({ key: 'h' }, target);
      press({ key: 'Delete' }, target);
      press({ key: 'Enter' }, target);

      noCallsAtAll();
    });

    it('ignores keys typed inside a contentEditable element', () => {
      store.nodes = [node('n1', true)];
      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));
      const target = appendTarget('div', true);
      expect(target.isContentEditable).toBe(true);

      press({ key: 'z', metaKey: true }, target);
      press({ key: 'h' }, target);
      press({ key: 'Backspace' }, target);

      noCallsAtAll();
    });
  });

  describe('undo and redo', () => {
    it('runs undo for Meta+Z and for Ctrl+Z', () => {
      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));

      press({ key: 'z', metaKey: true });
      expect(undo).toHaveBeenCalledTimes(1);

      press({ key: 'z', ctrlKey: true });
      expect(undo).toHaveBeenCalledTimes(2);
      expect(redo).not.toHaveBeenCalled();
    });

    it('runs redo for Meta+Shift+Z and for Meta+Y', () => {
      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));

      press({ key: 'z', metaKey: true, shiftKey: true });
      expect(redo).toHaveBeenCalledTimes(1);

      press({ key: 'y', metaKey: true });
      expect(redo).toHaveBeenCalledTimes(2);
      expect(undo).not.toHaveBeenCalled();
    });

    it('does nothing for the uppercase Z a real browser sends with Shift held', () => {
      // Pinned, not endorsed: the branch tests `event.key === 'z'`, and a real
      // Cmd+Shift+Z reports key 'Z'. Redo-by-Shift+Z is therefore dead on hardware;
      // Meta+Y is the only redo that survives.
      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));

      press({ key: 'Z', metaKey: true, shiftKey: true });

      expect(redo).not.toHaveBeenCalled();
      expect(undo).not.toHaveBeenCalled();
    });
  });

  describe('clipboard', () => {
    it('copies, cuts and pastes through the store', () => {
      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));

      press({ key: 'c', metaKey: true });
      press({ key: 'x', metaKey: true });
      press({ key: 'v', metaKey: true });

      expect(copySelectedNodes).toHaveBeenCalledTimes(1);
      expect(cutSelectedNodes).toHaveBeenCalledTimes(1);
      expect(pasteNodes).toHaveBeenCalledTimes(1);
    });

    it('accepts Ctrl as well as Meta for clipboard keys', () => {
      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));

      press({ key: 'c', ctrlKey: true });
      press({ key: 'x', ctrlKey: true });
      press({ key: 'v', ctrlKey: true });

      expect(copySelectedNodes).toHaveBeenCalledTimes(1);
      expect(cutSelectedNodes).toHaveBeenCalledTimes(1);
      expect(pasteNodes).toHaveBeenCalledTimes(1);
    });
  });

  describe('interaction mode letters', () => {
    it('maps h to pan and v to select, case-insensitively', () => {
      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));

      press({ key: 'h' });
      press({ key: 'H' });
      press({ key: 'v' });
      press({ key: 'V' });

      expect(setInteractionMode.mock.calls).toEqual([['pan'], ['pan'], ['select'], ['select']]);
    });

    it('pastes on Meta+V instead of switching to select mode', () => {
      // Ordering trap: the Meta+V branch returns before the bare-v branch.
      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));

      press({ key: 'v', metaKey: true });

      expect(pasteNodes).toHaveBeenCalledTimes(1);
      expect(setInteractionMode).not.toHaveBeenCalled();
    });
  });

  describe('deletion', () => {
    it.each([
      ['Delete'] as const,
      ['Backspace'] as const,
    ])('snapshots before deleting the selected nodes and edges on %s', (key) => {
      store.nodes = [node('kept', false), node('doomed', true)];
      store.edges = [edge('kept-edge', false), edge('doomed-edge', true)];
      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));

      press({ key });

      expect(callOrder).toEqual(['takeSnapshot', 'deleteElements']);
      expect(deleteElements).toHaveBeenCalledWith({
        nodes: [store.nodes[1]],
        edges: [store.edges[1]],
      });
    });

    it('deletes an edge-only selection', () => {
      store.nodes = [node('kept', false)];
      store.edges = [edge('doomed-edge', true)];
      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));

      press({ key: 'Delete' });

      expect(callOrder).toEqual(['takeSnapshot', 'deleteElements']);
      expect(deleteElements).toHaveBeenCalledWith({ nodes: [], edges: [store.edges[0]] });
    });

    it('does not snapshot or delete when nothing is selected', () => {
      store.nodes = [node('kept', false)];
      store.edges = [edge('kept-edge', false)];
      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));

      press({ key: 'Delete' });
      press({ key: 'Backspace' });

      expect(takeSnapshot).not.toHaveBeenCalled();
      expect(deleteElements).not.toHaveBeenCalled();
    });
  });

  describe('Enter runs the selection on the server', () => {
    it('runs the selected nodes on Enter and them plus everything downstream on Shift+Enter', () => {
      store.nodes = [node('a', true), node('b', false), node('c', true)];
      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));

      press({ key: 'Enter' }, document.body);
      press({ key: 'Enter', shiftKey: true }, document.body);

      expect(startRun.mock.calls).toEqual([
        [{ nodeIds: ['a', 'c'] }],
        [{ nodeIds: ['a', 'c'], downstream: true }],
      ]);
    });

    it('runs nothing when no node is selected', () => {
      store.nodes = [node('a', false)];
      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));

      press({ key: 'Enter' }, document.body);
      press({ key: 'Enter', shiftKey: true }, document.body);

      expect(startRun).not.toHaveBeenCalled();
    });

    it('leaves Enter with Meta, Ctrl or Alt, and Enter on a focused button, to the browser', () => {
      store.nodes = [node('a', true)];
      renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));

      press({ key: 'Enter', metaKey: true }, document.body);
      press({ key: 'Enter', ctrlKey: true }, document.body);
      press({ key: 'Enter', altKey: true }, document.body);
      // A node's own Run button already runs on Enter; a second run would be a double charge.
      const pane = document.createElement('div');
      pane.className = 'react-flow';
      const runButton = document.createElement('button');
      pane.append(runButton);
      document.body.append(pane);
      press({ key: 'Enter' }, runButton);
      press({ key: 'Enter' }, appendTarget('button'));

      expect(startRun).not.toHaveBeenCalled();
    });
  });

  describe('teardown', () => {
    it('removes the listener on unmount', () => {
      store.nodes = [node('doomed', true)];
      const { unmount } = renderHook(() => useCanvasKeyboardShortcuts(openAddPalette));

      unmount();

      press({ key: 'z', metaKey: true });
      press({ key: 'h' });
      press({ key: 'Delete' });

      noCallsAtAll();
    });
  });
});
