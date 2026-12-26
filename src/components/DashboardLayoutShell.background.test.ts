import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The shell paints two full-screen blended layers behind every dashboard page. An endless
// animation on them repaints the whole viewport for as long as a tab is open.

const css = readFileSync(join(import.meta.dir, '../app/globals.css'), 'utf8');
const shell = readFileSync(join(import.meta.dir, 'DashboardLayoutShell.tsx'), 'utf8');

const rule = (selector: string) => {
  const start = css.indexOf(`\n${selector} {`);
  expect(start, `globals.css declares ${selector}`).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('\n}', start));
};

describe('dashboard shell background', () => {
  it('is still painted by the shell', () => {
    expect(shell).toContain('className="particle-layer top"');
    expect(shell).toContain('className="particle-layer bottom"');
    for (const side of ['top', 'bottom']) {
      expect(rule(`.particle-layer.${side}`)).toContain('radial-gradient');
    }
  });

  it('never animates', () => {
    for (const selector of ['.particle-layer', '.particle-layer.top', '.particle-layer.bottom']) {
      expect(rule(selector)).not.toContain('animation');
    }
  });

  // The layers are 200% of the viewport, so without a position the bottom glows sit off screen.
  it('places its glows where the animation used to rest', () => {
    expect(rule('.particle-layer.top')).toMatch(
      /background-position:\s*0% 0%,\s*30% 20%,\s*60% 10%/,
    );
    expect(rule('.particle-layer.bottom')).toMatch(
      /background-position:\s*20% 100%,\s*70% 90%,\s*50% 96%/,
    );
  });
});
