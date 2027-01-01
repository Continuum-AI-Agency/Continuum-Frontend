// The menu's own glyphs, in one place so a change of the owner's pick is a one-line change.
//
// Live is `chispa_doble` (owner, 2026-12-31 evening): an open ring of about 290° with a four-point
// spark in its gap at the top right and a small second spark just outside it, on the 24 grid,
// stroked in currentColor (monochrome, like the other rail glyphs). To change it, paste the new
// inner SVG markup into LIVE_GLYPH. Crear is the painter's palette (final), the set's own `Palette`.

import { createIcon, type IconElement, Palette } from '@/components/icons';

/** `chispa_doble`: inner SVG markup on a 24×24 grid, stroked in currentColor. */
const LIVE_GLYPH =
  '<path d="M19.92 10.89A8 8 0 1 1 13.66 4.17"/><path d="M17.66 3.04C17.91 5.62 18.38 6.09 20.96 6.34C18.38 6.60 17.91 7.07 17.66 9.64C17.40 7.07 16.93 6.60 14.36 6.34C16.93 6.09 17.40 5.62 17.66 3.04Z"/><path d="M21.00 9.10C21.13 10.22 21.38 10.47 22.50 10.60C21.38 10.73 21.13 10.97 21.00 12.10C20.87 10.97 20.62 10.73 19.50 10.60C20.62 10.47 20.87 10.22 21.00 9.10Z"/>';

/**
 * Inner SVG markup (self-closing `<path>`, `<circle>`, `<rect>`, `<line>`, `<ellipse>`,
 * `<polyline>`) as the elements `createIcon` draws.
 */
export function glyphFromMarkup(markup: string): IconElement[] {
  const elements: IconElement[] = [];
  for (const [, tag, body] of markup.matchAll(/<([a-z]+)\s+([^>]*?)\s*\/>/g)) {
    if (!tag || body === undefined) continue;
    const attrs: Record<string, string> = {};
    for (const [, name, value] of body.matchAll(/([a-zA-Z-]+)="([^"]*)"/g)) {
      // React's names for SVG attributes: stroke-width is strokeWidth.
      if (name && value !== undefined)
        attrs[name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())] = value;
    }
    elements.push([tag, attrs]);
  }
  return elements;
}

/** Live, in the rail and the open menu. */
export const LiveIcon = createIcon('live', glyphFromMarkup(LIVE_GLYPH));

/** Crear: the painter's palette (owner, 2026-12-31, final). */
export const CreateIcon = Palette;
