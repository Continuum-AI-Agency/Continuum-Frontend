/**
 * A refused render read as the faces it names (cq B61): `render_fonts_missing` carries them on
 * its body, the older guardrail refusal says them one finding at a time, and anything else is not
 * about faces at all.
 */

import { describe, expect, test } from 'bun:test';
import { ApiError } from '@/lib/api/errors';
import { fontFaceState, missingFontsOfRefusal, unheldFonts } from './missingFonts';

const SENTENCE =
  'Faltan 2 fuentes para renderizar esta plantilla: Acme Display Bold, Northwind Serif Italic.';

describe('missingFontsOfRefusal', () => {
  test('reads the faces off a render_fonts_missing body, once each and trimmed', () => {
    const refusal = new ApiError('render_fonts_missing', 422, undefined, {
      error: 'render_fonts_missing',
      detail: SENTENCE,
      missingFonts: 'Acme Display Bold, Northwind Serif Italic, Acme Display Bold',
      missingFontCount: 2,
      fontChoices: 'upload_font,accept_missing_fonts',
    });
    expect(missingFontsOfRefusal(refusal)).toEqual(['Acme Display Bold', 'Northwind Serif Italic']);
  });

  test('takes a list as well as the comma-joined string', () => {
    const refusal = new ApiError('x', 422, 'render_fonts_missing', {
      missingFonts: ['Acme Display Bold'],
    });
    expect(missingFontsOfRefusal(refusal)).toEqual(['Acme Display Bold']);
  });

  test('a fonts refusal that names nothing is still about fonts: an empty list, not null', () => {
    const refusal = new ApiError('render_fonts_missing', 422, undefined, {
      error: 'render_fonts_missing',
    });
    expect(missingFontsOfRefusal(refusal)).toEqual([]);
    // A thrown plain Error carrying the code (templateSources' unwrap) reads the same.
    expect(
      missingFontsOfRefusal(Object.assign(new Error(SENTENCE), { code: 'render_fonts_missing' })),
    ).toEqual([]);
  });

  test('a guardrail refusal made only of missing faces names each face', () => {
    const refusal = new ApiError('blocked', 422, undefined, {
      error: 'render_brand_guardrail_blocked',
      guardrails: [
        {
          code: 'TEMPLATE_FONT_MISSING',
          severity: 'block',
          message:
            'Acme Display Bold is required by the template but is not in the brand font inventory.',
        },
        {
          code: 'FONT_INVENTORY_UNKNOWN',
          severity: 'unknown',
          message: 'Template font readiness has not been checked.',
        },
      ],
    });
    expect(missingFontsOfRefusal(refusal)).toEqual(['Acme Display Bold']);
  });

  test('a guardrail refusal with any other block is not a fonts refusal', () => {
    const refusal = new ApiError('blocked', 422, undefined, {
      error: 'render_brand_guardrail_blocked',
      guardrails: [
        {
          code: 'TEMPLATE_FONT_MISSING',
          severity: 'block',
          message: 'X is required by the template',
        },
        { code: 'BRAND_COLOR_OUTSIDE_PALETTE', severity: 'block', message: '#ff0000' },
      ],
    });
    expect(missingFontsOfRefusal(refusal)).toBeNull();
  });

  test('anything else is not about fonts', () => {
    expect(
      missingFontsOfRefusal(new ApiError('nope', 409, 'render_set_revision_conflict')),
    ).toBeNull();
    expect(missingFontsOfRefusal(new Error('Failed to fetch'))).toBeNull();
    expect(missingFontsOfRefusal(null)).toBeNull();
    expect(missingFontsOfRefusal('render_fonts_missing')).toBeNull();
  });
});

describe('unheldFonts', () => {
  test('lists the faces nobody holds, sorted and once each', () => {
    expect(
      unheldFonts([
        { family: 'Northwind Serif Italic', held: false },
        { family: 'Inter Regular', held: true },
        { family: 'Acme Display Bold', held: false },
        { family: 'Acme Display Bold', held: false },
      ]),
    ).toEqual(['Acme Display Bold', 'Northwind Serif Italic']);
    expect(unheldFonts([])).toEqual([]);
  });
});

describe('fontFaceState', () => {
  test('a substitution never reads as a plain held face', () => {
    expect(fontFaceState({ held: false })).toBe('missing');
    expect(fontFaceState({ held: true })).toBe('held');
    expect(fontFaceState({ held: true, via: 'direct' })).toBe('held');
    expect(fontFaceState({ held: true, via: 'substitute' })).toBe('substituted');
    expect(fontFaceState({ held: true, via: 'package' })).toBe('packaged');
  });
});
