// The browser-kept Live canvas (persist.ts): what is kept, what is read back, and when it is not.
// A map stands in for IndexedDB; the data is the neutral shell fixture.

import { afterEach, describe, expect, it } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import {
  BRAND_ID,
  liveModule,
  moduleId,
  nowCanvas,
} from '@/components/live/shell/__fixtures__/canvas';
import { liveQueryKeys } from './cache';
import {
  dropPersistedLiveExcept,
  LIVE_PERSIST_MAX_AGE_MS,
  type LivePersistedEntry,
  type LivePersistStore,
  livePersistBuster,
  livePersistKey,
  markUnconfirmedModule,
  persistedPartOf,
  persistLiveQueries,
  readPersisted,
  restoreLiveCanvas,
  restoreLiveQuery,
} from './persist';

const USER = '00000000-0000-4000-8000-0000000000a1';
const OTHER_USER = '00000000-0000-4000-8000-0000000000a2';
const SAVED = '00000000-0000-4000-8000-0000000000c2';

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

const board = () => nowCanvas([liveModule(1), liveModule(2, { size: 'L' })]);
const entry = (data: unknown, savedAt = Date.now()): LivePersistedEntry => ({
  buster: livePersistBuster(),
  savedAt,
  data,
});
const nowKey = livePersistKey(USER, BRAND_ID, 'now');
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

afterEach(() => markUnconfirmedModule(moduleId(9), false));

describe('persistedPartOf', () => {
  it('names the three board queries and nothing else', () => {
    expect(persistedPartOf(liveQueryKeys.now(BRAND_ID))?.part).toBe('now');
    expect(persistedPartOf(liveQueryKeys.canvases(BRAND_ID))?.part).toBe('canvases');
    expect(persistedPartOf(liveQueryKeys.canvas(BRAND_ID, SAVED))?.part).toBe(`canvas:${SAVED}`);
    expect(persistedPartOf(liveQueryKeys.sessions(BRAND_ID))).toBeNull();
    expect(persistedPartOf(['live', 'scout-rules', BRAND_ID, 'rules'])).toBeNull();
    expect(persistedPartOf(['other', BRAND_ID, 'now'])).toBeNull();
  });
});

describe('livePersistBuster', () => {
  it('is stable and carries the schema version and the catalog fingerprint', () => {
    expect(livePersistBuster()).toBe(livePersistBuster());
    expect(livePersistBuster()).toMatch(/^\d+:[0-9a-z]+$/);
  });
});

describe('readPersisted', () => {
  it('reads back a kept board parsed against the contract', async () => {
    const store = mapStore();
    await store.set(nowKey, entry(board(), 1_000));
    const kept = await readPersisted(store, nowKey, 'canvas', 2_000);
    expect(kept?.savedAt).toBe(1_000);
    expect((kept?.data as ReturnType<typeof board>).modules.map((m) => m.id)).toEqual([
      moduleId(1),
      moduleId(2),
    ]);
  });

  it('drops an entry from another catalog, one past a day, one from the future, a bad shape', async () => {
    const store = mapStore();
    const now = 10 * LIVE_PERSIST_MAX_AGE_MS;
    const cases: [string, LivePersistedEntry][] = [
      ['buster', { buster: 'other', savedAt: now, data: board() }],
      ['old', entry(board(), now - LIVE_PERSIST_MAX_AGE_MS - 1)],
      ['future', entry(board(), now + 1)],
      ['shape', entry({ canvas: { id: 'not-a-board' }, modules: 'x' }, now)],
    ];
    for (const [key, value] of cases) await store.set(key, value);
    for (const [key] of cases) {
      expect(await readPersisted(store, key, 'canvas', now)).toBeNull();
    }
    await sleep(0);
    expect(store.map.size).toBe(0);
  });

  it('keeps an entry exactly a day old', async () => {
    const store = mapStore();
    const now = 5 * LIVE_PERSIST_MAX_AGE_MS;
    await store.set(nowKey, entry(board(), now - LIVE_PERSIST_MAX_AGE_MS));
    expect(await readPersisted(store, nowKey, 'canvas', now)).not.toBeNull();
  });

  it('is null when the store throws', async () => {
    const store = { ...mapStore(), get: async () => Promise.reject(new Error('blocked')) };
    expect(await readPersisted(store, nowKey, 'canvas')).toBeNull();
  });
});

describe('restoreLiveQuery', () => {
  it('fills an empty query, dated when it was kept', async () => {
    const store = mapStore();
    const savedAt = Date.now() - 60_000;
    await store.set(nowKey, entry(board(), savedAt));
    const client = new QueryClient();
    expect(await restoreLiveQuery(client, store, USER, liveQueryKeys.now(BRAND_ID))).toBe(true);
    expect(client.getQueryData(liveQueryKeys.now(BRAND_ID))).toEqual(board());
    expect(client.getQueryState(liveQueryKeys.now(BRAND_ID))?.dataUpdatedAt).toBe(savedAt);
  });

  it('never overwrites a query that holds a read', async () => {
    const store = mapStore();
    await store.set(nowKey, entry(board()));
    const client = new QueryClient();
    const served = nowCanvas([liveModule(7)]);
    client.setQueryData(liveQueryKeys.now(BRAND_ID), served);
    expect(await restoreLiveQuery(client, store, USER, liveQueryKeys.now(BRAND_ID))).toBe(false);
    expect(client.getQueryData(liveQueryKeys.now(BRAND_ID))).toBe(served);
  });

  it("reads only this person's entries", async () => {
    const store = mapStore();
    await store.set(livePersistKey(OTHER_USER, BRAND_ID, 'now'), entry(board()));
    const client = new QueryClient();
    expect(await restoreLiveQuery(client, store, USER, liveQueryKeys.now(BRAND_ID))).toBe(false);
    expect(client.getQueryData(liveQueryKeys.now(BRAND_ID))).toBeUndefined();
  });

  it('restoreLiveCanvas puts back the opened board and the tab row', async () => {
    const store = mapStore();
    const saved = nowCanvas([liveModule(3)], { id: SAVED, kind: 'saved', name: 'Board' });
    const row = { canvases: [saved.canvas] };
    await store.set(livePersistKey(USER, BRAND_ID, `canvas:${SAVED}`), entry(saved));
    await store.set(livePersistKey(USER, BRAND_ID, 'canvases'), entry(row));
    const client = new QueryClient();
    expect(await restoreLiveCanvas(client, store, USER, BRAND_ID, SAVED)).toEqual([true, true]);
    expect(client.getQueryData(liveQueryKeys.canvas(BRAND_ID, SAVED))).toEqual(saved);
    expect(client.getQueryData(liveQueryKeys.canvases(BRAND_ID))).toEqual(row);
  });
});

describe('persistLiveQueries', () => {
  it('writes each board once per burst, after the delay', async () => {
    const store = mapStore();
    const client = new QueryClient();
    const written: string[] = [];
    const stop = persistLiveQueries(client, store, USER, BRAND_ID, {
      delayMs: 10,
      onWritten: (part) => written.push(part),
    });
    client.setQueryData(liveQueryKeys.now(BRAND_ID), nowCanvas([liveModule(1)]));
    client.setQueryData(liveQueryKeys.now(BRAND_ID), board());
    client.setQueryData(liveQueryKeys.sessions(BRAND_ID), { sessions: [] });
    expect(store.map.size).toBe(0);
    await sleep(40);
    stop();
    expect(written).toEqual(['now']);
    expect([...store.map.keys()]).toEqual([nowKey]);
    expect(store.map.get(nowKey)?.data).toEqual(board());
    expect(store.map.get(nowKey)?.buster).toBe(livePersistBuster());
  });

  it("keeps what the page already holds, a server read handed in as a query's initial data", async () => {
    const store = mapStore();
    const client = new QueryClient();
    // A first visit: the Now read the server made, held fresh, so no fetch (and no success) follows.
    client.getQueryCache().build(client, {
      queryKey: liveQueryKeys.now(BRAND_ID),
      initialData: board(),
      initialDataUpdatedAt: Date.now(),
    });
    const written: string[] = [];
    const stop = persistLiveQueries(client, store, USER, BRAND_ID, {
      delayMs: 5,
      onWritten: (part) => written.push(part),
    });
    // A board opened after: its query is added holding initial data too.
    client.getQueryCache().build(client, {
      queryKey: liveQueryKeys.canvas(BRAND_ID, SAVED),
      initialData: nowCanvas([liveModule(3)], { id: SAVED, kind: 'saved', name: 'Board' }),
    });
    await sleep(30);
    stop();
    expect(written.sort()).toEqual([`canvas:${SAVED}`, 'now']);
    expect(store.map.get(nowKey)?.data).toEqual(board());
  });

  it("ignores another brand's boards and stops when unsubscribed", async () => {
    const store = mapStore();
    const client = new QueryClient();
    const stop = persistLiveQueries(client, store, USER, BRAND_ID, { delayMs: 5 });
    client.setQueryData(liveQueryKeys.now('00000000-0000-4000-8000-0000000000b2'), board());
    stop();
    client.setQueryData(liveQueryKeys.now(BRAND_ID), board());
    await sleep(25);
    expect(store.map.size).toBe(0);
  });

  it('never keeps a module placed before the Backend answered', async () => {
    const store = mapStore();
    const client = new QueryClient();
    const stop = persistLiveQueries(client, store, USER, BRAND_ID, { delayMs: 5 });
    markUnconfirmedModule(moduleId(9), true);
    client.setQueryData(
      liveQueryKeys.now(BRAND_ID),
      nowCanvas([
        liveModule(1),
        liveModule(9, { envelope: { status: 'pending', source: { surface: 'http' } } }),
      ]),
    );
    await sleep(25);
    stop();
    const kept = store.map.get(nowKey)?.data as ReturnType<typeof board>;
    expect(kept.canvas.moduleIds).toEqual([moduleId(1)]);
    expect(kept.modules.map((m) => m.id)).toEqual([moduleId(1)]);
  });

  it('does not write back a copy it just restored', async () => {
    const store = mapStore();
    const savedAt = Date.now() - 60_000;
    await store.set(nowKey, entry(board(), savedAt));
    const client = new QueryClient();
    const stop = persistLiveQueries(client, store, USER, BRAND_ID, { delayMs: 5 });
    expect(await restoreLiveQuery(client, store, USER, liveQueryKeys.now(BRAND_ID))).toBe(true);
    await sleep(25);
    stop();
    expect(store.map.get(nowKey)?.savedAt).toBe(savedAt);
  });
});

describe('dropPersistedLiveExcept', () => {
  it("drops every other person's entries, and all of them with no one signed in", async () => {
    const store = mapStore();
    await store.set(nowKey, entry(board()));
    await store.set(livePersistKey(OTHER_USER, BRAND_ID, 'now'), entry(board()));
    await dropPersistedLiveExcept(store, USER);
    expect([...store.map.keys()]).toEqual([nowKey]);
    await dropPersistedLiveExcept(store, null);
    expect(store.map.size).toBe(0);
  });
});
