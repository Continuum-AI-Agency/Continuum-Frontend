import { validateConnection } from '@continuum/contracts';
import { type Edge, useReactFlow } from '@xyflow/react';
import { useEffect } from 'react';

import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';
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

const sameEdge = (a: Edge, b: Edge): boolean =>
  a.source === b.source &&
  a.target === b.target &&
  (a.sourceHandle ?? null) === (b.sourceHandle ?? null) &&
  (a.targetHandle ?? null) === (b.targetHandle ?? null);

/**
 * The edges that keep the flow connected once `removedIds` are gone: each wire that left
 * a removed node is re-fed from the first wire into it whose output the downstream port
 * accepts. Removed nodes are taken one at a time, so a removed chain bridges end to end.
 */
export function bridgesAround(
  nodes: readonly StudioNode[],
  edges: readonly Edge[],
  removedIds: readonly string[],
): Edge[] {
  let remainingNodes = [...nodes];
  let remainingEdges = [...edges];
  for (const removedId of removedIds) {
    const incoming = remainingEdges.filter((edge) => edge.target === removedId);
    const outgoing = remainingEdges.filter((edge) => edge.source === removedId);
    remainingNodes = remainingNodes.filter((node) => node.id !== removedId);
    remainingEdges = remainingEdges.filter(
      (edge) => edge.source !== removedId && edge.target !== removedId,
    );
    for (const out of outgoing) {
      for (const into of incoming) {
        const bridge: Edge = {
          ...out,
          id: `e-bridge-${into.source}-${out.target}-${out.targetHandle ?? ''}`,
          source: into.source,
          sourceHandle: into.sourceHandle,
          selected: false,
        };
        if (validateConnection(bridge, remainingEdges, remainingNodes).valid) {
          remainingEdges.push(bridge);
          break;
        }
      }
    }
  }
  return remainingEdges.filter((edge) => !edges.some((original) => sameEdge(original, edge)));
}

/**
 * The wires a duplicate of `originalIds` keeps: wires between them move onto the copies,
 * and wires feeding them from outside feed the copies too. Outputs are not copied: a
 * duplicate is made to become a variant, not to double-feed what is downstream.
 */
export function duplicateEdges(
  edges: readonly Edge[],
  copyIdByOriginalId: ReadonlyMap<string, string>,
  now: number,
): Edge[] {
  return edges.flatMap((edge, index) => {
    const target = copyIdByOriginalId.get(edge.target);
    if (!target) return [];
    const source = copyIdByOriginalId.get(edge.source) ?? edge.source;
    return [{ ...edge, id: `e-dup-${now}-${index}`, source, target, selected: false }];
  });
}

/**
 * ⌘⇧D: duplicate the selection with its connections. The copy goes through the store's
 * own paste (which releases shared projects and moves node ids held inside data), and the
 * user's clipboard is left as it was.
 */
function duplicateSelectionWithConnections(): void {
  const store = useStudioStore.getState();
  const selected = store.nodes.filter((node) => node.selected);
  if (selected.length === 0) return;
  const { clipboard, clipboardEdges, edges } = store;

  store.copySelectedNodes();
  store.pasteNodes();
  useStudioStore.setState({ clipboard, clipboardEdges });

  const copies = useStudioStore.getState().nodes.slice(-selected.length);
  const copyIdByOriginalId = new Map(selected.map((node, index) => [node.id, copies[index].id]));
  // Wires inside the selection were pasted with it; only the wires feeding it remain.
  const feeding = edges.filter(
    (edge) => copyIdByOriginalId.has(edge.target) && !copyIdByOriginalId.has(edge.source),
  );
  const copied = duplicateEdges(feeding, copyIdByOriginalId, Date.now());
  if (copied.length > 0) {
    const { setEdges, edges: current } = useStudioStore.getState();
    setEdges([...current, ...copied]);
  }
}

// Canvas-level keyboard: undo/redo, clipboard, the pan/select mode letters, Delete and
// ⇧Delete, ⌘⇧D, the Add palette's Tab and /, and Enter / Shift+Enter to run the selection
// on the server. The store is read when a key is pressed, not subscribed to: the canvas
// must not re-render on every node change to keep a key listener current.
export function useCanvasKeyboardShortcuts(onOpenAddPalette: () => void): void {
  const { deleteElements } = useReactFlow();
  const { start } = useCanvasRun();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const store = useStudioStore.getState();
      // A full-screen editor (e.g. the Video Editor dialog) owns the keyboard
      // while open. Standing down here keeps Delete/Backspace, copy/paste, and
      // undo from acting on the canvas node behind the editor.
      if (store.keyboardScope === 'modal') {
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

      const modifier = event.metaKey || event.ctrlKey;
      const unmodified = !modifier && !event.altKey && !event.shiftKey;
      if (unmodified && (event.key === 'Tab' || event.key === '/') && isCanvasFocus(target)) {
        event.preventDefault();
        onOpenAddPalette();
        return;
      }

      const plainOrShift = !modifier && !event.altKey;
      if (
        plainOrShift &&
        event.key === 'Enter' &&
        isCanvasFocus(target) &&
        !isControlFocus(target)
      ) {
        const nodeIds = store.nodes.filter((node) => node.selected).map((node) => node.id);
        if (nodeIds.length === 0) return;
        event.preventDefault();
        void start(event.shiftKey ? { nodeIds, downstream: true } : { nodeIds });
        return;
      }

      if (modifier && event.shiftKey && event.key.toLowerCase() === 'd') {
        // ⌘D alone is the browser's bookmark; with Shift it is ours, and never the browser's.
        event.preventDefault();
        duplicateSelectionWithConnections();
        return;
      }

      if (modifier && event.key === 'z') {
        if (event.shiftKey) {
          store.redo();
        } else {
          store.undo();
        }
        event.preventDefault();
        return;
      }

      if (modifier && event.key === 'y') {
        store.redo();
        event.preventDefault();
        return;
      }

      if (modifier && event.key === 'c') {
        store.copySelectedNodes();
        event.preventDefault();
        return;
      }

      if (modifier && event.key === 'x') {
        store.cutSelectedNodes();
        event.preventDefault();
        return;
      }

      if (modifier && event.key === 'v') {
        store.pasteNodes();
        event.preventDefault();
        return;
      }

      if (event.key.toLowerCase() === 'h') {
        store.setInteractionMode('pan');
        return;
      }

      if (event.key.toLowerCase() === 'v') {
        store.setInteractionMode('select');
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        const selectedNodes = store.nodes.filter((node) => node.selected);
        const selectedEdges = store.edges.filter((edge) => edge.selected);
        if (selectedNodes.length === 0 && selectedEdges.length === 0) return;

        // ⇧Delete takes the nodes out of the flow and joins what fed them to what they fed.
        const bridges = event.shiftKey
          ? bridgesAround(
              store.nodes,
              store.edges,
              selectedNodes.map((node) => node.id),
            )
          : [];
        store.takeSnapshot();
        void deleteElements({ nodes: selectedNodes, edges: selectedEdges }).then(() => {
          if (bridges.length === 0) return;
          const { setEdges, edges } = useStudioStore.getState();
          setEdges([...edges, ...bridges]);
        });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deleteElements, onOpenAddPalette, start]);
}
