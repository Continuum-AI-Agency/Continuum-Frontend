import { describe, expect, mock, test } from 'bun:test';

import { LIBRARY_API, type RegisterCanvasAssetRequest } from '@continuum/contracts';

const requestMock = mock(
  async (_options: unknown): Promise<unknown> => ({
    assetId: 'asset-1',
    assetVersionId: 'version-1',
  }),
);
mock.module('@/lib/api/http', () => ({ http: { request: requestMock } }));

const { registerCanvasOutput } = await import('./registerCanvasAsset');

const videoRequest: RegisterCanvasAssetRequest = {
  brandProfileId: '11111111-1111-4111-8111-111111111111',
  kind: 'video',
  bucket: 'brand-profile-assets',
  storagePath: '11111111-1111-4111-8111-111111111111/video/out.mp4',
  fileName: 'out.mp4',
  mimeType: 'video/mp4',
  originRef: {
    kind: 'canvas',
    roomId: 'room-1',
    nodeId: 'node-1',
    prompt: 'Animate the product',
    model: 'veo',
    generator: 'videoGen',
  },
};

describe('registerCanvasOutput video posters', () => {
  test('backfills a poster after registration when the browser has the generated video URL', async () => {
    const videoBytes = new Blob(['video-bytes'], { type: 'video/mp4' });
    const fetchImpl = mock(
      async (_input: string | URL | Request) => new Response(videoBytes, { status: 200 }),
    );
    const attachPoster = mock(async () => 'brand/asset-1/thumb.webp');

    await expect(
      registerCanvasOutput(videoRequest, {
        videoSource: 'https://storage.example/out.mp4',
        fetchImpl: fetchImpl as typeof fetch,
        attachPoster,
      }),
    ).resolves.toEqual({ assetId: 'asset-1', assetVersionId: 'version-1' });

    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: LIBRARY_API.registerCanvas,
        method: 'POST',
        body: videoRequest,
      }),
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(attachPoster).toHaveBeenCalledTimes(1);
    expect(attachPoster.mock.calls[0]?.[0]).toMatchObject({
      brandId: videoRequest.brandProfileId,
      assetId: 'asset-1',
      mimeType: 'video/mp4',
    });
  });

  test('keeps the registered asset when poster download fails', async () => {
    const fetchImpl = mock(async () => new Response('expired signed URL', { status: 403 }));
    const attachPoster = mock(async () => 'must-not-run');

    await expect(
      registerCanvasOutput(videoRequest, {
        videoSource: 'https://storage.example/expired.mp4',
        fetchImpl: fetchImpl as typeof fetch,
        attachPoster,
      }),
    ).resolves.toEqual({ assetId: 'asset-1', assetVersionId: 'version-1' });
    expect(attachPoster).not.toHaveBeenCalled();
  });

  test('answers null, never throws, when registration is refused', async () => {
    requestMock.mockImplementationOnce(() => Promise.reject(new Error('Forbidden')));
    await expect(registerCanvasOutput(videoRequest)).resolves.toBeNull();
  });
});
