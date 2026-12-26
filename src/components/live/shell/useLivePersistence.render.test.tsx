// The Live page's side of the browser-kept canvas: the kept board paints on mount, a kept Now names
// the brand in the hint cookie (so the next visit streams the shell), and Live refused for the
// brand forgets it (so the next visit asks the Backend first). A map stands in for IndexedDB.

import { afterEach, describe, expect, it } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, waitFor } from '@testing-library/react';
import { ApiError } from '@/lib/api/errors';
import { liveQueryKeys } from '@/lib/live/cache';
import {
  brandsInHint,
  forgetAllLiveBrands,
  LIVE_CANVAS_HINT_COOKIE,
  rememberLiveBrand,
} from '@/lib/live/canvasHint';
import {
  type LivePersistedEntry,
  type LivePersistStore,
  livePersistBuster,
  livePersistKey,
} from '@/lib/live/persist';
import { BRAND_ID, liveModule, nowCanvas } from './__fixtures__/canvas';
import { useLivePersistence } from './useLivePersistence';

const USER = '00000000-0000-4000-8000-0000000000a1';
const hinted = () =>
  brandsInHint(
    document.cookie
      .split('; ')
      .find((cookie) => cookie.startsWith(`${LIVE_CANVAS_HINT_COOKIE}=`))
      ?.slice(LIVE_CANVAS_HINT_COOKIE.length + 1),
  );

function mapStore(): LivePersistStore & { map: Map<string, LivePersistedEntry> } {
  const map = new Map<string, LivePersistedEntry>();
  return {
    map,
    get: async (key) => map.get(key),
    set: async (key, entry) => {
      map.set(key, entry);
    },
    delete: async (key) => {
      map.delete(key);
    },
    keys: async () => [...map.keys()],
    clear: async () => map.clear(),
  };
}

afterEach(() => {
  cleanup();
  forgetAllLiveBrands();
});

function mount(store: LivePersistStore, client = new QueryClient()) {
  function Page() {
    useLivePersistence({ brandId: BRAND_ID, userId: USER, canvasId: null, store });
    return null;
  }
  render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  );
  return client;
}

describe('useLivePersistence', () => {
  it('paints the kept Now on mount', async () => {
    const store = mapStore();
    const kept = nowCanvas([liveModule(1)]);
    await store.set(livePersistKey(USER, BRAND_ID, 'now'), {
      buster: livePersistBuster(),
      savedAt: Date.now() - 1_000,
      data: kept,
    });
    const client = mount(store);
    await waitFor(() => expect(client.getQueryData(liveQueryKeys.now(BRAND_ID))).toEqual(kept));
  });

  it('keeps a Now read and names the brand in the hint', async () => {
    const store = mapStore();
    const client = mount(store);
    client.setQueryData(liveQueryKeys.now(BRAND_ID), nowCanvas([liveModule(2)]));
    await waitFor(() => expect(hinted()).toEqual([BRAND_ID]), { timeout: 3_000 });
    expect(store.map.has(livePersistKey(USER, BRAND_ID, 'now'))).toBe(true);
  });

  it('forgets the brand when the Backend refuses Live for it', async () => {
    rememberLiveBrand(BRAND_ID);
    const client = mount(mapStore());
    await client
      .fetchQuery({
        queryKey: liveQueryKeys.now(BRAND_ID),
        queryFn: () =>
          Promise.reject(
            new ApiError('Live is not enabled', 403, 'live_not_enabled', {
              error: 'live_not_enabled',
            }),
          ),
        retry: false,
      })
      .catch(() => undefined);
    expect(hinted()).toEqual([]);
  });

  it("a saved board's 404 is that board's alone", async () => {
    rememberLiveBrand(BRAND_ID);
    const client = mount(mapStore());
    await client
      .fetchQuery({
        queryKey: liveQueryKeys.canvas(BRAND_ID, '00000000-0000-4000-8000-0000000000c9'),
        queryFn: () => Promise.reject(new ApiError('Not Found', 404)),
        retry: false,
      })
      .catch(() => undefined);
    expect(hinted()).toEqual([BRAND_ID]);
  });
});
