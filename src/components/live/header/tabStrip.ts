// The phone's tab strip (navigation v2, NV6 a, screen 09): Ahora stays fixed, the tabs people made
// scroll sideways beside it, and «+N» says how many of them are out of view, so the reader sees
// there are more without opening anything.

export type Span = { left: number; right: number };

/** A sub-pixel overhang still reads as in view. */
const EDGE_SLACK_PX = 1;

/**
 * How many tabs are not wholly inside the strip's visible span (the "+N" count). Before the strip
 * is laid out (no width) every tab counts, so the count never claims they are all in sight.
 */
export function tabsOutOfView(tabs: readonly Span[], view: Span): number {
  if (view.right - view.left <= 0) return tabs.length;
  return tabs.filter(
    (tab) => tab.left < view.left - EDGE_SLACK_PX || tab.right > view.right + EDGE_SLACK_PX,
  ).length;
}

/** The spans of a strip's tabs and of its viewport, in the same (viewport) coordinates. */
export function measureStrip(strip: HTMLElement): { tabs: Span[]; view: Span } {
  const box = strip.getBoundingClientRect();
  const tabs = [...strip.querySelectorAll<HTMLElement>('[role="tab"]')].map((tab) => {
    const rect = tab.getBoundingClientRect();
    return { left: rect.left, right: rect.right };
  });
  return { tabs, view: { left: box.left, right: box.right } };
}
