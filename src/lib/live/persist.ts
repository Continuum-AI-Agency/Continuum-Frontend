'use client';

// Live — the last canvas a person saw, kept in this browser (speed lever 4, "instant canvas").
//
// A revisit paints the canvas the person left (Now, a panel tab, the tab row) from IndexedDB at
// once; the Backend's answer then reconciles it the way any newer read does (seq wins, cache.ts).
//   - Kept per person, brand and query: `<userId>\n<brandId>\n<part>`, where part is `now`,
//     `canvas:<id>` or `canvases`. Another person signing in to this browser never reads them, and a
//     sign-out (or a session lost) deletes them all (react-query provider).
//   - The buster is the slim catalog's version: an entry written while the catalog placed a type at
//     another size (or knew other types) is never drawn, so a deploy that changes the catalog cannot
//     paint a stale layout. Entries older than a day are dropped unread.
//   - An entry is parsed against the contracts schema before it reaches the cache: a shape this
//     build does not read is dropped, never drawn.
//   - Restoring never overwrites a read: it lands only in a query that holds nothing yet.
// IndexedDB writes are debounced and made when the browser is idle, so a burst of realtime folds is
// one write. A browser without IndexedDB (or a private window that refuses it) keeps nothing.
//
// The `continuum-live-canvas` cookie (canvasHint.ts) lists the brands this browser holds a canvas
// for, so the page knows it can send the shell without waiting for the Backend's read.

import {
  type LiveCanvasesResponse,
  type LiveModule,
  type LiveNowResponse,
  liveCanvasesResponseSchema,
  liveNowResponseSchema,
} from '@continuum/contracts';
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { liveQueryKeys } from './cache';
import { forgetAllLiveBrands } from './canvasHint';
import { LIVE_CATALOG_INDEX_DATA } from './catalogIndex.generated';

/** Entries older than this are dropped unread (TanStack's persister default). */
export const LIVE_PERSIST_MAX_AGE_MS = 24 * 60 * 60_000;
/** One write per query per burst of changes. */
export const LIVE_PERSIST_WRITE_DELAY_MS = 1_000;
/** Bump when what an entry holds changes shape outside the contracts schema. */
const PERSIST_SCHEMA = 1;

export type LivePersistedEntry = {
  buster: string;
  savedAt: number;
  data: unknown;
};

/** The few calls the persister makes of its store (IndexedDB in the browser, a map in tests). */
export type LivePersistStore = {
  get(key: string): Promise<LivePersistedEntry | undefined>;
  set(key: string, entry: LivePersistedEntry): Promise<void>;
  delete(key: string): Promise<void>;
  keys(): Promise<string[]>;
  clear(): Promise<void>;
};

/** FNV-1a, 32 bits: a short, stable fingerprint of the slim catalog. */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    // biome-ignore lint/suspicious/noBitwiseOperators: FNV-1a is defined via XOR
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  // biome-ignore lint/suspicious/noBitwiseOperators: unsigned 32-bit coercion for the digest
  return (hash >>> 0).toString(36);
}

let buster: string | null = null;
/** The catalog version an entry must carry to be read. */
export function livePersistBuster(): string {
  buster ??= `${PERSIST_SCHEMA}:${fingerprint(JSON.stringify(LIVE_CATALOG_INDEX_DATA))}`;
  return buster;
}

type Part = { part: string; key: QueryKey; kind: 'canvas' | 'canvases' };

/** The Live queries kept in the browser, by their key; null for every other query. */
export function persistedPartOf(key: QueryKey): Part | null {
  if (key[0] !== 'live' || typeof key[1] !== 'string') return null;
  if (key.length === 3 && key[2] === 'now') return { part: 'now', key, kind: 'canvas' };
  if (key.length === 3 && key[2] === 'canvases') return { part: 'canvases', key, kind: 'canvases' };
  if (key.length === 4 && key[2] === 'canvas' && typeof key[3] === 'string') {
    return { part: `canvas:${key[3]}`, key, kind: 'canvas' };
  }
  return null;
}

export const livePersistKey = (userId: string, brandId: string, part: string) =>
  `${userId}\n${brandId}\n${part}`;

/** Modules placed on the page before the Backend answered (an optimistic place): never kept. */
const unconfirmed = new Set<string>();
export function markUnconfirmedModule(id: string, held: boolean): void {
  if (held) unconfirmed.add(id);
  else unconfirmed.delete(id);
}

function withoutUnconfirmed(response: LiveNowResponse): LiveNowResponse {
  if (unconfirmed.size === 0) return response;
  if (!response.modules.some((module: LiveModule) => unconfirmed.has(module.id))) return response;
  return {
    canvas: {
      ...response.canvas,
      moduleIds: response.canvas.moduleIds.filter((id) => !unconfirmed.has(id)),
    },
    modules: response.modules.filter((module) => !unconfirmed.has(module.id)),
  };
}

/** Reads one entry back as cache data, or null (absent, another catalog, too old, wrong shape). */
export async function readPersisted(
  store: LivePersistStore,
  key: string,
  kind: Part['kind'],
  now: number = Date.now(),
): Promise<{ data: LiveNowResponse | LiveCanvasesResponse; savedAt: number } | null> {
  let entry: LivePersistedEntry | undefined;
  try {
    entry = await store.get(key);
  } catch {
    return null;
  }
  if (!entry) return null;
  const fresh =
    entry.buster === livePersistBuster() &&
    entry.savedAt <= now &&
    now - entry.savedAt <= LIVE_PERSIST_MAX_AGE_MS;
  const parsed = fresh
    ? (kind === 'canvas' ? liveNowResponseSchema : liveCanvasesResponseSchema).safeParse(entry.data)
    : null;
  if (!parsed?.success) {
    void store.delete(key).catch(() => undefined);
    return null;
  }
  return { data: parsed.data, savedAt: entry.savedAt };
}

/** Data put back from the browser: writing it again would only make an old copy look new. */
const restored = new WeakSet<object>();

/**
 * Puts the kept copy of one Live query into the cache, unless the query already holds something
 * (the server's read, a fetch that answered first). True when it painted from the browser.
 */
export async function restoreLiveQuery(
  queryClient: QueryClient,
  store: LivePersistStore,
  userId: string,
  key: QueryKey,
): Promise<boolean> {
  const part = persistedPartOf(key);
  const brandId = key[1];
  if (!part || typeof brandId !== 'string') return false;
  if (queryClient.getQueryData(key) !== undefined) return false;
  const kept = await readPersisted(store, livePersistKey(userId, brandId, part.part), part.kind);
  if (!kept || queryClient.getQueryData(key) !== undefined) return false;
  restored.add(kept.data);
  queryClient.setQueryData(key, kept.data, { updatedAt: kept.savedAt });
  return true;
}

/** Restores what this brand's Live page reads first: its tab row, and the board being opened. */
export function restoreLiveCanvas(
  queryClient: QueryClient,
  store: LivePersistStore,
  userId: string,
  brandId: string,
  canvasId: string | null,
): Promise<boolean[]> {
  return Promise.all([
    restoreLiveQuery(
      queryClient,
      store,
      userId,
      canvasId ? liveQueryKeys.canvas(brandId, canvasId) : liveQueryKeys.now(brandId),
    ),
    restoreLiveQuery(queryClient, store, userId, liveQueryKeys.canvases(brandId)),
  ]);
}

const idle = (fn: () => void) => {
  const w = globalThis as typeof globalThis & {
    requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number;
  };
  if (typeof w.requestIdleCallback === 'function') w.requestIdleCallback(fn, { timeout: 2_000 });
  else setTimeout(fn, 0);
};

/**
 * Keeps this brand's Live queries in the store: what they hold when called (the server's first
 * read included) and every change after (a read, a realtime fold, an op's answer), one debounced
 * write per query. Returns the unsubscribe.
 */
export function persistLiveQueries(
  queryClient: QueryClient,
  store: LivePersistStore,
  userId: string,
  brandId: string,
  options: { delayMs?: number; onWritten?: (part: string) => void } = {},
): () => void {
  const delay = options.delayMs ?? LIVE_PERSIST_WRITE_DELAY_MS;
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const write = (key: QueryKey, part: Part) => {
    const data = queryClient.getQueryData(key);
    if (data === undefined || (typeof data === 'object' && data !== null && restored.has(data)))
      return;
    const kept = part.kind === 'canvas' ? withoutUnconfirmed(data as LiveNowResponse) : data;
    const entry: LivePersistedEntry = {
      buster: livePersistBuster(),
      savedAt: Date.now(),
      data: kept,
    };
    void store
      .set(livePersistKey(userId, brandId, part.part), entry)
      .then(() => options.onWritten?.(part.part))
      .catch(() => undefined);
  };
  const schedule = (key: QueryKey) => {
    if (key[1] !== brandId) return;
    const part = persistedPartOf(key);
    if (!part) return;
    const id = part.part;
    const held = timers.get(id);
    if (held) clearTimeout(held);
    timers.set(
      id,
      setTimeout(() => {
        timers.delete(id);
        idle(() => write(key, part));
      }, delay),
    );
  };
  const cache = queryClient.getQueryCache();
  // What the page already holds: a first visit's Now comes from the server as the query's initial
  // data, which no fetch follows while it is fresh, so no success event would ever keep it.
  for (const query of cache.findAll({ queryKey: liveQueryKeys.all(brandId) })) {
    if (query.state.data !== undefined) schedule(query.queryKey);
  }
  const unsubscribe = cache.subscribe((event) => {
    const added = event.type === 'added' && event.query.state.data !== undefined;
    const answered = event.type === 'updated' && event.action.type === 'success';
    if (added || answered) schedule(event.query.queryKey);
  });
  return () => {
    unsubscribe();
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
  };
}

/** Drops every entry not kept for this person (another one signed in to this browser). */
export async function dropPersistedLiveExcept(
  store: LivePersistStore,
  userId: string | null,
): Promise<void> {
  try {
    const keys = await store.keys();
    await Promise.all(
      keys
        .filter((key) => !userId || !key.startsWith(`${userId}\n`))
        .map((key) => store.delete(key)),
    );
  } catch {
    // Nothing kept to drop.
  }
}

// ---------------------------------------------------------------------------------------------
// IndexedDB.

const DB_NAME = 'continuum-live';
const STORE_NAME = 'canvases';

const NO_STORE: LivePersistStore = {
  get: async () => undefined,
  set: async () => undefined,
  delete: async () => undefined,
  keys: async () => [],
  clear: async () => undefined,
};

function requestOf<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

let opening: Promise<IDBDatabase> | null = null;
function openDatabase(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('blocked'));
  }).catch((error: unknown) => {
    opening = null;
    throw error;
  });
  return opening;
}

async function inStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDatabase();
  return requestOf(run(db.transaction(STORE_NAME, mode).objectStore(STORE_NAME)));
}

const indexedDbStore: LivePersistStore = {
  get: (key) =>
    inStore('readonly', (store) => store.get(key) as IDBRequest<LivePersistedEntry | undefined>),
  set: async (key, entry) => {
    await inStore('readwrite', (store) => store.put(entry, key));
  },
  delete: async (key) => {
    await inStore('readwrite', (store) => store.delete(key));
  },
  keys: async () =>
    (await inStore('readonly', (store) => store.getAllKeys())).filter(
      (key): key is string => typeof key === 'string',
    ),
  clear: async () => {
    await inStore('readwrite', (store) => store.clear());
  },
};

/** The browser's store, or one that keeps nothing where IndexedDB is missing. */
export function livePersistStore(): LivePersistStore {
  return typeof indexedDB === 'undefined' ? NO_STORE : indexedDbStore;
}

/** Sign-out or a lost session: nothing of any brand stays in this browser. */
export function clearPersistedLive(): void {
  forgetAllLiveBrands();
  void livePersistStore()
    .clear()
    .catch(() => undefined);
}
