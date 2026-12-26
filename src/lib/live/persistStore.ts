'use client';

// Live — where the kept canvases live in this browser (IndexedDB), and the sign-out that clears
// them. Apart from persist.ts so a caller that only clears (useAuth, on /login) does not pull the
// contracts schemas persist.ts parses entries with into its bundle.

import { forgetAllLiveBrands } from './canvasHint';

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
