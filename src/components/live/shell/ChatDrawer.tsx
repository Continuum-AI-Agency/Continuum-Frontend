'use client';

// The chat drawer left of the canvas: hidden it takes no width and no focus; shown it is as wide
// as the person left it (440 px the first time), and a handle on its right edge drags it between
// 320 and 640 px — or arrow keys step it 20 px. The width is a per-viewer convenience kept in
// localStorage.
//
// A phone (below md) draws the same element as a bottom sheet instead (../mobile/ChatSheet): a
// peek bar with an input while closed, a modal sheet over the one-column page while open. The
// conversation is one LiveChat in both, so crossing the breakpoint never loses it, and the
// desktop markup is exactly what it was.

import { useTranslations } from 'next-intl';
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { useChatCopy } from '@/components/live/composer/copy';
import {
  PeekBar,
  SheetGrip,
  useKeyboardInset,
  useSheetModal,
  useVerticalDrag,
} from '@/components/live/mobile/ChatSheet';
import { dragCloses } from '@/components/live/mobile/sheetBehavior';
import { useIsMobile } from '@/hooks/use-mobile';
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

/**
 * The classes the sheet adds to LiveChat's own controls on a phone: 44px touch targets and a 16px
 * composer (smaller text makes iOS zoom the page on focus). LiveChat itself stays as it is.
 */
const PHONE_CHAT_TOUCH =
  '[&_[data-testid=live-chat-panel]>header_button]:min-h-11 [&_[data-testid=live-chat-panel]>header_button]:min-w-11 [&_[data-testid=live-chat-form]_button]:size-11 [&_[data-testid=live-chat-form]_textarea]:text-base';

export function ChatDrawer({
  open,
  children,
  onOpenChange,
  onAsk,
}: {
  open: boolean;
  children: ReactNode;
  /** The phone's sheet opens and closes itself (peek bar, grip, Esc, a drag). */
  onOpenChange?: (open: boolean) => void;
  /** A question typed in the phone's peek bar, handed to the chat like any other. */
  onAsk?: (text: string) => void;
}) {
  const copy = useChatCopy();
  const t = useTranslations('dashboard');
  const phone = useIsMobile();
  const sheetId = useId();
  const sheet = useRef<HTMLDivElement>(null);
  const peekOpen = useRef<HTMLButtonElement>(null);
  const setOpen = useCallback((next: boolean) => onOpenChange?.(next), [onOpenChange]);
  const close = useCallback(() => setOpen(false), [setOpen]);
  const keyboard = useKeyboardInset(phone);
  const sheetDrag = useVerticalDrag((dy, ms) => {
    if (dragCloses(dy, ms)) close();
  });
  const onSheetKeyDown = useSheetModal({
    sheet,
    shown: open,
    enabled: phone,
    fallbackFocus: peekOpen,
    onClose: close,
  });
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
  // The sheet follows a finger pulling it down, and snaps (or closes) on release.
  const sheetStyle: CSSProperties & { '--live-kb': string } = {
    '--live-kb': `${keyboard}px`,
    bottom: keyboard,
    ...(sheetDrag.dy > 0 ? { transform: `translateY(${sheetDrag.dy}px)` } : {}),
  };
  return (
    <>
      {phone && open ? (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 touch-none bg-foreground/30"
          data-testid="live-mobile-sheet-backdrop"
          onClick={close}
        />
      ) : null}
      {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: the label is set only with role="dialog" (a phone); the desktop drawer has neither */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: on a phone it is a dialog whose keys trap focus and close it; the desktop drawer has no handler */}
      <div
        aria-label={phone ? t('live_mobile_sheet_label') : undefined}
        aria-modal={phone && open ? true : undefined}
        className={
          phone
            ? cn(
                'fixed inset-x-0 z-50 flex h-[min(92dvh,calc(100dvh-var(--live-kb,0px)-env(safe-area-inset-top)-0.5rem))] flex-col overflow-hidden rounded-t-2xl border-t border-border bg-background pb-[env(safe-area-inset-bottom)] shadow-xl',
                !sheetDrag.dragging &&
                  'transition-transform duration-[450ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none',
                open ? 'translate-y-0' : 'translate-y-full',
                PHONE_CHAT_TOUCH,
              )
            : cn(
                'relative shrink-0 overflow-hidden bg-background',
                !resizing &&
                  'transition-[width] duration-[450ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none',
                // A phone draws it over the canvas instead of beside it.
                'max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-40 max-md:shadow-xl',
                open
                  ? 'w-[var(--live-chat-w)] border-r border-border max-md:w-[min(20rem,100vw)]'
                  : 'w-0',
              )
        }
        data-layout={phone ? 'sheet' : undefined}
        data-open={open ? 'true' : 'false'}
        data-resizing={resizing ? 'true' : undefined}
        data-testid="live-chat-drawer"
        data-width={width}
        id={phone ? sheetId : undefined}
        inert={!open}
        // The closed drawer's inert is its own (lib/system/strandedLock KEEP_INERT_ATTRIBUTE):
        // the app's stranded-lock guard must not lift it.
        data-keep-inert=""
        onKeyDown={phone ? onSheetKeyDown : undefined}
        ref={sheet}
        role={phone ? 'dialog' : undefined}
        style={phone ? { ...style, ...sheetStyle } : style}
      >
        {phone ? <SheetGrip drag={sheetDrag} onClose={close} /> : null}
        <div
          className={
            phone ? 'min-h-0 flex-1' : 'h-full w-[var(--live-chat-w)] max-md:w-[min(20rem,100vw)]'
          }
        >
          {children}
        </div>
        {open && !phone ? (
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
      {phone && !open ? (
        <PeekBar
          keyboard={keyboard}
          onAsk={onAsk}
          onOpen={() => setOpen(true)}
          openButton={peekOpen}
          sheetId={sheetId}
        />
      ) : null}
    </>
  );
}
