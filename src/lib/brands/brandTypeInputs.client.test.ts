import { describe, expect, it, mock } from 'bun:test';

mock.module('./brandKit.client', () => ({ fetchBrandKit: async () => null }));
mock.module('./designSystem.client', () => ({ fetchDesignSystem: async () => ({ design_system: null }) }));
mock.module('./useBrandBook.client', () => ({ fetchBrandBookClient: async () => null }));
mock.module('../library/templateSources', () => ({
  editableTemplateFonts: async () => [
    { family: 'Brand Display', weight: 800, brandId: 'brand-1' },
    { family: 'Brand Text', weight: null, brandId: 'brand-1' },
    { family: 'Shared Sans', weight: 400, brandId: null },
  ],
}));

const { loadBrandTypeInputs } = await import('./brandTypeInputs.client');

describe('loadBrandTypeInputs', () => {
  it("passes the brand's own uploaded faces, weightless ones as 400, and skips shared fonts", async () => {
    const inputs = await loadBrandTypeInputs('brand-1');
    expect(inputs.uploads).toEqual([
      { family: 'Brand Display', weight: 800 },
      { family: 'Brand Text', weight: 400 },
    ]);
  });
});
