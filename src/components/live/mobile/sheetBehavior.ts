// The phone chat sheet's behaviour, kept apart from its markup so it can be tested on its own:
// which elements Tab cycles through while it is open, when a drag means "close" (or "open"), and
// how much of the viewport the on-screen keyboard covers. A sheet that is a modal must keep focus
// inside it; one that follows the finger must decide on release, not on every pixel.

/** What Tab can land on inside the sheet, in document order. */
const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function focusablesIn(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => !element.closest('[inert]') && element.getAttribute('aria-hidden') !== 'true',
  );
}

/**
 * Keeps Tab inside the container: from the last focusable it wraps to the first, and Shift+Tab
 * from the first wraps to the last. Returns true when it moved focus itself.
 */
export function trapTab(
  event: { key: string; shiftKey: boolean; preventDefault: () => void },
  container: HTMLElement,
): boolean {
  if (event.key !== 'Tab') return false;
  const items = focusablesIn(container);
  if (items.length === 0) {
    event.preventDefault();
    return true;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const active = container.ownerDocument.activeElement;
  const inside = active instanceof HTMLElement && container.contains(active);
  if (event.shiftKey && (active === first || !inside)) {
    event.preventDefault();
    last?.focus();
    return true;
  }
  if (!event.shiftKey && (active === last || !inside)) {
    event.preventDefault();
    first?.focus();
    return true;
  }
  return false;
}

/** The first place to put focus when the sheet opens: the composer, else the first control. */
export function initialFocusIn(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>('textarea') ?? focusablesIn(container)[0] ?? null;
}

/** A drag shorter than this is a tap. */
export const SHEET_TAP_SLOP_PX = 6;
/** Pulled down this far (or flicked down fast), the open sheet closes. */
export const SHEET_CLOSE_DISTANCE_PX = 96;
/** Pushed up this far (or flicked up fast) on the peek bar, the sheet opens. */
export const SHEET_OPEN_DISTANCE_PX = 40;
/** px per ms: a flick shorter than the distance still counts at this speed. */
export const SHEET_FLICK_SPEED = 0.5;

/** On release: does a downward drag of `dy` px over `ms` close the open sheet? */
export function dragCloses(dy: number, ms: number): boolean {
  if (dy <= SHEET_TAP_SLOP_PX) return false;
  return dy >= SHEET_CLOSE_DISTANCE_PX || dy / Math.max(ms, 1) >= SHEET_FLICK_SPEED;
}

/** On release: does an upward drag (negative `dy`) on the peek bar open the sheet? */
export function dragOpens(dy: number, ms: number): boolean {
  const up = -dy;
  if (up <= SHEET_TAP_SLOP_PX) return false;
  return up >= SHEET_OPEN_DISTANCE_PX || up / Math.max(ms, 1) >= SHEET_FLICK_SPEED;
}

/**
 * How many px of the layout viewport the on-screen keyboard covers: the layout height minus what
 * the visual viewport still shows below its top. Zero with no keyboard or no visualViewport.
 */
export function keyboardInset(
  layoutHeight: number,
  visual: { height: number; offsetTop: number } | null | undefined,
): number {
  if (!visual) return 0;
  return Math.max(0, Math.round(layoutHeight - visual.height - visual.offsetTop));
}
