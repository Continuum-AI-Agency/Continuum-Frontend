// The Live pages own their scroll (as the Home did): the app shell gives each a fixed-height
// content box. Plain constants, importable from server and client components alike.
export const LIVE_PAGE_FRAME =
  'h-[var(--app-content-h)] min-h-[var(--workspace-min-height,600px)] w-full min-w-0 overflow-y-auto overscroll-contain bg-background';
export const LIVE_PAGE_INNER = 'mx-auto w-full max-w-[1680px] px-[var(--card-pad)] pt-5';
