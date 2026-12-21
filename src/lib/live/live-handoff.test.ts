import { describe, expect, it } from 'bun:test';
import { resolveLiveHandoff } from './live-handoff';

const BRAND = '148583e0-5538-462b-8d3a-acd25b80344e';
const OTHER = '8e5b7185-0000-4000-8000-000000000001';
const CANVAS = '00000000-0000-4000-8000-0000000000c1';

describe('resolveLiveHandoff', () => {
  it('opens Now on the brand the link names when the signed-in account can open it', () => {
    expect(resolveLiveHandoff({ brandId: BRAND, accessibleBrandIds: [OTHER, BRAND] })).toEqual({
      kind: 'open',
      brandId: BRAND,
      destination: '/dashboard',
    });
  });

  it('opens a saved canvas on that brand', () => {
    expect(
      resolveLiveHandoff({ brandId: BRAND, canvasId: CANVAS, accessibleBrandIds: [BRAND] }),
    ).toEqual({ kind: 'open', brandId: BRAND, destination: `/dashboard?canvas=${CANVAS}` });
  });

  it('a signed-in account that cannot open the brand is told so, never switched or shown an empty board', () => {
    expect(resolveLiveHandoff({ brandId: BRAND, accessibleBrandIds: [OTHER] })).toEqual({
      kind: 'no_access',
    });
    expect(resolveLiveHandoff({ brandId: BRAND, accessibleBrandIds: [] })).toEqual({
      kind: 'no_access',
    });
  });

  it('refuses a malformed brand or canvas id before anything is checked or written', () => {
    expect(resolveLiveHandoff({ brandId: 'nope', accessibleBrandIds: ['nope'] })).toEqual({
      kind: 'invalid',
    });
    expect(
      resolveLiveHandoff({ brandId: BRAND, canvasId: '../x', accessibleBrandIds: [BRAND] }),
    ).toEqual({ kind: 'invalid' });
  });
});
