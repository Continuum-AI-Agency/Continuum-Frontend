type Rect = { x: number; y: number; width: number; height: number };

/** Whether a rect in canvas coordinates is wholly on screen in a pane at this viewport. */
export function isRectInView(
  rect: Rect,
  viewport: { x: number; y: number; zoom: number },
  pane: { width: number; height: number },
): boolean {
  const left = rect.x * viewport.zoom + viewport.x;
  const top = rect.y * viewport.zoom + viewport.y;
  return (
    left >= 0 &&
    top >= 0 &&
    left + rect.width * viewport.zoom <= pane.width &&
    top + rect.height * viewport.zoom <= pane.height
  );
}
