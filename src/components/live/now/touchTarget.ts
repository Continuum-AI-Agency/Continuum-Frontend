// A finger's target on a touch screen (WCAG 2.5.5): 44 x 44 CSS px under a coarse pointer, while a
// mouse keeps the compact control exactly as drawn. The floor is px, never rem: the root font is
// 14.5px on most of the ladder, so `size-11` would paint at 39.9px. Desktop (a fine pointer) never
// matches these classes, so its visuals do not change.

/** The control itself grows to 44 x 44 under a coarse pointer (icon buttons, menu rows, inputs). */
export const COARSE_TAP = 'pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px]';

/**
 * For a control in a row of touching neighbours (window chips): it grows to 44px wide and paints
 * 32px tall, and an invisible pad centred on it carries the hit box to 44px tall, so the row stays
 * one slim line and no pad reaches into a neighbour.
 */
export const COARSE_TAP_IN_ROW =
  "relative pointer-coarse:min-h-[32px] pointer-coarse:min-w-[44px] pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:top-1/2 pointer-coarse:after:h-[44px] pointer-coarse:after:-translate-y-1/2 pointer-coarse:after:content-['']";
