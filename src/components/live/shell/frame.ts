// The Live pages own their scroll (as the Home did): the app shell gives each a fixed-height
// content box. Plain constants, importable from server and client components alike.
import type { LiveBackdrop } from '../backdrop/liveBackdrop';

export const LIVE_PAGE_FRAME =
  'h-[var(--app-content-h)] min-h-[var(--workspace-min-height,600px)] w-full min-w-0 overflow-y-auto overscroll-contain bg-background';
export const LIVE_PAGE_INNER = 'mx-auto w-full max-w-[1680px] px-[var(--card-pad)] pt-5';
/**
 * V3.1 — the Live page itself is one screen on desktop (the demo): it fills the content box and
 * never scrolls; only a module's body does. Below md it stacks and the page scrolls.
 */
export const LIVE_STAGE_FRAME =
  'h-[var(--app-content-h)] min-h-[var(--workspace-min-height,600px)] w-full min-w-0 overflow-y-auto overscroll-contain bg-background md:overflow-hidden';
/**
 * The Live canvas backdrop, one of four the person picks in the header "⋯" menu
 * (backdrop/liveBackdrop.ts). It is a layer of its own behind the canvas content: the host
 * isolates a stacking context so the layer sits above the canvas colour and below everything else.
 * Each backdrop's classes key on the layer's `data-live-backdrop`, so the boot script can switch
 * it before first paint without React. Grain and stars are static tiles from
 * scripts/live/backdrop-assets.mjs used as masks, painted in a token colour; a mask image is only
 * fetched when its backdrop is the chosen one.
 */
export const LIVE_CANVAS_BACKDROP_HOST = 'isolate';
export const LIVE_BACKDROP_CLASSES: Readonly<Record<LiveBackdrop, string>> = {
  /** Liso: the canvas colour alone. */
  plain: '',
  /** Puntos finos: a 28px grid of 0.8px violet dots at 9%. */
  dots: 'data-[live-backdrop=dots]:bg-[radial-gradient(color-mix(in_oklab,var(--live-primary)_9%,transparent)_0.8px,transparent_1.1px)] data-[live-backdrop=dots]:bg-[length:28px_28px]',
  /** Grano fino: an almost invisible ink grain. */
  grain:
    'data-[live-backdrop=grain]:bg-[var(--live-ink)] data-[live-backdrop=grain]:[mask-image:url(/live/backdrop/grain.svg)] data-[live-backdrop=grain]:[mask-size:110px_110px] data-[live-backdrop=grain]:opacity-[0.05] dark:data-[live-backdrop=grain]:opacity-[0.035]',
  /**
   * Estrellas (owner pick 2B with 2C's constellations, 2026-12-28): stars you can see, 1-5px in
   * three brightnesses (stardust 1180px tile, ::before) and the bright ones with their glints
   * (starlight 1630px tile, ::after); two sizes so no grid ever shows. Violet in light, a pale
   * violet in dark (the Live violet mixed into the Live ink). The real constellations are drawn in
   * the canvas's empty bands by backdrop/LiveSky.tsx, and every module gets LIVE_SKY_HALO.
   */
  stars:
    "data-[live-backdrop=stars]:before:absolute data-[live-backdrop=stars]:before:inset-0 data-[live-backdrop=stars]:before:content-[''] data-[live-backdrop=stars]:before:bg-[var(--live-primary)] data-[live-backdrop=stars]:before:[mask-image:url(/live/backdrop/stardust.svg)] data-[live-backdrop=stars]:before:[mask-size:1180px_1180px] dark:data-[live-backdrop=stars]:before:bg-[color-mix(in_oklab,var(--live-primary)_35%,var(--live-ink))] data-[live-backdrop=stars]:after:absolute data-[live-backdrop=stars]:after:inset-0 data-[live-backdrop=stars]:after:content-[''] data-[live-backdrop=stars]:after:bg-[var(--live-primary)] data-[live-backdrop=stars]:after:[mask-image:url(/live/backdrop/starlight.svg)] data-[live-backdrop=stars]:after:[mask-size:1630px_1630px] dark:data-[live-backdrop=stars]:after:bg-[color-mix(in_oklab,var(--live-primary)_35%,var(--live-ink))]",
};
export const LIVE_BACKDROP_LAYER = [
  'pointer-events-none absolute inset-0 -z-10',
  ...Object.values(LIVE_BACKDROP_CLASSES),
].join(' ');

/**
 * Under "Estrellas", a soft halo of the canvas colour behind a module, a section title and the
 * lede, so no star sits under a number (owner pick 2B). Keyed on the backdrop layer the canvas
 * content follows, so it holds from the first paint (the boot script stamps the layer) and only
 * where that layer is.
 */
export const LIVE_SKY_HALO =
  '[[data-live-backdrop=stars]~*_&]:rounded-[var(--live-radius-lg)] [[data-live-backdrop=stars]~*_&]:bg-[color-mix(in_srgb,var(--live-canvas)_80%,transparent)] [[data-live-backdrop=stars]~*_&]:shadow-[0_0_14px_8px_color-mix(in_srgb,var(--live-canvas)_80%,transparent)]';
/** The same halo for a line of text (a section title): its own box only, no shadow to clip. */
export const LIVE_SKY_TEXT_HALO =
  '[[data-live-backdrop=stars]~*_&]:rounded-[var(--live-radius-sm)] [[data-live-backdrop=stars]~*_&]:bg-[var(--live-canvas)] [[data-live-backdrop=stars]~*_&]:[box-decoration-break:clone]';
