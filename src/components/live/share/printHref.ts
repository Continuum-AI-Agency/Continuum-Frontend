// The print view of a canvas (Now when there is no id), apart from the print canvas itself so a
// menu that links to it does not load the print view.
export function livePrintHref(canvasId: string | null): string {
  if (!canvasId) return '/dashboard/print';
  return `/dashboard/print?${new URLSearchParams({ canvasId }).toString()}`;
}
