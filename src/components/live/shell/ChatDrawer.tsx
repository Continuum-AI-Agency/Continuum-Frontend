'use client';

// The chat drawer left of the canvas: hidden it takes no width and no focus; shown it is as wide
// as the person left it (440 px the first time), and a handle on its right edge drags it between
// 320 and 640 px — or arrow keys step it 20 px. The width is a per-viewer convenience kept in
// localStorage; a phone draws the drawer over the canvas at its own width and has no handle.

import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useChatCopy } from '@/components/live/composer/copy';
import { useExplainLevels } from '@/components/live/share';
import { cn } from '@/lib/utils';

export const CHAT_WIDTH_KEY = 'continuum.live.chatWidth';
export const CHAT_WIDTH_MIN = 320;
export const CHAT_WIDTH_MAX = 640;
export const CHAT_WIDTH_DEFAULT = 440;
export const CHAT_WIDTH_STEP = 20;

export function clampChatWidth(width: number): number {
  if (!Number.isFinite(width)) return CHAT_WIDTH_DEFAULT;
  return Math.round(Math.min(CHAT_WIDTH_MAX, Math.max(CHAT_WIDTH_MIN, width)));
}

export function readChatWidth(): number {
  try {
    const raw = window.localStorage.getItem(CHAT_WIDTH_KEY);
    return raw == null ? CHAT_WIDTH_DEFAULT : clampChatWidth(Number(raw));
  } catch {
    return CHAT_WIDTH_DEFAULT;
  }
}

function writeChatWidth(width: number) {
  try {
    window.localStorage.setItem(CHAT_WIDTH_KEY, String(width));
  } catch {
    // Storage blocked (a private window): the drawer simply opens at the default width next time.
  }
}

type WidthStyle = CSSProperties & { '--live-chat-w': string };

export function ChatDrawer({ open, children }: { open: boolean; children: ReactNode }) {
  const { clientView } = useExplainLevels();
  const copy = useChatCopy();
  const shown = open && !clientView;
  // The server and the first paint draw the default; the stored width lands right after.
  const [width, setWidth] = useState(CHAT_WIDTH_DEFAULT);
  const [resizing, setResizing] = useState(false);
  const drag = useRef<{ x: number; width: number } | null>(null);

  useEffect(() => {
    setWidth(readChatWidth());
  }, []);

  const commit = (next: number) => {
    const clamped = clampChatWidth(next);
    setWidth(clamped);
    writeChatWidth(clamped);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = { x: event.clientX, width };
    setResizing(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    setWidth(clampChatWidth(drag.current.width + event.clientX - drag.current.x));
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    commit(drag.current.width + event.clientX - drag.current.x);
    drag.current = null;
    setResizing(false);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? CHAT_WIDTH_STEP * 3 : CHAT_WIDTH_STEP;
    const next =
      event.key === 'ArrowRight'
        ? width + step
        : event.key === 'ArrowLeft'
          ? width - step
          : event.key === 'Home'
            ? CHAT_WIDTH_MIN
            : event.key === 'End'
              ? CHAT_WIDTH_MAX
              : null;
    if (next == null) return;
    event.preventDefault();
    commit(next);
  };

  const style: WidthStyle = { '--live-chat-w': `${width}px` };
  return (
    <div
      className={cn(
        'relative shrink-0 overflow-hidden bg-background',
        !resizing &&
          'transition-[width] duration-[450ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none',
        // A phone draws it over the canvas instead of beside it.
        'max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-40 max-md:shadow-xl',
        shown ? 'w-[var(--live-chat-w)] border-r border-border max-md:w-[min(20rem,100vw)]' : 'w-0',
      )}
      data-open={shown ? 'true' : 'false'}
      data-resizing={resizing ? 'true' : undefined}
      data-testid="live-chat-drawer"
      data-width={width}
      inert={!shown}
      style={style}
    >
      <div className="h-full w-[var(--live-chat-w)] max-md:w-[min(20rem,100vw)]">{children}</div>
      {shown ? (
        // biome-ignore lint/a11y/useSemanticElements: a draggable splitter is a focusable separator; <hr> cannot take focus or a pointer drag
        <div
          aria-label={copy.resizeChat}
          aria-orientation="vertical"
          aria-valuemax={CHAT_WIDTH_MAX}
          aria-valuemin={CHAT_WIDTH_MIN}
          aria-valuenow={width}
          className="absolute inset-y-0 right-0 z-10 hidden w-1.5 cursor-col-resize touch-none bg-transparent transition-colors hover:bg-primary/30 focus-visible:bg-primary/40 focus-visible:outline-none data-[resizing=true]:bg-primary/40 md:block"
          data-resizing={resizing ? 'true' : undefined}
          data-testid="live-chat-resizer"
          onKeyDown={onKeyDown}
          onPointerCancel={onPointerUp}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          role="separator"
          tabIndex={0}
        />
      ) : null}
    </div>
  );
}
