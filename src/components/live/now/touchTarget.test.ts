// The touch-target classes compiled by the real Tailwind: under a coarse pointer the hit box is at
// least 44 x 44 CSS px (the control's own floor, or the invisible pad centred on it), and not one
// rule lands outside `@media (pointer: coarse)`, so a mouse sees the control exactly as drawn.
// The render tests of each surface pin that its small controls carry these classes.

import { describe, expect, it } from 'bun:test';
import { compile } from '@tailwindcss/node';
import { COARSE_TAP, COARSE_TAP_IN_ROW } from './touchTarget';

const COARSE = '@media (pointer: coarse)';

async function compiled(classes: string): Promise<{ coarse: string; fine: string }> {
  const tw = await compile('@import "tailwindcss/theme";\n@import "tailwindcss/utilities";', {
    base: process.cwd(),
    onDependency: () => {},
  });
  const css = tw.build(classes.split(/\s+/).filter(Boolean));
  const start = css.indexOf(COARSE);
  expect(start).toBeGreaterThan(-1);
  // The coarse block runs to the brace that closes it.
  let depth = 0;
  let end = css.indexOf('{', start);
  for (; end < css.length; end++) {
    if (css[end] === '{') depth++;
    if (css[end] === '}' && --depth === 0) break;
  }
  const coarse = css.slice(start, end + 1);
  const fine = (css.slice(0, start) + css.slice(end + 1))
    .replace(/@layer properties[\s\S]*$/, '')
    .replace(/@property[\s\S]*?\}/g, '');
  return { coarse, fine };
}

/** The px a declaration sets in a block, matched on the selector part and the property. */
function px(block: string, selectorPart: RegExp, property: string): number {
  const rules = [...block.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const values = rules
    .filter(([, selector]) => selectorPart.test(selector ?? ''))
    .flatMap(([, , body]) => [
      ...(body ?? '').matchAll(new RegExp(`(?:^|;|\\s)${property}:\\s*(\\d+)px`, 'g')),
    ])
    .map((match) => Number(match[1]));
  return values.length ? Math.max(...values) : 0;
}

describe('a finger-sized target on a touch screen', () => {
  it('COARSE_TAP floors the control itself at 44 x 44 px, under a coarse pointer only', async () => {
    const { coarse, fine } = await compiled(COARSE_TAP);
    expect(px(coarse, /min-h/, 'min-height')).toBeGreaterThanOrEqual(44);
    expect(px(coarse, /min-w/, 'min-width')).toBeGreaterThanOrEqual(44);
    expect(
      fine
        .trim()
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .trim(),
    ).toBe('');
  });

  it('COARSE_TAP_IN_ROW paints 44 wide and pads the hit box to 44 tall, under a coarse pointer only', async () => {
    const { coarse, fine } = await compiled(COARSE_TAP_IN_ROW);
    expect(px(coarse, /min-w/, 'min-width')).toBeGreaterThanOrEqual(44);
    const painted = px(coarse, /min-h/, 'min-height');
    const pad = px(coarse, /::after/, 'height');
    expect(Math.max(painted, pad)).toBeGreaterThanOrEqual(44);
    // The pad spans the chip's own width, never into the chip beside it.
    expect(coarse).toMatch(/::after[^{]*\{[^}]*inset-inline:\s*0/);
    // `relative` anchors the pad; it is the one rule a mouse also gets, and it draws nothing.
    expect(
      fine
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\.relative\s*\{\s*position:\s*relative;\s*\}/, '')
        .trim(),
    ).toBe('');
  });
});
