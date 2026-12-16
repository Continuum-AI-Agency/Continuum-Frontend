import { describe, expect, test } from 'bun:test';
import {
  LIVE_REALTIME_TABLE_KEY,
  LIVE_REALTIME_TABLES,
  LIVE_REALTIME_TRUNCATED_KEY,
  type LiveCanvas,
  type LiveModule,
  type LiveNowResponse,
  liveModuleToRow,
} from '@continuum/contracts';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { liveQueryKeys } from './cache';
import { createLiveRealtimeTail } from './realtime';

const BRAND = '00000000-0000-4000-8000-300000000001';
const CANVAS = '00000000-0000-4000-8000-3000000000aa';
const A = '00000000-0000-4000-8000-300000000011';
const B = '00000000-0000-4000-8000-300000000012';

const canvas = (moduleIds: string[]): LiveCanvas => ({
  id: CANVAS,
  brandId: BRAND,
  name: 'Now',
  kind: 'now',
  locked: false,
  moduleIds,
  turn: 1,
  createdBy: null,
  createdAt: '2026-12-02T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
});

const module = (id: string, seq: number): LiveModule => ({
  id,
  brandId: BRAND,
  canvasId: CANVAS,
  type: 'home-brief',
  archetype: 'narrative',
  title: `Module ${id.slice(-2)}`,
  reason: '',
  origin: 'jaina',
  sessionRef: null,
  params: {},
  spec: { tool: 'home', args: {} },
  envelope: { status: 'pending', source: { surface: 'http' } },
  zone: 'focus',
  size: 'M',
  pinned: false,
  locked: false,
  state: 'active',
  turn: 1,
  createdAt: '2026-12-02T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
  seq,
});

/** The row the database trigger broadcasts for a module Jaina placed. */
const broadcastRow = (placed: LiveModule): Record<string, unknown> => ({
  ...liveModuleToRow(placed),
  seq: placed.seq,
  created_at: placed.createdAt,
  updated_at: placed.updatedAt,
  [LIVE_REALTIME_TABLE_KEY]: LIVE_REALTIME_TABLES.modules,
});

const snapshot = (...modules: LiveModule[]): LiveNowResponse => ({
  canvas: canvas(modules.map((held) => held.id)),
  modules,
});

/** A Now canvas query the page is watching, whose reads the test answers by hand. */
function watchedNowCanvas() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const reads: ((value: LiveNowResponse) => void)[] = [];
  const observer = new QueryObserver(queryClient, {
    queryKey: liveQueryKeys.now(BRAND),
    queryFn: () => new Promise<LiveNowResponse>((resolve) => reads.push(resolve)),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const unsubscribe = observer.subscribe(() => undefined);
  const held = () => queryClient.getQueryData<LiveNowResponse>(liveQueryKeys.now(BRAND));
  return { queryClient, reads, held, unsubscribe };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('Live realtime reconnect', () => {
  test('a drop and rejoin refetches the canvas once; a join with no drop refetches nothing', async () => {
    const page = watchedNowCanvas();
    await tick();
    page.reads.shift()?.(snapshot(module(A, 1)));
    await tick();
    const tail = createLiveRealtimeTail(page.queryClient, BRAND);

    tail.onStatus('SUBSCRIBED');
    tail.onSubscribed();
    await tick();
    expect(page.reads).toHaveLength(0);

    // One outage can report several statuses and more than one join.
    tail.onStatus('CHANNEL_ERROR');
    tail.onStatus('TIMED_OUT');
    tail.onStatus('SUBSCRIBED');
    const caughtUp = tail.onSubscribed();
    tail.onSubscribed();
    await tick();
    expect(page.reads).toHaveLength(1);
    page.reads.shift()?.(snapshot(module(A, 1)));
    await caughtUp;

    tail.onSubscribed();
    await tick();
    expect(page.reads).toHaveLength(0);
    page.unsubscribe();
  });

  test('a module Jaina places while the refetch is in flight is still on the canvas after it', async () => {
    const page = watchedNowCanvas();
    await tick();
    page.reads.shift()?.(snapshot(module(A, 1)));
    await tick();
    const tail = createLiveRealtimeTail(page.queryClient, BRAND);
    tail.onSubscribed();

    tail.onStatus('CHANNEL_ERROR');
    const caughtUp = tail.onSubscribed();
    await tick();
    expect(page.reads).toHaveLength(1);

    // The refetch's read was taken before Jaina's write; the broadcast lands while it is out.
    const placed = module(B, 2);
    tail.onRow(broadcastRow(placed), { eventType: 'INSERT', old: {} });
    expect(page.held()?.modules.map((held) => held.id)).toEqual([A, B]);

    page.reads.shift()?.(snapshot(module(A, 1)));
    await caughtUp;

    expect(page.held()?.modules.map((held) => held.id)).toEqual([A, B]);
    expect(page.held()?.canvas.moduleIds).toEqual([A, B]);
    page.unsubscribe();
  });

  test('a refetch that already holds the newer module keeps it', async () => {
    const page = watchedNowCanvas();
    await tick();
    page.reads.shift()?.(snapshot(module(A, 1)));
    await tick();
    const tail = createLiveRealtimeTail(page.queryClient, BRAND);
    tail.onSubscribed();
    tail.onStatus('CLOSED');
    const caughtUp = tail.onSubscribed();
    await tick();

    tail.onRow(broadcastRow(module(B, 2)), { eventType: 'INSERT', old: {} });
    page.reads.shift()?.(snapshot(module(A, 1), module(B, 5)));
    await caughtUp;

    expect(page.held()?.modules.find((held) => held.id === B)?.seq).toBe(5);
    page.unsubscribe();
  });
});

describe('Live realtime module rows', () => {
  test('an update and a removal are written into the canvas cache without a refetch', async () => {
    const page = watchedNowCanvas();
    await tick();
    page.reads.shift()?.(snapshot(module(A, 1), module(B, 1)));
    await tick();
    const tail = createLiveRealtimeTail(page.queryClient, BRAND);

    const updated = { ...module(A, 2), title: 'Updated' };
    tail.onRow(broadcastRow(updated), { eventType: 'UPDATE', old: {} });
    tail.onRow(
      { id: B, brand_id: BRAND, [LIVE_REALTIME_TABLE_KEY]: LIVE_REALTIME_TABLES.modules },
      { eventType: 'DELETE', old: {} },
    );
    await tick();

    expect(page.reads).toHaveLength(0);
    expect(page.held()?.modules.map((held) => held.title)).toEqual(['Updated']);
    expect(page.held()?.canvas.moduleIds).toEqual([A]);
    tail.dispose();
    page.unsubscribe();
  });

  test('a row landing during the page’s own refetch (focus, stale) survives that refetch', async () => {
    const page = watchedNowCanvas();
    await tick();
    page.reads.shift()?.(snapshot(module(A, 1)));
    await tick();
    const tail = createLiveRealtimeTail(page.queryClient, BRAND);

    void page.queryClient.refetchQueries({ queryKey: liveQueryKeys.now(BRAND) });
    await tick();
    expect(page.reads).toHaveLength(1);
    tail.onRow(broadcastRow(module(B, 2)), { eventType: 'INSERT', old: {} });

    page.reads.shift()?.(snapshot(module(A, 1)));
    await tick();
    await tick();

    expect(page.held()?.modules.map((held) => held.id)).toEqual([A, B]);
    tail.dispose();
    page.unsubscribe();
  });

  test('a truncated row refetches only the canvas it sits on', async () => {
    const page = watchedNowCanvas();
    await tick();
    page.reads.shift()?.(snapshot(module(A, 1)));
    await tick();
    const otherReads: (() => void)[] = [];
    const OTHER = '00000000-0000-4000-8000-3000000000bb';
    const other = new QueryObserver(page.queryClient, {
      queryKey: liveQueryKeys.canvas(BRAND, OTHER),
      queryFn: () =>
        new Promise<LiveNowResponse>((resolve) =>
          otherReads.push(() =>
            resolve({ canvas: { ...canvas([]), id: OTHER, kind: 'saved' }, modules: [] }),
          ),
        ),
      staleTime: Number.POSITIVE_INFINITY,
    });
    const stopOther = other.subscribe(() => undefined);
    await tick();
    otherReads.shift()?.();
    await tick();
    const tail = createLiveRealtimeTail(page.queryClient, BRAND);

    tail.onRow(
      {
        id: A,
        brand_id: BRAND,
        canvas_id: CANVAS,
        [LIVE_REALTIME_TABLE_KEY]: LIVE_REALTIME_TABLES.modules,
        [LIVE_REALTIME_TRUNCATED_KEY]: true,
      },
      { eventType: 'UPDATE', old: {} },
    );
    await tick();

    expect(page.reads).toHaveLength(1);
    expect(otherReads).toHaveLength(0);
    tail.dispose();
    stopOther();
    page.unsubscribe();
  });
});
