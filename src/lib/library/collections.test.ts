import { beforeEach, describe, expect, it, mock } from 'bun:test';

const requestMock = mock((_options: unknown): Promise<unknown> => Promise.resolve({}));

mock.module('@/lib/api/http', () => ({ http: { request: requestMock } }));

const { ApiError } = await import('@/lib/api/errors');
const { fetchLibraryCollections } = await import('./collections');

const BRAND_ID = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  requestMock.mockReset();
});

describe('fetchLibraryCollections', () => {
  it('reads the brand collections from the Backend Library route', async () => {
    const collection = { id: 'col-1', name: 'Brand' };
    requestMock.mockResolvedValueOnce({ collections: [collection] });

    const collections = await fetchLibraryCollections(BRAND_ID);

    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: `/api/media/library/collections?brandId=${BRAND_ID}` }),
    );
    expect(collections).toEqual([collection] as never);
  });

  it('throws on a failed read so a caller can tell an outage from an empty library', async () => {
    requestMock.mockRejectedValueOnce(new ApiError('Service Unavailable', 503));
    expect(fetchLibraryCollections(BRAND_ID)).rejects.toMatchObject({ status: 503 });
  });
});
