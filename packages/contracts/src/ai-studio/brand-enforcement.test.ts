import { describe, expect, it } from 'bun:test';

import { type BrandMdTokens, brandMdTokensSchema } from '../onboarding/brand-md';
import {
  brandBookPieceKindSchema,
  brandEnforcementSchema,
  DEFAULT_BRAND_BOOK_PIECES,
  expandBrandBookPieces,
  pixelLogoGuard,
  renderForcedBrandBlock,
} from './brand-enforcement';

function makeTokens(overrides: Record<string, unknown> = {}): BrandMdTokens {
  return brandMdTokensSchema.parse({
    schema_version: 1,
    brand_name: 'Pizza Test',
    colors: [
      { value: '#0a1f44', role: 'primary', name: 'Navy' },
      { value: '#f5a623', role: 'accent' },
    ],
    typography: [
      { family: 'Söhne', role: 'display', note: 'Semibold for headlines' },
      { family: 'Inter', role: 'body' },
    ],
    logo: { storage_path: 'brands/pizza/logo.png', treatment_default: 'logo' },
    voice: {
      tone: 'confident',
      style: 'plainspoken',
      power_verbs: ['build', 'ship'],
      banned_words: ['cheap'],
    },
    personality: { archetype: 'The Creator', traits: ['bold'], descriptors: ['modern'] },
    imagery: { creative_direction: ['editorial'], mood: ['warm'], avoid: ['stock photography'] },
    audience: { primary_summary: 'founders scaling teams', anchors: ['trust'] },
    ...overrides,
  });
}

describe('DEFAULT_BRAND_BOOK_PIECES', () => {
  // The value the canvas has always shipped (StudioCanvas/utils/brandEnforcement.ts).
  // It lives here so the Backend can apply it for callers that carry no node — a
  // headless run must not be brand-blind while the canvas is fully enforced.
  it('is the whole brand book', () => {
    expect([...DEFAULT_BRAND_BOOK_PIECES]).toEqual(['full']);
  });

  it('expands to every concrete piece, logo included', () => {
    expect(expandBrandBookPieces([...DEFAULT_BRAND_BOOK_PIECES])).toEqual([
      'colors',
      'typography',
      'voice',
      'imagery',
      'personality',
      'audience',
      'logo',
    ]);
  });
});

describe('expandBrandBookPieces', () => {
  it('expands full to every concrete piece and drops the full sentinel', () => {
    expect(expandBrandBookPieces(['full'])).toEqual([
      'colors',
      'typography',
      'voice',
      'imagery',
      'personality',
      'audience',
      'logo',
    ]);
  });

  it('keeps only requested concrete pieces in canonical order regardless of input order', () => {
    expect(expandBrandBookPieces(['voice', 'colors'])).toEqual(['colors', 'voice']);
  });

  it('returns empty for no pieces', () => {
    expect(expandBrandBookPieces([])).toEqual([]);
  });
});

describe('renderForcedBrandBlock', () => {
  it('filters to only the tagged pieces', () => {
    const { block } = renderForcedBrandBlock(makeTokens(), ['colors']);
    expect(block).toContain('band 1 = primary, Navy');
    expect(block).toContain('band 2 = accent');
    expect(block).not.toContain('Typography');
    expect(block).not.toContain('Voice');
  });

  // The defect this file used to lock in: hex codes went into the prompt as prose and
  // the image model set them as type — creatives shipped with "#eef4f6  #0a2b66" as a
  // headline. The values now travel as a palette-swatch reference image instead, so no
  // machine token may appear in the block at all.
  it('never puts a hex code in the block', () => {
    const { block } = renderForcedBrandBlock(makeTokens(), ['full']);
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('names the colour roles so the swatch bands can be told apart', () => {
    const { block } = renderForcedBrandBlock(makeTokens(), ['colors']);
    expect(block).toContain('palette swatch reference');
    expect(block).toContain('band 1 = primary, Navy');
  });

  it('tells the model the block is direction, never text to render', () => {
    const { block } = renderForcedBrandBlock(makeTokens(), ['colors']);
    expect(block).toContain('NEVER text to render');
  });

  it('wraps the block in an authoritative must-comply envelope', () => {
    const { block } = renderForcedBrandBlock(makeTokens(), ['voice']);
    expect(
      block.startsWith('<brand_book>(authoritative brand rules — the generation MUST comply;'),
    ).toBe(true);
    expect(block.endsWith('</brand_book>')).toBe(true);
    expect(block).toContain(
      'Voice — Tone: confident. Style: plainspoken. Power verbs: build, ship. Never use: cheap.',
    );
  });

  // Font FAMILIES leaked exactly like hex did — "IBM Plex Mono" turned up set into the
  // artwork. A named licensed face is not something an image model can honour anyway, so
  // only the semantic description survives.
  it('describes typography by role and note, never by family name', () => {
    const { block } = renderForcedBrandBlock(makeTokens(), ['typography']);
    expect(block).toContain('Typography: display — Semibold for headlines; body.');
    expect(block).not.toContain('Söhne');
    expect(block).not.toContain('Inter');
  });

  it('renders every piece for full and keeps the mark out of the pixels', () => {
    const { block, wantsLogo, renderedPieces } = renderForcedBrandBlock(makeTokens(), ['full']);
    // A model that draws pixels redraws or invents a mark; the exact logo is a Library layer.
    expect(wantsLogo).toBe(false);
    expect(block).toContain(pixelLogoGuard(true));
    expect(block).not.toContain('include the brand logo');
    expect(block.trimEnd().split('\n').at(-2)).toBe(pixelLogoGuard(true));
    expect(renderedPieces.at(-1)).toBe('logo');
    for (const marker of [
      'Colors',
      'Typography',
      'Voice',
      'Visual direction',
      'Personality',
      'Audience',
      'Logo',
    ]) {
      expect(block).toContain(marker);
    }
  });

  it('forbids an invented mark when the logo is tagged but the brand has none', () => {
    for (const tokens of ['described', 'light'] as const) {
      const { block, wantsLogo } = renderForcedBrandBlock(makeTokens({ logo: null }), ['logo'], {
        tokens,
      });
      expect(wantsLogo).toBe(false);
      expect(block).toContain(pixelLogoGuard(false));
      expect(block).not.toContain('clean area');
    }
  });

  it('says nothing about a logo when the logo is not tagged', () => {
    const { block } = renderForcedBrandBlock(makeTokens(), ['colors', 'imagery'], {
      tokens: 'light',
    });
    expect(block).not.toContain('Logo');
  });

  it('returns an empty block when tagged pieces carry no data', () => {
    const bare = makeTokens({ colors: [], typography: [], voice: null, imagery: null });
    const { block, wantsLogo } = renderForcedBrandBlock(bare, ['colors', 'voice', 'imagery']);
    expect(block).toBe('');
    expect(wantsLogo).toBe(false);
  });
});

// HyperFrames writes HTML: a hex is a CSS value it sets, and a family name is a font stack it
// declares. It never receives the palette swatch image, so the described block above left a
// brand without an uploaded design system with no colour and no typeface at all (the
// hyperframes:brand bench, 2026-11-10). The literal rendering is for that surface only.
describe('renderForcedBrandBlock — literal tokens (HTML composition)', () => {
  it('states every brand hex with its role', () => {
    const { block } = renderForcedBrandBlock(makeTokens(), ['colors'], { tokens: 'literal' });
    expect(block).toContain('#0a1f44 (primary, Navy)');
    expect(block).toContain('#f5a623 (accent)');
    expect(block).not.toContain('palette swatch');
  });

  it('names every family with its role and note', () => {
    const { block } = renderForcedBrandBlock(makeTokens(), ['typography'], { tokens: 'literal' });
    expect(block).toContain('"Söhne" (display — Semibold for headlines)');
    expect(block).toContain('"Inter" (body)');
  });

  it('places the real logo file only for HTML', () => {
    const html = renderForcedBrandBlock(makeTokens(), ['logo'], { tokens: 'literal' });
    expect(html.wantsLogo).toBe(true);
    expect(html.block).toContain('Logo: include the brand logo');
    expect(html.block).not.toContain(pixelLogoGuard(true));
    const none = renderForcedBrandBlock(makeTokens({ logo: null }), ['logo'], { tokens: 'literal' });
    expect(none).toEqual({ block: '', wantsLogo: false, renderedPieces: [] });
  });

  // A family the page cannot load falls back silently to the next font in the stack.
  it('never lets another named font stand in for an approved family', () => {
    const { block } = renderForcedBrandBlock(makeTokens(), ['typography'], { tokens: 'literal' });
    expect(block).toContain('first in the CSS font stacks');
    expect(block).toContain('never substitute another named font');
  });

  it('still says the values are styling, never copy', () => {
    const { block } = renderForcedBrandBlock(makeTokens(), ['full'], { tokens: 'literal' });
    expect(block).toContain('NEVER text to render');
    expect(block).toContain('CSS');
  });

  it('narrowing still narrows', () => {
    const { block, renderedPieces } = renderForcedBrandBlock(makeTokens(), ['colors'], {
      tokens: 'literal',
    });
    expect(renderedPieces).toEqual(['colors']);
    expect(block).not.toContain('Typography');
  });

  it('leaves the described default untouched for every other consumer', () => {
    const described = renderForcedBrandBlock(makeTokens(), ['full']);
    expect(renderForcedBrandBlock(makeTokens(), ['full'], { tokens: 'described' })).toEqual(
      described,
    );
    expect(described.block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe('schemas', () => {
  it('brandEnforcementSchema defaults pieces to an empty array', () => {
    expect(brandEnforcementSchema.parse({})).toEqual({ pieces: [] });
  });

  it('brandBookPieceKindSchema rejects unknown kinds', () => {
    expect(brandBookPieceKindSchema.safeParse('mascot').success).toBe(false);
  });
});
