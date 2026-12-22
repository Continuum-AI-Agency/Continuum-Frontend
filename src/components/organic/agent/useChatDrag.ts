import { type RefObject, useCallback, useEffect, useRef } from 'react';
import type { StudioNode } from '@/StudioCanvas/types';
import type { OrganicCalendarDraft } from '../primitives/types';
import { clearDirectionDrop, directionDropAt } from './direction/useDirectionDom';

export type ChatSelection =
  | { kind: 'canvas'; nodes: StudioNode[]; roomId?: string }
  | { kind: 'planner'; drafts: OrganicCalendarDraft[] };

export type ChatTarget = {
  panel: HTMLElement;
  attach: (selection: ChatSelection) => void;
};

// React Flow and Planner both capture the pointer, so event.target stays on the
// source. Remember where it was released before either library commits a move.
export function useChatDrag(target?: RefObject<ChatTarget | null>) {
  const tracking = useRef<AbortController | null>(null);
  const released = useRef<ChatTarget | null>(null);
  const cancel = useCallback(() => {
    tracking.current?.abort();
    tracking.current = null;
    released.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);

  const start = useCallback(() => {
    cancel();
    const panel = target?.current?.panel;
    if (!panel) return;
    const control = new AbortController();
    tracking.current = control;
    const { signal } = control;
    const inside = ({ clientX, clientY }: MouseEvent) => {
      const rect = panel.getBoundingClientRect();
      return (
        target?.current?.panel === panel &&
        rect.width > 0 &&
        rect.height > 0 &&
        clientX >= rect.left &&
        clientX < rect.right &&
        clientY >= rect.top &&
        clientY < rect.bottom
      );
    };
    const move = (event: MouseEvent) => {
      const inChat = inside(event);
      panel.toggleAttribute('data-chat-drop', inChat);
      if (inChat) clearDirectionDrop();
      else directionDropAt(event);
    };
    const release = (event: MouseEvent) => {
      released.current = inside(event) ? (target?.current ?? null) : directionDropAt(event);
      control.abort();
    };
    signal.addEventListener('abort', () => {
      panel.removeAttribute('data-chat-drop');
      clearDirectionDrop();
    });
    window.addEventListener('pointermove', move, { capture: true, signal });
    window.addEventListener('pointerup', release, { capture: true, signal });
    window.addEventListener('mouseup', release, { capture: true, signal });
    window.addEventListener('pointercancel', cancel, { capture: true, signal });
    window.addEventListener('blur', cancel, { signal });
  }, [target, cancel]);

  const finish = useCallback(() => {
    const drop = released.current;
    cancel();
    return drop;
  }, [cancel]);
  return { start, finish, cancel, released };
}
