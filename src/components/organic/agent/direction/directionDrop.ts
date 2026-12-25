import type { ChatTarget } from '../useChatDrag';

// The drop marker and the live drop resolver, kept apart from the reference builders so the
// Planner's and Canvas's drag hooks stay light on first load. useDirectionDom registers the
// resolver, and it only mounts with the chat panel, so with no chat there is never a drop.

const DROP = 'data-direction-drop';

type DropPoint = { clientX: number; clientY: number };
type DropResolver = (point: DropPoint) => ChatTarget | null;

let marked: HTMLElement | null = null;
let resolver: DropResolver | null = null;

export function markDirectionDrop(element: HTMLElement | null): void {
  if (marked === element) return;
  marked?.removeAttribute(DROP);
  element?.setAttribute(DROP, '');
  marked = element;
}

/** Makes `resolve` answer pointer drops; the returned function withdraws it. */
export function registerDirectionDrop(resolve: DropResolver): () => void {
  resolver = resolve;
  return () => {
    if (resolver === resolve) resolver = null;
  };
}

/**
 * Where a React Flow or dnd-kit pointer drag would direct the agent. `useChatDrag` asks this when
 * the pointer is outside the chat, and then undoes the move as it does for a drop on the chat.
 */
export function directionDropAt(point: DropPoint): ChatTarget | null {
  const target = resolver?.(point) ?? null;
  markDirectionDrop(target?.panel ?? null);
  return target;
}

export function clearDirectionDrop(): void {
  markDirectionDrop(null);
}
