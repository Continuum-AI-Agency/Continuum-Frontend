// The Live web stylesheets are generated from the one token source (@continuum/contracts
// live/tokens.ts). This test fails when a generated file drifts from it; run it with
// UPDATE_LIVE_TOKENS=1 to rewrite them:
//   - tokens.generated.css: every --live-* variable, light/dark/system, reduced motion.
//   - archetypes/archetypes.module.css, between the @generated markers: the series slots on
//     `.palette`, so a surface that never loads the shell (a shared page, the gallery) still paints.
import { describe, expect, it } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  LIVE_WEB_TOKENS_HEADER,
  type LiveTheme,
  liveWebColorVariables,
  renderLiveCssBlock,
  renderLiveWebTokensCss,
} from '@continuum/contracts';

const HERE = import.meta.dir;
const TOKENS_CSS = join(HERE, 'tokens.generated.css');
const ARCHETYPES_CSS = join(HERE, 'archetypes/archetypes.module.css');
const START = '/* @generated live-series:start */';
const END = '/* @generated live-series:end */';
const UPDATE = process.env.UPDATE_LIVE_TOKENS === '1';

function seriesVars(theme: LiveTheme): Record<string, string> {
  return Object.fromEntries(
    Object.entries(liveWebColorVariables(theme)).filter(([name]) =>
      name.startsWith('--live-series-'),
    ),
  );
}

const IGNORE_GLOBAL =
  '/* biome-ignore lint/correctness/noUnknownPseudoClass: :global is CSS Modules syntax (the theme lives on <html>) */';

/** The series block of archetypes.module.css, markers included. */
function renderSeriesModuleRegion(): string {
  const dark = seriesVars('dark');
  return [
    START,
    LIVE_WEB_TOKENS_HEADER,
    renderLiveCssBlock('.palette', seriesVars('light')),
    IGNORE_GLOBAL,
    renderLiveCssBlock(':global(.dark) .palette', dark),
    IGNORE_GLOBAL,
    renderLiveCssBlock(':global([data-theme="dark"]) .palette', dark),
    '@media (prefers-color-scheme: dark) {',
    `  ${IGNORE_GLOBAL}`,
    renderLiveCssBlock(':global(:root:not([data-theme]):not(.light)) .palette', dark, '  '),
    '}',
    END,
  ].join('\n');
}

function withRegion(source: string): string {
  const start = source.indexOf(START);
  const end = source.indexOf(END);
  if (start < 0 || end < start)
    throw new Error('archetypes.module.css lost its @generated markers');
  return source.slice(0, start) + renderSeriesModuleRegion() + source.slice(end + END.length);
}

describe('Live generated token stylesheets', () => {
  it('tokens.generated.css is the rendered token source', () => {
    const expected = renderLiveWebTokensCss();
    if (UPDATE) writeFileSync(TOKENS_CSS, expected);
    expect(readFileSync(TOKENS_CSS, 'utf8')).toBe(expected);
  });

  it("archetypes.module.css's series region is the rendered token source", () => {
    const current = readFileSync(ARCHETYPES_CSS, 'utf8');
    const expected = withRegion(current);
    if (UPDATE && expected !== current) writeFileSync(ARCHETYPES_CSS, expected);
    expect(readFileSync(ARCHETYPES_CSS, 'utf8')).toBe(expected);
  });

  it('the series region keeps the validated slots in order', () => {
    const region = renderSeriesModuleRegion();
    expect(region).toContain('.palette {\n  --live-series-1: #2a78d6;');
    expect(region).toContain('--live-series-5: #d55181;');
  });
});
