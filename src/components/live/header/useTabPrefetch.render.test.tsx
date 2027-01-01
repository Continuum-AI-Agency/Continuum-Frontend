// A tab's board reads ahead of its click (speed lever 4): after the pointer rests on the tab for
// HOVER_INTENT_MS, or at once on keyboard focus; a pointer crossing the row reads nothing, and a
// board read in the last 30 s is not read again. That read says it is a prefetch (?prefetch=1), so
// the Backend does not count it as opening a board Claude's reads made (Backend #408); the real open
// of a board first drawn from it reads it once more, as an open. The HTTP client is the only
// stand-in.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BRAND_ID, liveModule, nowCanvas } from '../shell/__fixtures__/canvas';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const PERSON = '00000000-0000-4000-8000-0000000000e1';
const SAVED = '00000000-0000-4000-8000-0000000000c2';
const board = nowCanvas([liveModule(1)], { id: SAVED, kind: 'saved', name: 'Board' });
// Each case its own board: the open a page remembers lasts the whole file.
const boardId = (n: number) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`;
const STARTERS = new Set([boardId(4)]);
const boardOf = (id: string) =>
  id === SAVED
    ? board
    : nowCanvas([liveModule(1)], {
        id,
        kind: 'saved',
        name: `Board ${id.slice(-2)}`,
        createdBy: STARTERS.has(id) ? null : PERSON,
      });
const asked: string[] = [];
mock.module('@/lib/api/http', () => {
  const request = async ({ path }: { path: string }) => {
    asked.push(path);
    const id = (path.split('?')[0] ?? '').split('/').pop() ?? '';
    return boardOf(id);
  };
  return { request, http: { request } };
});

let useTabPrefetch: typeof import('./useTabPrefetch').useTabPrefetch;
let HOVER_INTENT_MS: number;
let LiveContextProvider: typeof import('../shell/LiveContext').LiveContextProvider;
let liveQueryKeys: typeof import('@/lib/live/cache').liveQueryKeys;
let useLiveCanvas: typeof import('@/lib/live/api').useLiveCanvas;
beforeAll(async () => {
  ({ useTabPrefetch, HOVER_INTENT_MS } = await import('./useTabPrefetch'));
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
  ({ liveQueryKeys } = await import('@/lib/live/cache'));
  ({ useLiveCanvas } = await import('@/lib/live/api'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  asked.length = 0;
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const pathOf = (url: string) => url.split('?')[0] ?? '';
const paramsOf = (url: string) => new URLSearchParams(url.split('?')[1] ?? '');

function Tab({ id }: { id: string }) {
  const prefetch = useTabPrefetch();
  return (
    <button type="button" data-testid="tab" {...prefetch(id)}>
      Board
    </button>
  );
}

function Board({ id }: { id: string }) {
  const { data } = useLiveCanvas(BRAND_ID, id);
  return <p data-testid="board">{data?.canvas.name ?? 'loading'}</p>;
}

function mount(id = SAVED) {
  const client = new QueryClient();
  const tree = (open: boolean) => (
    <QueryClientProvider client={client}>
      <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, readerId: null }}>
        <Tab id={id} />
        {open ? <Board id={id} /> : null}
      </LiveContextProvider>
    </QueryClientProvider>
  );
  const view = render(tree(false));
  return {
    client,
    tab: screen.getByTestId('tab'),
    open: () => view.rerender(tree(true)),
    close: () => view.rerender(tree(false)),
  };
}

describe('useTabPrefetch', () => {
  it('reads the board once the pointer rests on its tab', async () => {
    const { client, tab } = mount();
    fireEvent.pointerEnter(tab);
    expect(asked).toEqual([]);
    await act(() => sleep(HOVER_INTENT_MS + 30));
    expect(asked.map(pathOf)).toEqual([`/api/live/canvases/${SAVED}`]);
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

  it('says its read is a prefetch, beside the brand', async () => {
    const { tab } = mount(boardId(1));
    fireEvent.pointerEnter(tab);
    await act(() => sleep(HOVER_INTENT_MS + 30));
    expect(asked).toHaveLength(1);
    expect(paramsOf(asked[0] ?? '').get('prefetch')).toBe('1');
    expect(paramsOf(asked[0] ?? '').get('brandId')).toBe(BRAND_ID);
  });
});

describe('opening a board (useLiveCanvas)', () => {
  it('draws a prefetched board at once, then reads it once more as an open', async () => {
    const id = boardId(2);
    const { tab, open } = mount(id);
    fireEvent.focus(tab);
    await act(() => sleep(10));
    open();
    expect(screen.getByTestId('board').textContent).toBe('Board 02');
    await act(() => sleep(10));
    expect(asked.map((url) => paramsOf(url).get('prefetch'))).toEqual(['1', null]);
    expect(asked.map(pathOf)).toEqual([`/api/live/canvases/${id}`, `/api/live/canvases/${id}`]);
  });

  it('reads a board opened with no prefetch once, as an open', async () => {
    const { open } = mount(boardId(3));
    open();
    await act(() => sleep(10));
    expect(screen.getByTestId('board').textContent).toBe('Board 03');
    expect(asked).toHaveLength(1);
    expect(paramsOf(asked[0] ?? '').has('prefetch')).toBe(false);
  });

  it('does not read a starter board again: the Backend keeps only boards someone made', async () => {
    const { tab, open } = mount(boardId(4));
    fireEvent.focus(tab);
    await act(() => sleep(10));
    open();
    await act(() => sleep(10));
    expect(asked.map((url) => paramsOf(url).get('prefetch'))).toEqual(['1']);
  });

  it('reads a board only once as an open per page, however often it is prefetched after', async () => {
    const id = boardId(5);
    const { client, tab, open, close } = mount(id);
    open();
    await act(() => sleep(10));
    close();
    client.removeQueries({ queryKey: liveQueryKeys.canvas(BRAND_ID, id) });
    fireEvent.focus(tab);
    await act(() => sleep(10));
    open();
    await act(() => sleep(10));
    expect(asked.map((url) => paramsOf(url).get('prefetch'))).toEqual([null, '1']);
  });

  it('shares a prefetch still in flight, then reads once as an open', async () => {
    const id = boardId(6);
    const { tab, open } = mount(id);
    fireEvent.focus(tab);
    open();
    await act(() => sleep(10));
    expect(asked.map((url) => paramsOf(url).get('prefetch'))).toEqual(['1', null]);
  });
});
