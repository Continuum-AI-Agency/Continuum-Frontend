import { describe, expect, it, mock } from 'bun:test';
import { awaitConvertedStill } from './convertedStill';

const photo = { brandId: 'brand-1', assetId: 'asset-1', assetVersionId: 'version-1' };
const pick = (renditionRole: string | null) =>
  ({
    version: { id: 'version-1' },
    source: {
      nodeType: 'image',
      bucket: 'media-previews',
      storagePath: 'brand-1/asset-1/still.webp',
      mimeType: 'image/webp',
      renditionRole,
    },
  }) as never;
const sign = mock(async (path: string, _ttl: number, bucket: string) => `signed:${bucket}/${path}`);
const wait = async () => {};

describe('awaitConvertedStill', () => {
  it('uses the still Safari already stored without asking for another', async () => {
    const requestStill = mock(async () => {});
    const still = await awaitConvertedStill(photo, {
      readSource: async () => pick('preview_image'),
      requestStill,
      sign,
      wait,
    });
    expect(still).toEqual({
      signedUrl: 'signed:media-previews/brand-1/asset-1/still.webp',
      storagePath: 'brand-1/asset-1/still.webp',
      bucket: 'media-previews',
      renditionRole: 'preview_image',
    });
    expect(requestStill).not.toHaveBeenCalled();
  });

  it('asks the server for the still, then reads it', async () => {
    let made = false;
    const still = await awaitConvertedStill(photo, {
      readSource: async () => (made ? pick('preview_image') : ({ source: null } as never)),
      requestStill: async (asked) => {
        expect(asked).toEqual(photo);
        made = true;
      },
      sign,
      wait,
    });
    expect(still.renditionRole).toBe('preview_image');
  });

  it('gives up with the server’s reason, and never hands back the original', async () => {
    const refusal = new Error('converter down');
    const failure = await awaitConvertedStill(photo, {
      readSource: async () => pick(null),
      requestStill: async () => {
        throw refusal;
      },
      sign,
      wait,
    }).catch((error: Error) => error);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).cause).toBe(refusal);
  });
});
