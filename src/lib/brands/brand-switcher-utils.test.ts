import { describe, expect, it } from 'bun:test';
// Imported by path, not '@/lib/...': CommandPalette.test.tsx mock.module's this
// module process-wide, and Bun patches the live export object either way — keep the
// surface under test to the two labellers it cannot clobber.
import {
  getActiveBrandLabel,
  getBrandMenuItemLabel,
  getBrandMenuLabels,
} from './brand-switcher-utils';

// Onboarding derives the brand name from the scraped site title, so re-running it
// mints a second distinct row with the identical name (prod: "Tienda Online de
// MarcaMenta" ×2, "duanecscott's Brand" ×14). The switcher has to tell them apart.
describe('getBrandMenuItemLabel', () => {
  const menta1 = { id: 'c1e00011-1111-2222-3333-4444cafe0001', name: 'MarcaMenta' };
  const menta2 = { id: 'c1e00012-1111-2222-3333-4444cafe0002', name: 'MarcaMenta' };
  const marcaocre = { id: 'ffffffff-1111-2222-3333-4444cafe0003', name: 'MarcaOcre' };

  it('leaves a unique name untouched', () => {
    expect(getBrandMenuLabels([menta1, menta2, marcaocre])[2]).toBe('MarcaOcre');
  });

  it('appends a distinct id tail to each side of a name collision', () => {
    const [first, second] = getBrandMenuLabels([menta1, menta2, marcaocre]);

    expect(first).toBe('MarcaMenta — …fe0001');
    expect(second).toBe('MarcaMenta — …fe0002');
    expect(first).not.toBe(second);
  });

  it('never disambiguates a brand against itself', () => {
    expect(getBrandMenuLabels([menta1, menta1])).toEqual(['MarcaMenta', 'MarcaMenta']);
  });

  it('treats whitespace-different names as the same name', () => {
    const padded = { id: 'zzzzzzzz-0004', name: '  MarcaMenta ' };
    expect(getBrandMenuLabels([menta1, padded])[1]).toBe('MarcaMenta — …z-0004');
  });

  it('collides on the placeholder too, so two unnamed brands stay distinguishable', () => {
    const a = { id: 'aaaaaaaa-0005', name: null };
    const b = { id: 'bbbbbbbb-0006', name: '' };
    expect(getBrandMenuLabels([a, b])).toEqual([
      'Untitled brand — …a-0005',
      'Untitled brand — …b-0006',
    ]);
  });

  it('returns the bare name when no sibling list is supplied', () => {
    expect(getBrandMenuItemLabel(menta1)).toBe('MarcaMenta');
    expect(getBrandMenuItemLabel({ id: 'x', name: null })).toBe('Untitled brand');
  });
});

describe('getActiveBrandLabel', () => {
  it('names the active brand and falls back when it is not in the list', () => {
    const brands = [
      { id: 'b1', name: 'MarcaOcre' },
      { id: 'b2', name: 'MarcaMenta' },
    ];
    expect(getActiveBrandLabel(brands, 'b2')).toBe('MarcaMenta');
    expect(getActiveBrandLabel(brands, 'missing')).toBe('Brands');
  });
});
