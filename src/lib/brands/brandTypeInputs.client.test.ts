import { beforeEach, describe, expect, it, mock } from 'bun:test';

const requestMock = mock((_options: { path: string }) => Promise.resolve({} as unknown));

mock.module('@/lib/api/http', () => ({ request: requestMock }));
mock.module('./designSystem.client', () => ({
  fetchDesignSystem: () => Promise.resolve({ design_system: null }),
}));
mock.module('./useBrandBook.client', () => ({
  fetchBrandBookClient: () =>
    Promise.resolve({ brand_tokens: { colors: [], typography: [{ family: 'Poppins' }] } }),
}));
mock.module('./brandKit.client', () => ({ fetchBrandKit: () => Promise.resolve(null) }));

import { loadBrandTypeInputs } from './brandTypeInputs.client';

const poppins = { family: 'Poppins', weight: 400, style: 'normal', format: 'ttf', base64: 'AAAA' };

describe('loadBrandTypeInputs', () => {
  beforeEach(() => requestMock.mockReset());

  it("carries the server's openly licensed faces, so the browser draws what the server lanes draw", async () => {
    requestMock.mockImplementation(() => Promise.resolve({ fontEmbeds: [poppins] }));
    const inputs = await loadBrandTypeInputs('brand-1');
    expect(requestMock.mock.calls[0]?.[0].path).toBe(
      '/brand-knowledge/fonts/open-embeds?brand_id=brand-1',
    );
    expect(inputs.fontEmbeds).toEqual([poppins]);
  });

  it('leaves the bytes ABSENT when the read fails, keeping the rule it had before', async () => {
    requestMock.mockImplementation(() => Promise.reject(new Error('404')));
    const inputs = await loadBrandTypeInputs('brand-1');
    expect('fontEmbeds' in inputs).toBe(false);
    expect(inputs.brandMd?.typography[0]?.family).toBe('Poppins');
  });
});
