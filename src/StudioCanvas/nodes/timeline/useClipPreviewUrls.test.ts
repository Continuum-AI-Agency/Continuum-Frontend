import { describe, expect, mock, test } from 'bun:test';
import type { MediaAssetVersion } from '@continuum/contracts';

const listAssetVersions = mock(async ({ assetId }: { brandId: string; assetId: string }) => {
  if (assetId === 'broken') throw new Error('lookup failed');
  return [
    { id: 'v1', mimeType: 'image/png', signedUrl: `https://signed/${assetId}`, preview: null },
  ] as unknown as MediaAssetVersion[];
});
mock.module('@/lib/library/versions', () => ({ listAssetVersions }));

const { cachedPreviewUrl, PREVIEW_URL_TTL_MS, rememberPreviewUrl, resolveExactPreviewUrls } =
  await import('./useClipPreviewUrls');

describe('resolveExactPreviewUrls', () => {
  test('one failed lookup leaves the other clips their previews', async () => {
    const resolved = new Map<string, string>();
    await resolveExactPreviewUrls(
      'brand-1',
      [
        { clipId: 'c-broken', assetId: 'broken', versionId: 'v1' },
        { clipId: 'c-ok', assetId: 'ok', versionId: 'v1' },
      ],
      (urls) => {
        for (const [clipId, url] of urls) resolved.set(clipId, url);
      },
    );
    expect(resolved).toEqual(new Map([['c-ok', 'https://signed/ok']]));
  });
});

describe('preview URL cache', () => {
  test('drops an entry before the 1 h signed URL expires', () => {
    const now = 1_000_000;
    rememberPreviewUrl('a', 'v', 'https://signed/a', now);
    expect(cachedPreviewUrl('a', 'v', now + PREVIEW_URL_TTL_MS - 1)?.url).toBe('https://signed/a');
    expect(PREVIEW_URL_TTL_MS).toBeLessThan(60 * 60 * 1000);
    expect(cachedPreviewUrl('a', 'v', now + PREVIEW_URL_TTL_MS)).toBeUndefined();
    // Evicted, not just hidden: an earlier clock no longer sees it.
    expect(cachedPreviewUrl('a', 'v', now)).toBeUndefined();
  });
});
