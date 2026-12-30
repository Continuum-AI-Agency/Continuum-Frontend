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
import type { ServeLiveModules } from './realtime.served';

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

/**
 * The Backend's serve step, stood in: it answers the modules the test stored, as served, and
 * records every batch it was asked for.
 */
function backend() {
  const stored = new Map<string, LiveModule>();
  const asked: { canvasId: string; ids: string[] }[] = [];
  const serve: ServeLiveModules = async (_brandId, canvasId, ids) => {
    asked.push({ canvasId, ids: [...ids] });
    return ids.flatMap((id) => stored.get(id) ?? []);
  };
  const put = (...modules: LiveModule[]) => {
    for (const each of modules) stored.set(each.id, each);
  };
  return { stored, asked, serve, put, options: { serve, gatherMs: 0 } };
}

/** The stub the trigger sends for a module row (migration 20261216170000). */
const stubRow = (placed: LiveModule): Record<string, unknown> => ({
  id: placed.id,
  brand_id: BRAND,
  canvas_id: placed.canvasId,
  owner_user_id: null,
  state: placed.state,
  seq: placed.seq,
  updated_at: placed.updatedAt,
  zone: placed.zone,
  size: placed.size,
  pinned: placed.pinned,
  locked: placed.locked,
  session_agent: null,
  [LIVE_REALTIME_TABLE_KEY]: LIVE_REALTIME_TABLES.modules,
  [LIVE_REALTIME_TRUNCATED_KEY]: true,
});

/** The row the database trigger broadcast whole before the stubs (a module Jaina placed). */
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
/** The served read's window (0 ms here), its answer, and the fold. */
const served = async () => {
  for (let round = 0; round < 4; round += 1) await tick();
};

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
    const server = backend();
    // The Backend holds the module the page shows (still reading): the first join asks it again.
    server.put(module(A, 1));
    const tail = createLiveRealtimeTail(page.queryClient, BRAND, undefined, server.options);
    tail.onSubscribed();

    tail.onStatus('CHANNEL_ERROR');
    const caughtUp = tail.onSubscribed();
    await tick();
    expect(page.reads).toHaveLength(1);

    // The refetch's read was taken before Jaina's write; the stub lands while it is out.
    const placed = module(B, 2);
    server.put(placed);
    tail.onRow(stubRow(placed), { eventType: 'INSERT', old: {} });
    await served();
    expect(page.held()?.modules.map((held) => held.id)).toEqual([A, B]);

    page.reads.shift()?.(snapshot(module(A, 1)));
    await caughtUp;
    await served();

    expect(page.held()?.modules.map((held) => held.id)).toEqual([A, B]);
    expect(page.held()?.canvas.moduleIds).toEqual([A, B]);
    tail.dispose();
    page.unsubscribe();
  });

  test('a refetch that already holds the newer module keeps it', async () => {
    const page = watchedNowCanvas();
    await tick();
    page.reads.shift()?.(snapshot(module(A, 1)));
    await tick();
    const server = backend();
    const tail = createLiveRealtimeTail(page.queryClient, BRAND, undefined, server.options);
    tail.onSubscribed();
    tail.onStatus('CLOSED');
    const caughtUp = tail.onSubscribed();
    await tick();

    server.put(module(B, 2));
    tail.onRow(stubRow(module(B, 2)), { eventType: 'INSERT', old: {} });
    page.reads.shift()?.(snapshot(module(A, 1), module(B, 5)));
    await caughtUp;
    await served();

    expect(page.held()?.modules.find((held) => held.id === B)?.seq).toBe(5);
    tail.dispose();
    page.unsubscribe();
  });
});

// A module the page's read showed «Leyendo…» whose read landed before the realtime join: its row
// went out while nobody listened, and the module read «Leyendo…» until a reload (cq W53 C4).
describe('Live realtime first join', () => {
  const ready = (id: string, seq: number): LiveModule => ({
    ...module(id, seq),
    envelope: { status: 'ready', source: { surface: 'http' }, data: {} },
  });

  test('asks the serve step once for each module still reading, and refetches nothing', async () => {
    const page = watchedNowCanvas();
    await tick();
    page.reads.shift()?.(snapshot(module(A, 1), ready(B, 1)));
    await tick();
    const server = backend();
    // The read landed while the page was not yet listening.
    server.put(ready(A, 2));
    const tail = createLiveRealtimeTail(page.queryClient, BRAND, undefined, server.options);

    tail.onSubscribed();
    await served();
    expect(server.asked).toEqual([{ canvasId: CANVAS, ids: [A] }]);
    expect(page.reads).toHaveLength(0);
    expect(page.held()?.modules.find((held) => held.id === A)?.envelope.status).toBe('ready');

    // A later join with no drop asks nothing again.
    tail.onSubscribed();
    await served();
    expect(server.asked).toHaveLength(1);
    tail.dispose();
    page.unsubscribe();
  });

  test('waits for the page’s own read when it is still out, then asks for what it shows reading', async () => {
    const page = watchedNowCanvas();
    await tick();
    const server = backend();
    server.put(ready(A, 2));
    const tail = createLiveRealtimeTail(page.queryClient, BRAND, undefined, server.options);

    tail.onSubscribed();
    await served();
    expect(server.asked).toEqual([]);
    page.reads.shift()?.(snapshot(module(A, 1)));
    await served();
    expect(server.asked).toEqual([{ canvasId: CANVAS, ids: [A] }]);
    expect(page.held()?.modules[0]?.envelope.status).toBe('ready');
    tail.dispose();
    page.unsubscribe();
  });

  test('a page with nothing reading asks nothing', async () => {
    const page = watchedNowCanvas();
    await tick();
    page.reads.shift()?.(snapshot(ready(A, 1), ready(B, 1)));
    await tick();
    const server = backend();
    const tail = createLiveRealtimeTail(page.queryClient, BRAND, undefined, server.options);
    tail.onSubscribed();
    await served();
    expect(server.asked).toEqual([]);
    tail.dispose();
    page.unsubscribe();
  });
});

describe('Live realtime module rows', () => {
  test('an update is read from the serve step and a removal written, without a canvas refetch', async () => {
    const page = watchedNowCanvas();
    await tick();
    page.reads.shift()?.(snapshot(module(A, 1), module(B, 1)));
    await tick();
    const server = backend();
    const tail = createLiveRealtimeTail(page.queryClient, BRAND, undefined, server.options);

    const updated = { ...module(A, 2), title: 'Updated' };
    server.put(updated);
    tail.onRow(stubRow(updated), { eventType: 'UPDATE', old: {} });
    tail.onRow(
      { id: B, brand_id: BRAND, [LIVE_REALTIME_TABLE_KEY]: LIVE_REALTIME_TABLES.modules },
      { eventType: 'DELETE', old: {} },
    );
    await served();

    expect(page.reads).toHaveLength(0);
    expect(server.asked).toEqual([{ canvasId: CANVAS, ids: [A] }]);
    expect(page.held()?.modules.map((held) => held.title)).toEqual(['Updated']);
    expect(page.held()?.canvas.moduleIds).toEqual([A]);
    tail.dispose();
    page.unsubscribe();
  });

  test('a whole row’s words are never folded: the page holds only what the serve step served', async () => {
    const page = watchedNowCanvas();
    await tick();
    page.reads.shift()?.(snapshot(module(A, 1)));
    await tick();
    const server = backend();
    const tail = createLiveRealtimeTail(page.queryClient, BRAND, undefined, server.options);

    const stored = { ...module(A, 2), title: 'Internal: margin is thin', reason: 'Team note' };
    server.put({ ...module(A, 2), title: 'Reach', reason: '' });
    tail.onRow(broadcastRow(stored), { eventType: 'UPDATE', old: {} });
    // Nothing of the row is on the page while its served read is out.
    expect(JSON.stringify(page.held())).not.toContain('Internal');
    await served();

    expect(page.held()?.modules.map((held) => held.title)).toEqual(['Reach']);
    expect(JSON.stringify(page.held())).not.toContain('Team note');
    tail.dispose();
    page.unsubscribe();
  });

  test('a burst of stubs is one served read per canvas; an id it does not serve leaves the page', async () => {
    const page = watchedNowCanvas();
    await tick();
    page.reads.shift()?.(snapshot(module(A, 1), module(B, 1)));
    await tick();
    const server = backend();
    const tail = createLiveRealtimeTail(page.queryClient, BRAND, undefined, server.options);

    // A is served; B is no longer the reader's to see (the serve step leaves it out).
    server.put({ ...module(A, 2), title: 'A again' });
    tail.onRow(stubRow(module(A, 2)), { eventType: 'UPDATE', old: {} });
    tail.onRow(stubRow(module(B, 2)), { eventType: 'UPDATE', old: {} });
    tail.onRow(stubRow(module(A, 3)), { eventType: 'UPDATE', old: {} });
    await served();

    expect(server.asked).toEqual([{ canvasId: CANVAS, ids: [A, B] }]);
    expect(page.held()?.modules.map((held) => held.title)).toEqual(['A again']);
    expect(page.held()?.canvas.moduleIds).toEqual([A]);
    tail.dispose();
    page.unsubscribe();
  });

  test('a stub moves a held module at once and removes one, before any read', async () => {
    const page = watchedNowCanvas();
    await tick();
    page.reads.shift()?.(snapshot(module(A, 1), module(B, 1)));
    await tick();
    const server = backend();
    const tail = createLiveRealtimeTail(page.queryClient, BRAND, undefined, server.options);

    tail.onRow(stubRow({ ...module(A, 2), zone: 'rail', size: 'L', pinned: true }), {
      eventType: 'UPDATE',
      old: {},
    });
    tail.onRow(stubRow({ ...module(B, 2), state: 'removed' }), { eventType: 'UPDATE', old: {} });
    const moved = page.held()?.modules.find((held) => held.id === A);
    expect([moved?.zone, moved?.size, moved?.pinned]).toEqual(['rail', 'L', true]);
    expect(page.held()?.canvas.moduleIds).toEqual([A]);
    // An older stub never steps the layout back.
    tail.onRow(stubRow({ ...module(A, 0), zone: 'focus' }), { eventType: 'UPDATE', old: {} });
    expect(page.held()?.modules.find((held) => held.id === A)?.zone).toBe('rail');
    tail.dispose();
    page.unsubscribe();
  });

  test('a served read that fails falls back to reading the canvas', async () => {
    const page = watchedNowCanvas();
    await tick();
    page.reads.shift()?.(snapshot(module(A, 1)));
    await tick();
    const tail = createLiveRealtimeTail(page.queryClient, BRAND, undefined, {
      serve: async () => {
        throw new Error('not deployed');
      },
      gatherMs: 0,
    });
    tail.onRow(stubRow(module(A, 2)), { eventType: 'UPDATE', old: {} });
    await served();
    expect(page.reads).toHaveLength(1);
    tail.dispose();
    page.unsubscribe();
  });

  test('a row landing during the page’s own refetch (focus, stale) survives that refetch', async () => {
    const page = watchedNowCanvas();
    await tick();
    page.reads.shift()?.(snapshot(module(A, 1)));
    await tick();
    const server = backend();
    const tail = createLiveRealtimeTail(page.queryClient, BRAND, undefined, server.options);

    void page.queryClient.refetchQueries({ queryKey: liveQueryKeys.now(BRAND) });
    await tick();
    expect(page.reads).toHaveLength(1);
    server.put(module(B, 2));
    tail.onRow(stubRow(module(B, 2)), { eventType: 'INSERT', old: {} });
    await served();

    page.reads.shift()?.(snapshot(module(A, 1)));
    await served();

    expect(page.held()?.modules.map((held) => held.id)).toEqual([A, B]);
    tail.dispose();
    page.unsubscribe();
  });

  test('a truncated row reads only the module, on the canvas it sits on', async () => {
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
    const server = backend();
    server.put(module(A, 2));
    const tail = createLiveRealtimeTail(page.queryClient, BRAND, undefined, server.options);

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
    await served();

    expect(server.asked).toEqual([{ canvasId: CANVAS, ids: [A] }]);
    expect(page.reads).toHaveLength(0);
    expect(otherReads).toHaveLength(0);
    expect(page.held()?.modules[0]?.seq).toBe(2);
    tail.dispose();
    stopOther();
    page.unsubscribe();
  });
});
