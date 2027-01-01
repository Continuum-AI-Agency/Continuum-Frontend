// The server's board reads handed to the browser (serverRead.ts): taken once by the canvas query's
// first fetch, so the Backend is not asked again after hydration; a refusal throws the Backend's
// own error; a read that did not settle falls back to the client's request.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import type { LiveNowResponse } from '@continuum/contracts';
import { BRAND_ID, liveModule, nowCanvas } from '@/components/live/shell/__fixtures__/canvas';
import { ApiError } from '@/lib/api/errors';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const asked: string[] = [];
const fromClient = nowCanvas([liveModule(2)]);
mock.module('@/lib/api/http', () => {
  const request = async ({ path }: { path: string }) => {
    asked.push(path);
    if (path.includes('/canvases')) return { canvases: [] };
    return fromClient;
  };
  return { request, http: { request } };
});

let server: typeof import('./serverRead');
let api: typeof import('./api');
beforeAll(async () => {
  server = await import('./serverRead');
  api = await import('./api');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  server.resetLiveServerReads();
  asked.length = 0;
});

const fromServer = nowCanvas([liveModule(1)]);
const ready = (now: LiveNowResponse) => Promise.resolve({ kind: 'ready' as const, now });

describe('answerFromServerRead', () => {
  it('answers the board, throws the refusals, and leaves the rest to the client', async () => {
    expect(await server.answerFromServerRead(ready(fromServer))).toBe(fromServer);
    expect(await server.answerFromServerRead(null)).toBeNull();
    expect(
      await server.answerFromServerRead(Promise.resolve({ kind: 'deferred', reason: 'timeout' })),
    ).toBeNull();
    expect(await server.answerFromServerRead(Promise.reject(new Error('lost')))).toBeNull();
    const refused = await server
      .answerFromServerRead(Promise.resolve({ kind: 'not_enabled' }))
      .catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(ApiError);
    expect(api.isLiveNotEnabled(refused)).toBe(true);
    const missing = await server
      .answerFromServerRead(Promise.resolve({ kind: 'not_deployed' }))
      .catch((error: unknown) => error);
    expect(api.isLiveNotDeployed(missing)).toBe(true);
  });
});

describe('isLiveNotDeployed', () => {
  it("reads only the server's bare 404 as Live missing, never a board that is not found", () => {
    expect(api.isLiveNotDeployed(new ApiError('Not Found', 404))).toBe(true);
    const bare = {
      message: 'Route GET:/api/live/x not found',
      error: 'Not Found',
      statusCode: 404,
    };
    expect(api.isLiveNotDeployed(new ApiError('Not Found', 404, undefined, bare))).toBe(true);
    // Another brand's board (a brand switch) or a deleted one: a refusal about that board only.
    const board = { error: 'canvas_not_found', message: 'No canvas for this brand.' };
    expect(api.isLiveNotDeployed(new ApiError('No canvas', 404, undefined, board))).toBe(false);
    expect(api.isLiveNotDeployed(new ApiError('No canvas', 404, 'canvas_not_found'))).toBe(false);
    expect(api.isLiveNotDeployed(new ApiError('Forbidden', 403, 'live_not_enabled'))).toBe(false);
  });
});

describe('readLiveCanvas with a primed read', () => {
  it("takes the server's Now read once, then reads the Backend itself", async () => {
    const promise = ready(fromServer);
    server.primeLiveServerReads(BRAND_ID, { now: promise });
    expect(await api.readLiveCanvas(BRAND_ID, null)).toBe(fromServer);
    expect(asked).toEqual([]);
    expect(await api.readLiveCanvas(BRAND_ID, null)).toBe(fromClient);
    expect(asked).toHaveLength(1);
    // The same promise primed again (a re-render) is not taken twice.
    server.primeLiveServerReads(BRAND_ID, { now: promise });
    expect(await api.readLiveCanvas(BRAND_ID, null)).toBe(fromClient);
    expect(asked).toHaveLength(2);
  });

  it('reads the Backend when the server read did not settle', async () => {
    server.primeLiveServerReads(BRAND_ID, {
      now: Promise.resolve({ kind: 'deferred', reason: 'timeout' }),
    });
    expect(await api.readLiveCanvas(BRAND_ID, null)).toBe(fromClient);
    expect(asked).toHaveLength(1);
  });

  it('a primed read is for its brand only', async () => {
    server.primeLiveServerReads(BRAND_ID, { now: ready(fromServer) });
    expect(await api.readLiveCanvas('00000000-0000-4000-8000-0000000000b9', null)).toBe(fromClient);
    expect(server.takeLiveServerRead(BRAND_ID, 'now')).not.toBeNull();
  });
});
