import { useReactFlow } from '@xyflow/react';
import { useEffect } from 'react';

import { useStudioStore } from '../stores/useStudioStore';
import { useCanvasRun } from './useCanvasRun';

/**
 * Tab and / open the Add palette only where the canvas has the keyboard: nothing focused,
 * or focus inside the flow. Anywhere else Tab is the browser's focus order, and taking it
 * from a header button would strand keyboard users.
 */
const isCanvasFocus = (target: HTMLElement | null): boolean =>
  !target || target === document.body || Boolean(target.closest?.('.react-flow'));

/** Enter on a focused control is that control's own press (a node's Run button among them). */
const isControlFocus = (target: HTMLElement | null): boolean =>
  Boolean(target?.closest?.('button, a[href], [role="button"]'));

// Canvas-level keyboard: undo/redo, clipboard, the pan/select mode letters, Delete, the
// Add palette's Tab and /, and Enter / Shift+Enter to run the selection on the server. Lifted out of StudioCanvas so the shell holds wiring
// rather than key codes; it reads the store itself rather than taking ten props.
export function useCanvasKeyboardShortcuts(onOpenAddPalette: () => void): void {
  const {
    nodes,
    edges,
    takeSnapshot,
    undo,
    redo,
    setInteractionMode,
    keyboardScope,
    copySelectedNodes,
    cutSelectedNodes,
    pasteNodes,
  } = useStudioStore();
  const { deleteElements } = useReactFlow();
  const { start } = useCanvasRun();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // A full-screen editor (e.g. the Video Editor dialog) owns the keyboard
      // while open. Standing down here keeps Delete/Backspace, copy/paste, and
      // undo from acting on the canvas node behind the editor.
      if (keyboardScope === 'modal') {
        return;
      }
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target) {
        const tagName = target.tagName;
        if (tagName === 'INPUT' || tagName === 'TEXTAREA' || target.isContentEditable) {
          return;
        }
        // An open popover, menu or dialog (the Add palette among them) owns its keys: a
        // Delete pressed on one of its rows must not delete the selected nodes behind it.
        if (target.closest('[role="dialog"], [role="menu"], [role="listbox"]')) return;
      }

      const unmodified = !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
      if (unmodified && (event.key === 'Tab' || event.key === '/') && isCanvasFocus(target)) {
        event.preventDefault();
        onOpenAddPalette();
        return;
      }

      const plainOrShift = !event.metaKey && !event.ctrlKey && !event.altKey;
      if (
        plainOrShift &&
        event.key === 'Enter' &&
        isCanvasFocus(target) &&
        !isControlFocus(target)
      ) {
        const nodeIds = nodes.filter((node) => node.selected).map((node) => node.id);
        if (nodeIds.length === 0) return;
        event.preventDefault();
        void start(event.shiftKey ? { nodeIds, downstream: true } : { nodeIds });
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key === 'z') {
        if (event.shiftKey) {
          redo();
        } else {
          undo();
        }
        event.preventDefault();
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key === 'y') {
        redo();
        event.preventDefault();
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key === 'c') {
        copySelectedNodes();
        event.preventDefault();
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key === 'x') {
        cutSelectedNodes();
        event.preventDefault();
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key === 'v') {
        pasteNodes();
        event.preventDefault();
        return;
      }

      if (event.key.toLowerCase() === 'h') {
        setInteractionMode('pan');
        return;
      }

      if (event.key.toLowerCase() === 'v') {
        setInteractionMode('select');
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        const selectedNodes = nodes.filter((node) => node.selected);
        const selectedEdges = edges.filter((edge) => edge.selected);

        if (selectedNodes.length > 0 || selectedEdges.length > 0) {
          takeSnapshot();
          deleteElements({ nodes: selectedNodes, edges: selectedEdges });
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    copySelectedNodes,
    cutSelectedNodes,
    deleteElements,
    edges,
    keyboardScope,
    nodes,
    onOpenAddPalette,
    pasteNodes,
    redo,
    setInteractionMode,
    start,
    takeSnapshot,
    undo,
  ]);
}
