import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, waitFor } from '@testing-library/react';
import { renderHook } from '@/i18n/__tests__/render';

// The hook opens a realtime channel and reads the signed-in user; neither is
// what this spec is about, so both are stubbed down to the surface it touches.
const mockChannel = {
  on: mock(() => mockChannel),
  subscribe: mock(() => mockChannel),
};
mock.module('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'user-1', email: 'jane@test.dev' } } },
      }),
    },
    channel: () => mockChannel,
    removeChannel: () => {},
  }),
}));
mock.module('@/lib/library/creativeOperations', () => ({
  createAssetCommentOperation: async (...args: unknown[]) => {
    const input = args[1] as Record<string, unknown>;
    const body = Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined),
    );
    const now = '2026-07-06T00:00:00.000Z';
    posted.push(body);
    return {
      id: 'comment-created',
      brandId: body.brandId,
      assetId: body.assetId,
      versionId: body.versionId ?? null,
      parentCommentId: body.parentCommentId ?? null,
      body: body.body,
      annotation: body.annotation ?? null,
      resolvedAt: null,
      resolvedBy: null,
      createdBy: 'user-1',
      createdAt: now,
      updatedAt: now,
    };
  },
  updateAssetCommentOperation: async () => {
    throw new Error('not used in this spec');
  },
  deleteAssetCommentOperation: async () => undefined,
}));

type HttpCall = { path: string; method?: string };

// The list read goes to the Backend; a spec swaps in its own answer to hold it back.
let answerList: () => Promise<unknown> = async () => ({ comments: [] });
const requestMock = mock(async (options: HttpCall) => {
  if (
    options.path.startsWith('/api/media/library/comments?') &&
    (options.method ?? 'GET') === 'GET'
  ) {
    return answerList();
  }
  throw new Error(`Unexpected request: ${options.method ?? 'GET'} ${options.path}`);
});
mock.module('@/lib/api/http', () => ({ http: { request: requestMock } }));

import { useAssetComments } from './useAssetComments';

// What each Creative Operations create carried.
let posted: Record<string, unknown>[] = [];

beforeEach(() => {
  posted = [];
  answerList = async () => ({ comments: [] });
});

afterEach(() => {
  cleanup();
});

function lastPost(): Record<string, unknown> | undefined {
  return posted.at(-1);
}

describe('useAssetComments — posting pins to the version being viewed', () => {
  it('sends the viewed version id, so a comment on v1 stays on v1', async () => {
    const { result } = renderHook(() => useAssetComments('brand-1', 'asset-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.postComment({ body: 'Logo is cropped', versionId: 'version-1' });
    });

    expect(lastPost()).toMatchObject({
      brandId: 'brand-1',
      assetId: 'asset-1',
      body: 'Logo is cropped',
      versionId: 'version-1',
    });
  });

  it('pins the optimistic row too, so it never flashes into the wrong bucket', async () => {
    const { result } = renderHook(() => useAssetComments('brand-1', 'asset-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    let inFlight: Promise<unknown> | null = null;
    act(() => {
      inFlight = result.current.postComment({ body: 'On the old cut', versionId: 'version-1' });
    });

    // Before the server answers, the optimistic comment already carries the pin —
    // otherwise it would anchor to the head and jump out of the current list.
    const optimistic = result.current.comments.find((c) => c.id.startsWith('optimistic-'));
    expect(optimistic?.versionId).toBe('version-1');

    await act(async () => {
      await inFlight;
    });
    expect(result.current.comments.some((c) => c.id === 'comment-created')).toBe(true);
  });

  it('omits the version when the asset has no version rows yet', async () => {
    const { result } = renderHook(() => useAssetComments('brand-1', 'asset-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.postComment({ body: 'First note' });
    });

    // The API materializes v1 and pins there; sending null would be a claim we
    // cannot make from the client.
    expect(lastPost()).not.toHaveProperty('versionId');
  });
});

describe('useAssetComments — the initial list and a comment posted before it lands', () => {
  it('keeps a comment posted while the list is still loading', async () => {
    let releaseList: (payload: unknown) => void = () => undefined;
    const slowList = new Promise<unknown>((resolve) => {
      releaseList = resolve;
    });
    answerList = () => slowList;

    const { result } = renderHook(() => useAssetComments('brand-1', 'asset-1'));
    await act(async () => {
      await result.current.postComment({ body: 'Posted before the list arrived' });
    });
    // The list was read before the post: it does not contain the new comment.
    await act(async () => {
      releaseList({ comments: [] });
      await slowList;
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.comments.map((c) => c.id)).toContain('comment-created');
  });
});
