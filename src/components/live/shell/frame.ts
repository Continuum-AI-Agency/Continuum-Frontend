// The Live pages own their scroll (as the Home did): the app shell gives each a fixed-height
// content box. Plain constants, importable from server and client components alike.
export const LIVE_PAGE_FRAME =
  'h-[var(--app-content-h)] min-h-[var(--workspace-min-height,600px)] w-full min-w-0 overflow-y-auto overscroll-contain bg-background';
export const LIVE_PAGE_INNER = 'mx-auto w-full max-w-[1680px] px-[var(--card-pad)] pt-5';
/**
 * V3.1 — the Live page itself is one screen on desktop (the demo): it fills the content box and
 * never scrolls; only a module's body does. Below md it stacks and the page scrolls.
 */
export const LIVE_STAGE_FRAME =
  'h-[var(--app-content-h)] min-h-[var(--workspace-min-height,600px)] w-full min-w-0 overflow-y-auto overscroll-contain bg-background md:overflow-hidden';
/** The demo's dotted canvas (`--dot`): a 20px grid of primary-tinted dots. */
export const LIVE_CANVAS_DOTS =
  'bg-[radial-gradient(color-mix(in_oklab,var(--color-primary)_13%,transparent)_1px,transparent_1.3px)] bg-[length:20px_20px]';
