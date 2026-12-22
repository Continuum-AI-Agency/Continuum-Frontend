import type { CreativeProposal } from '@continuum/contracts';
import { type RefObject, useEffect, useRef } from 'react';
import { MENTION_DRAG_TYPE } from '@/components/chat/SessionContentTray';
import { type AgentMentionSuggestion, agentMentionReferenceSchema } from '@/lib/agent-references';
import type { ChatSelection, ChatTarget } from '../useChatDrag';
import {
  ASSISTANT_MESSAGE,
  asElement,
  type DirectionSource,
  type DirectionTarget,
  draftSuggestion,
  isSelfDrop,
  kindOf,
  LINKABLE,
  linkedElements,
  nodeSuggestion,
  referenceOf,
  targetOf,
} from './directionReferences';

const LINKED = 'data-direction-linked';
const DROP = 'data-direction-drop';
const PLANNER = '[data-tour-id="organic-list-content"]';

type DirectionHandlers = {
  disabled: boolean;
  proposal: CreativeProposal | null;
  onDirect: (source: DirectionSource, target: DirectionTarget) => void;
};
type PointerHost = {
  origin: 'canvas' | 'planner' | null;
  handlers: RefObject<DirectionHandlers>;
};

let pointerHost: PointerHost | null = null;
let marked: HTMLElement | null = null;

function markDrop(element: HTMLElement | null): void {
  if (marked === element) return;
  marked?.removeAttribute(DROP);
  element?.setAttribute(DROP, '');
  marked = element;
}

/**
 * Where a React Flow or dnd-kit pointer drag would direct the agent. `useChatDrag` asks this when
 * the pointer is outside the chat, and then undoes the move as it does for a drop on the chat.
 * Canvas drags answer only over a post and Planner drags only over the Canvas, so moving a node
 * or rescheduling a post inside its own surface is never taken over.
 */
export function directionDropAt(event: { clientX: number; clientY: number }): ChatTarget | null {
  const host = pointerHost;
  const handlers = host?.handlers.current;
  let found: DirectionTarget | null = null;
  if (host?.origin && handlers && !handlers.disabled) {
    for (const element of document.elementsFromPoint(event.clientX, event.clientY)) {
      const onCanvas = Boolean(element.closest('.react-flow'));
      if (host.origin === 'canvas') {
        if (onCanvas) break;
        const target = targetOf(asElement(element));
        if (!target?.reference || kindOf(target.reference) !== 'post') continue;
        found = target;
        break;
      }
      // The dragged card's own overlay sits outside the Planner region and is looked through.
      if (element.closest(PLANNER)) break;
      if (!onCanvas) continue;
      found = targetOf(asElement(element));
      break;
    }
  }
  markDrop(found?.element ?? null);
  if (!found || !handlers) return null;
  const target = found;
  return {
    panel: target.element,
    attach: (selection: ChatSelection) =>
      handlers.onDirect(
        {
          kind: 'references',
          references:
            selection.kind === 'canvas'
              ? selection.nodes.map((node) => nodeSuggestion(node, selection.roomId))
              : selection.drafts.map(draftSuggestion),
        },
        target,
      ),
  };
}

export function clearDirectionDrop(): void {
  markDrop(null);
}

/** Puts pinnable references on a native drag. For sources outside chat, such as metric cards. */
export function startReferenceDrag(
  dataTransfer: DataTransfer,
  suggestion: AgentMentionSuggestion,
): void {
  dataTransfer.setData(MENTION_DRAG_TYPE, JSON.stringify(suggestion));
  dataTransfer.effectAllowed = 'copy';
}

function readReferenceDrag(dataTransfer: DataTransfer | null): AgentMentionSuggestion | null {
  try {
    const value = JSON.parse(dataTransfer?.getData(MENTION_DRAG_TYPE) || 'null');
    const reference = agentMentionReferenceSchema.safeParse(value?.reference);
    return reference.success ? { ...value, reference: reference.data } : null;
  } catch {
    return null;
  }
}

/** Chips and published posts have no drag of their own. Anything that has one keeps it. */
function canStartDrag(element: HTMLElement, panel: HTMLElement | null): boolean {
  if (element.hasAttribute('draggable') || element.closest('.react-flow, [contenteditable="true"]'))
    return false;
  if (element.closest('[aria-roledescription]') || element.querySelector('[aria-roledescription]'))
    return false;
  if (panel?.contains(element) && !element.dataset.referenceId) return false;
  return referenceOf(element) !== null;
}

export function selectedPassage(panel: HTMLElement | null): { text: string; range: Range } | null {
  const selection = window.getSelection();
  if (!panel || !selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const text = selection.toString().trim();
  const from = asElement(selection.anchorNode)?.closest(ASSISTANT_MESSAGE);
  const to = asElement(selection.focusNode)?.closest(ASSISTANT_MESSAGE);
  if (!text || !from || from !== to || !panel.contains(from)) return null;
  // A preference being edited under a reply is not part of the reply.
  if (asElement(selection.anchorNode)?.closest('[data-direction-feedback]')) return null;
  return { text, range: selection.getRangeAt(0) };
}

/** Hover links and drops, delegated from the document so Canvas, Planner and chat stay unaware. */
export function useDirectionDom(
  panel: RefObject<HTMLDivElement | null>,
  handlers: DirectionHandlers,
): void {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    const control = new AbortController();
    const { signal } = control;
    const host: PointerHost = { origin: null, handlers: latest };
    pointerHost = host;
    let hovered: HTMLElement | null = null;
    let linked: HTMLElement[] = [];
    let flight: DirectionSource | null = null;
    const madeDraggable = new WeakSet<HTMLElement>();

    const link = (element: HTMLElement | null) => {
      if (element === hovered) return;
      for (const other of linked) other.removeAttribute(LINKED);
      hovered = element;
      linked = element ? linkedElements(element, latest.current.proposal) : [];
      for (const other of linked) other.setAttribute(LINKED, '');
      if (element && canStartDrag(element, panel.current)) {
        element.draggable = true;
        madeDraggable.add(element);
      }
    };
    const point = (event: Event) =>
      link(asElement(event.target)?.closest<HTMLElement>(LINKABLE) ?? null);
    const land = () => {
      flight = null;
      markDrop(null);
    };

    const onPointerDown = (event: PointerEvent) => {
      const from = asElement(event.target);
      if (from?.closest('.react-flow__node')) host.origin = 'canvas';
      else if (from?.closest('[data-draft-id], [data-dock-draft-id]')) host.origin = 'planner';
      else host.origin = null;
    };
    const onDragStart = (event: DragEvent) => {
      const { dataTransfer } = event;
      if (!dataTransfer) return;
      flight = null;
      const carried = readReferenceDrag(dataTransfer);
      const element = asElement(event.target);
      const source = element?.closest<HTMLElement>(LINKABLE);
      const passage = selectedPassage(panel.current);
      if (carried) {
        flight = { kind: 'references', references: [carried] };
      } else if (source && source === element && madeDraggable.has(source)) {
        const reference = referenceOf(source);
        if (!reference) return;
        startReferenceDrag(dataTransfer, reference);
        flight = { kind: 'references', references: [reference] };
      } else if (passage && element && passage.range.intersectsNode(element)) {
        flight = { kind: 'text', text: passage.text };
      }
    };
    const targetUnder = (event: DragEvent): DirectionTarget | null => {
      if (!flight) return null;
      const target = targetOf(asElement(event.target));
      return target && !isSelfDrop(flight, target) ? target : null;
    };
    const onDragOver = (event: DragEvent) => {
      const target = targetUnder(event);
      const open = target && !latest.current.disabled;
      markDrop(open ? target.element : null);
      if (!target) return;
      // The Canvas would otherwise read a chat passage as a broken asset.
      event.stopPropagation();
      if (!open) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const onDrop = (event: DragEvent) => {
      const source = flight;
      const target = targetUnder(event);
      land();
      if (!source || !target) return;
      event.preventDefault();
      event.stopPropagation();
      if (!latest.current.disabled) latest.current.onDirect(source, target);
    };

    document.addEventListener('pointerover', point, { signal, passive: true });
    document.addEventListener('focusin', point, { signal });
    document.addEventListener('pointerdown', onPointerDown, { capture: true, signal });
    // Bubble phase: a source that sets its own reference has done so by now.
    document.addEventListener('dragstart', onDragStart, { signal });
    document.addEventListener('dragover', onDragOver, { capture: true, signal });
    document.addEventListener('drop', onDrop, { capture: true, signal });
    document.addEventListener('dragend', land, { capture: true, signal });
    return () => {
      control.abort();
      link(null);
      land();
      if (pointerHost === host) pointerHost = null;
    };
  }, [panel]);
}
