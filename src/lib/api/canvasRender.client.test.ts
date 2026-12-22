import { beforeEach, describe, expect, it, mock } from 'bun:test';
import {
  CANVAS_RENDER_COMPLETE_ROUTE,
  type CanvasRenderCompleteRequest,
  canvasRenderCompleteResponseSchema,
} from '@continuum/contracts';

const requestMock = mock(() => Promise.resolve({ outcome: 'committed', downstreamLeafIds: [] }));

mock.module('@/lib/api/http', () => ({
  http: {
    request: requestMock,
  },
}));

import { completeCanvasRender } from './canvasRender.client';

const body: CanvasRenderCompleteRequest = {
  jobId: '11111111-1111-4111-8111-111111111111',
  brandProfileId: '22222222-2222-4222-8222-222222222222',
  roomId: '33333333-3333-4333-8333-333333333333',
  nodeId: 'editor',
  inputFingerprint: 'fp',
  output: {
    assetId: '44444444-4444-4444-8444-444444444444',
    versionId: '99999999-9999-4999-8999-999999999991',
    bucket: 'media-library',
    storagePath: 'brand/asset/render.mp4',
    signedUrl: 'https://example.test/render.mp4',
    mimeType: 'video/mp4',
    durationSec: 8,
    width: 1080,
    height: 1920,
  },
};

describe('completeCanvasRender', () => {
  beforeEach(() => {
    requestMock.mockClear();
  });

  it('posts the render output with its exact Library version to the completion route', async () => {
    const signal = new AbortController().signal;

    await completeCanvasRender(body, signal);

    expect(requestMock).toHaveBeenCalledWith({
      path: CANVAS_RENDER_COMPLETE_ROUTE,
      method: 'POST',
      body,
      schema: canvasRenderCompleteResponseSchema,
      cache: 'no-store',
      signal,
    });
    const sent = (
      requestMock.mock.calls[0] as unknown as [{ body: CanvasRenderCompleteRequest }]
    )[0];
    expect(sent.body.output.versionId).toBe('99999999-9999-4999-8999-999999999991');
  });
});
