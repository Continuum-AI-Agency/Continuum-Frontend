import { describe, expect, it, mock } from 'bun:test';
import { libraryBrowseQuerySchema, type MediaAsset } from '@continuum/contracts';
import { act, renderHook, waitFor } from '@/components/library/__tests__/renderWithCreativeI18n';

// A failed browse read must surface as an error the grid can retry, never as an empty result
// or a silent end of pagination. The row topic is out of scope here.
mock.module('@/lib/supabase/realtime', () => ({ subscribeToRowBroadcasts: () => () => {} }));

let answers: (() => unknown)[] = [];
const paths: string[] = [];
mock.module('@/lib/api/http', () => ({
  http: {
    request: async ({ path }: { path: string }) => {
      paths.push(path);
      const next = answers.shift();
      if (!next) throw new Error(`unexpected request ${path}`);
      return next();
    },
  },
}));

const { useMediaLibrary } = await import('./useMediaLibrary');
const { ApiError } = await import('@/lib/api/errors');

const BRAND = '4b1bb67e-5c2a-4c0f-9f26-3f9b2f9a9a10';
const LEGAL = '9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d';
const query = libraryBrowseQuerySchema.parse({ brandId: BRAND });
const asset = (id: string) => ({ id }) as MediaAsset;
// Stable across renders, like the RSC props: a fresh array per render is a new seed each time.
const NO_SEED: MediaAsset[] = [];
const SEED = [asset('a1')];
const STATES = [LEGAL];

const page = (items: MediaAsset[], nextCursor: string | null) => () => ({ items, nextCursor });
const failure = () => () => {
  throw new ApiError('Query failed', 500);
};

function serve(responses: (() => unknown)[]) {
  answers = responses;
  paths.length = 0;
  return paths;
}

describe('useMediaLibrary — failed browse reads', () => {
  it('reports a failed filtered first page as an error, and retry reloads it', async () => {
    const urls = serve([failure(), page([asset('f1')], null)]);
    const { result } = renderHook(() =>
      useMediaLibrary({ query, seed: NO_SEED, initialNextCursor: null, reviewStateIds: STATES }),
    );

    await waitFor(() => expect(result.current.browseError).toBe('first-page'));
    expect(result.current.assets).toEqual([]);
    expect(result.current.loadingMore).toBe(false);

    act(() => result.current.retry());

    await waitFor(() => expect(result.current.assets).toEqual([asset('f1')]));
    expect(result.current.browseError).toBeNull();
    expect(urls).toHaveLength(2);
    expect(urls[1]).toBe(urls[0]);
  });

  it('keeps hasMore after a failed next page, holds further loads, and retries the same cursor', async () => {
    const urls = serve([failure(), page([asset('a2')], null)]);
    const { result } = renderHook(() =>
      useMediaLibrary({ query, seed: SEED, initialNextCursor: 'cursor-1' }),
    );

    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.browseError).toBe('next-page'));
    expect(result.current.hasMore).toBe(true);
    expect(result.current.assets).toEqual(SEED);
    await waitFor(() => expect(result.current.loadingMore).toBe(false));

    // The grid's scroll sentinel fires loadMore again on its own; that must not loop on a failure.
    act(() => result.current.loadMore());
    expect(urls).toHaveLength(1);

    act(() => result.current.retry());
    await waitFor(() => expect(result.current.assets).toEqual([asset('a1'), asset('a2')]));
    expect(result.current.browseError).toBeNull();
    expect(result.current.hasMore).toBe(false);
    expect(urls).toHaveLength(2);
    expect(new URL(urls[1] as string, 'http://localhost').searchParams.get('cursor')).toBe(
      'cursor-1',
    );
  });
});
