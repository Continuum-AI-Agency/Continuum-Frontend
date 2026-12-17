'use client';

// The phone's way to talk to Jaina: the conversation lives in a bottom sheet over the one-column
// page. Closed, a peek bar sits at the bottom with its own input (a question sent from it opens
// the sheet, as any question handed to the chat does) and a button to open it; pushing the bar up
// opens it too. Open, the sheet is a modal: a grip on top closes it on tap or when pulled down,
// Esc closes it, Tab stays inside, and focus goes back to where it was. Both sit above the
// on-screen keyboard (--live-kb) and inside the safe areas. Every control is at least 44px.
// The shell's ChatDrawer draws these pieces around the one LiveChat it mounts, so the
// conversation is the same element on a phone and on a desktop.

import { useTranslations } from 'next-intl';
import {
  type FormEvent,
  type PointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { ChevronUp, Send } from '@/components/icons';
import {
  dragOpens,
  initialFocusIn,
  keyboardInset,
  SHEET_TAP_SLOP_PX,
  trapTab,
} from './sheetBehavior';

/** The px of the viewport the on-screen keyboard covers while `active`; 0 otherwise. */
export function useKeyboardInset(active: boolean): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const visual = typeof window === 'undefined' ? null : window.visualViewport;
    if (!active || !visual) {
      setInset(0);
      return;
    }
    const measure = () => setInset(keyboardInset(window.innerHeight, visual));
    measure();
    visual.addEventListener('resize', measure);
    visual.addEventListener('scroll', measure);
    return () => {
      visual.removeEventListener('resize', measure);
      visual.removeEventListener('scroll', measure);
    };
  }, [active]);
  return inset;
}

type VerticalDrag = {
  /** Px dragged so far (positive is down); 0 when not dragging. */
  dy: number;
  dragging: boolean;
  /** True once after a drag that moved: the click that follows it is not a tap. */
  takeMoved: () => boolean;
  handlers: {
    onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    onPointerMove: (event: PointerEvent<HTMLElement>) => void;
    onPointerUp: (event: PointerEvent<HTMLElement>) => void;
    onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
  };
};

/** Follows one pointer up and down, and says on release how far and how fast it went. */
export function useVerticalDrag(onRelease: (dy: number, ms: number) => void): VerticalDrag {
  const start = useRef<{ y: number; at: number } | null>(null);
  const moved = useRef(false);
  const [dy, setDy] = useState(0);
  const [dragging, setDragging] = useState(false);
  const release = useRef(onRelease);
  release.current = onRelease;

  const end = (event: PointerEvent<HTMLElement>, cancelled: boolean) => {
    const from = start.current;
    if (!from) return;
    start.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId))
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    setDragging(false);
    setDy(0);
    if (!cancelled) release.current(event.clientY - from.y, performance.now() - from.at);
  };

  return {
    dy,
    dragging,
    takeMoved: () => {
      const was = moved.current;
      moved.current = false;
      return was;
    },
    handlers: {
      onPointerDown: (event) => {
        start.current = { y: event.clientY, at: performance.now() };
        moved.current = false;
      },
      onPointerMove: (event) => {
        const from = start.current;
        if (!from) return;
        const next = event.clientY - from.y;
        if (!moved.current && Math.abs(next) > SHEET_TAP_SLOP_PX) {
          moved.current = true;
          setDragging(true);
          // Captured only once it is a drag, so a tap still reaches an input and focuses it.
          event.currentTarget.setPointerCapture?.(event.pointerId);
        }
        if (moved.current) setDy(next);
      },
      onPointerUp: (event) => end(event, false),
      onPointerCancel: (event) => end(event, true),
    },
  };
}

/**
 * The open sheet as a modal: focus moves in when it opens (the composer first) and back out when
 * it closes; Tab cycles inside; Esc closes. Returns the keydown handler for the sheet element.
 */
export function useSheetModal({
  sheet,
  shown,
  enabled,
  fallbackFocus,
  onClose,
}: {
  sheet: RefObject<HTMLElement | null>;
  shown: boolean;
  enabled: boolean;
  fallbackFocus: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const returnTo = useRef<HTMLElement | null>(null);
  const wasShown = useRef(false);
  useEffect(() => {
    if (!enabled) return;
    if (shown && !wasShown.current) {
      const active = document.activeElement;
      returnTo.current = active instanceof HTMLElement ? active : null;
      const container = sheet.current;
      if (container) initialFocusIn(container)?.focus({ preventScroll: true });
    } else if (!shown && wasShown.current) {
      // Safari does not focus a tapped button, so "what had focus" is often the body: then the
      // peek bar's open button takes it.
      const held = returnTo.current;
      const back = held?.isConnected && held !== document.body ? held : fallbackFocus.current;
      back?.focus({ preventScroll: true });
      returnTo.current = null;
    }
    wasShown.current = shown;
  }, [enabled, shown, sheet, fallbackFocus]);

  return useCallback(
    (event: {
      key: string;
      shiftKey: boolean;
      target: EventTarget;
      defaultPrevented: boolean;
      preventDefault: () => void;
    }) => {
      const container = sheet.current;
      // Keys from a popover portalled out of the sheet bubble here through React; leave them be.
      if (!enabled || !shown || !container || !(event.target instanceof Node)) return;
      if (!container.contains(event.target)) return;
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        onClose();
        return;
      }
      trapTab(event, container);
    },
    [enabled, shown, sheet, onClose],
  );
}

/** The bar on top of the open sheet: tap it or pull it down to close. */
export function SheetGrip({ drag, onClose }: { drag: VerticalDrag; onClose: () => void }) {
  const t = useTranslations('dashboard');
  return (
    <button
      aria-label={t('live_mobile_sheet_close')}
      className="flex h-11 w-full shrink-0 cursor-grab touch-none items-center justify-center focus-visible:outline-2 focus-visible:outline-primary"
      data-testid="live-mobile-sheet-grip"
      onClick={() => {
        if (!drag.takeMoved()) onClose();
      }}
      type="button"
      {...drag.handlers}
    >
      <span aria-hidden="true" className="h-1 w-10 rounded-full bg-muted-foreground/40" />
    </button>
  );
}

/** Closed, the sheet is this bar: an input to ask from, and a way to open the conversation. */
export function PeekBar({
  sheetId,
  keyboard,
  openButton,
  onOpen,
  onAsk,
}: {
  sheetId: string;
  keyboard: number;
  openButton: RefObject<HTMLButtonElement | null>;
  onOpen: () => void;
  onAsk?: (text: string) => void;
}) {
  const t = useTranslations('dashboard');
  const [text, setText] = useState('');
  const drag = useVerticalDrag((dy, ms) => {
    if (dragOpens(dy, ms)) onOpen();
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const question = text.trim();
    if (!question) return;
    setText('');
    if (onAsk) onAsk(question);
    else onOpen();
  };
  return (
    <div
      className="fixed inset-x-0 z-40 border-t border-border bg-background px-3 pt-1 pb-[max(env(safe-area-inset-bottom),0.5rem)] shadow-[0_-8px_24px_-16px_color-mix(in_oklab,var(--color-foreground)_35%,transparent)]"
      data-testid="live-mobile-peek"
      style={{ bottom: keyboard }}
      {...drag.handlers}
    >
      <span
        aria-hidden="true"
        className="mx-auto mb-1 block h-1 w-10 rounded-full bg-muted-foreground/40"
      />
      <form className="flex items-center gap-1.5" onSubmit={submit}>
        <button
          aria-controls={sheetId}
          aria-expanded={false}
          aria-label={t('live_mobile_peek_open')}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
          data-testid="live-mobile-peek-open"
          onClick={() => {
            if (!drag.takeMoved()) onOpen();
          }}
          ref={openButton}
          type="button"
        >
          <ChevronUp aria-hidden="true" className="size-5" />
        </button>
        <input
          aria-label={t('live_mobile_peek_placeholder')}
          className="h-11 min-w-0 flex-1 rounded-full border border-border bg-muted/40 px-4 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-primary/60 focus-visible:outline-none"
          data-testid="live-mobile-peek-input"
          enterKeyHint="send"
          onChange={(event) => setText(event.target.value)}
          placeholder={t('live_mobile_peek_placeholder')}
          value={text}
        />
        <button
          aria-label={t('live_mobile_peek_send')}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40 motion-reduce:transition-none"
          data-testid="live-mobile-peek-send"
          disabled={!text.trim()}
          type="submit"
        >
          <Send aria-hidden="true" className="size-4" />
        </button>
      </form>
    </div>
  );
}
