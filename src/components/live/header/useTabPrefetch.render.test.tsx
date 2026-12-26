// A tab's board reads ahead of its click (speed lever 4): after the pointer rests on the tab for
// HOVER_INTENT_MS, or at once on keyboard focus; a pointer crossing the row reads nothing, and a
// board read in the last 30 s is not read again. The HTTP client is the only stand-in.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BRAND_ID, liveModule, nowCanvas } from '../shell/__fixtures__/canvas';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const SAVED = '00000000-0000-4000-8000-0000000000c2';
const board = nowCanvas([liveModule(1)], { id: SAVED, kind: 'saved', name: 'Board' });
const asked: string[] = [];
mock.module('@/lib/api/http', () => {
  const request = async ({ path }: { path: string }) => {
    asked.push(path.split('?')[0] ?? '');
    return board;
  };
  return { request, http: { request } };
});

let useTabPrefetch: typeof import('./useTabPrefetch').useTabPrefetch;
let HOVER_INTENT_MS: number;
let LiveContextProvider: typeof import('../shell/LiveContext').LiveContextProvider;
let liveQueryKeys: typeof import('@/lib/live/cache').liveQueryKeys;
beforeAll(async () => {
  ({ useTabPrefetch, HOVER_INTENT_MS } = await import('./useTabPrefetch'));
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
  ({ liveQueryKeys } = await import('@/lib/live/cache'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  asked.length = 0;
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function mount() {
  const client = new QueryClient();
  function Tab() {
    const prefetch = useTabPrefetch();
    return (
      <button type="button" data-testid="tab" {...prefetch(SAVED)}>
        Board
      </button>
    );
  }
  render(
    <QueryClientProvider client={client}>
      <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, readerId: null }}>
        <Tab />
      </LiveContextProvider>
    </QueryClientProvider>,
  );
  return { client, tab: screen.getByTestId('tab') };
}

describe('useTabPrefetch', () => {
  it('reads the board once the pointer rests on its tab', async () => {
    const { client, tab } = mount();
    fireEvent.pointerEnter(tab);
    expect(asked).toEqual([]);
    await act(() => sleep(HOVER_INTENT_MS + 30));
    expect(asked).toEqual([`/api/live/canvases/${SAVED}`]);
    expect(client.getQueryData(liveQueryKeys.canvas(BRAND_ID, SAVED))).toEqual(board);
  });

  it('reads nothing for a pointer that only crosses the tab', async () => {
    const { tab } = mount();
    fireEvent.pointerEnter(tab);
    await act(() => sleep(HOVER_INTENT_MS / 3));
    fireEvent.pointerLeave(tab);
    await act(() => sleep(HOVER_INTENT_MS + 30));
    expect(asked).toEqual([]);
  });

  it('reads at once on focus, and not again while the read is fresh', async () => {
    const { tab } = mount();
    fireEvent.focus(tab);
    await act(() => sleep(10));
    expect(asked).toHaveLength(1);
    fireEvent.blur(tab);
    fireEvent.focus(tab);
    await act(() => sleep(10));
    expect(asked).toHaveLength(1);
  });
});
