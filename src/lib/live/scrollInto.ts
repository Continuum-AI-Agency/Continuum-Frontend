// Brings an element into view by scrolling only the one box that scrolls around it.
//
// `element.scrollIntoView` scrolls EVERY ancestor that can scroll, including the ones whose
// overflow is hidden. On desktop Live is one screen that never scrolls: its frame clips, and only
// the canvas (and the chat) scroll inside it. When a chat answer landed a module and Live called
// scrollIntoView to show it, the browser also scrolled the clipped frame: the top bar slid out of
// sight, the chat moved up and a blank band was left at the bottom until a reload (owner report,
// 2026-12-17). This scrolls the nearest box whose overflow is auto or scroll, and nothing else.

type Block = 'start' | 'center';

function scrollsY(node: Element): boolean {
  const { overflowY } = window.getComputedStyle(node);
  return (
    (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
    node.scrollHeight > node.clientHeight
  );
}

/** The nearest ancestor that scrolls vertically, or null when the page itself scrolls. */
export function scrollParentOf(element: Element): HTMLElement | null {
  let node = element.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    if (scrollsY(node)) return node;
    node = node.parentElement;
  }
  return null;
}

export function scrollIntoScroller(
  element: Element,
  { block = 'center', smooth = true }: { block?: Block; smooth?: boolean } = {},
): void {
  if (typeof window === 'undefined') return;
  const behavior: ScrollBehavior = smooth ? 'smooth' : 'auto';
  const box = element.getBoundingClientRect();
  const scroller = scrollParentOf(element);
  if (!scroller) {
    // A phone: the page scrolls, and the window is the only box to move.
    const top =
      window.scrollY + box.top - (block === 'center' ? (window.innerHeight - box.height) / 2 : 0);
    window.scrollTo({ top: Math.max(0, top), behavior });
    return;
  }
  const frame = scroller.getBoundingClientRect();
  const offset = box.top - frame.top;
  const top =
    scroller.scrollTop +
    offset -
    (block === 'center' ? (scroller.clientHeight - box.height) / 2 : 0);
  scroller.scrollTo({ top: Math.max(0, top), behavior });
}
