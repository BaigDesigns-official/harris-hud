export const DB_NAME = 'harris-vault';
// v4: baseline schema. Stores requested dynamically after this version are
// created by reopening at db.version + 1 inside ensureStore().
export const DB_VERSION = 4;

export const STORE_RECORDS = 'records';
export const STORE_META = 'meta';
export const STORE_LOCKOUT = 'lockout';
export const STORE_TRUSTED = 'trustedDevice';
export const STORE_THREADS = 'threads';
export const STORE_MEMORY = 'memory';
export const STORE_SOUL = 'soul';
export const STORE_SETTINGS = 'settings';
export const STORE_COUNTERS = 'counters';

const ALL_STORES = [
  STORE_RECORDS,
  STORE_META,
  STORE_LOCKOUT,
  STORE_TRUSTED,
  STORE_THREADS,
  STORE_MEMORY,
  STORE_SOUL,
  STORE_SETTINGS,
  STORE_COUNTERS,
] as const;

let dbPromise: Promise<IDBDatabase> | null = null;
let useMemory = false;

/** True once IndexedDB has failed and the in-memory backend took over. */
export function memoryBackendActive(): boolean {
  return useMemory;
}

// Fallback backend for sandboxed preview iframes where indexedDB.open throws
// (SecurityError) or transactions abort.
const memoryStores = new Map<string, Map<string, unknown>>();

function memStore(store: string): Map<string, unknown> {
  let m = memoryStores.get(store);
  if (!m) {
    m = new Map();
    memoryStores.set(store, m);
  }
  return m;
}

function openAt(version: number, extraStores: readonly string[]): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, version);
    req.onupgradeneeded = () => {
      const db = req.result;
      const wanted = new Set<string>([...ALL_STORES, ...extraStores]);
      for (const name of wanted) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
    req.onblocked = () => reject(new Error('IndexedDB open blocked by another tab'));
  });
}

function missingStores(db: IDBDatabase): string[] {
  return ALL_STORES.filter((name) => !db.objectStoreNames.contains(name));
}

export async function openDB(): Promise<IDBDatabase> {
  if (useMemory) throw new Error('IndexedDB unavailable; using memory fallback');
  if (dbPromise) return dbPromise;
  dbPromise = (async () => {
    let db = await openAt(DB_VERSION, []);
    const missing = missingStores(db);
    if (missing.length > 0) {
      // Stale/corrupt DB at version >= requested: no upgrade ran, stores absent.
      // Drop and rebuild from scratch.
      db.close();
      dbPromise = null;
      await new Promise<void>((resolve) => {
        const del = indexedDB.deleteDatabase(DB_NAME);
        del.onsuccess = () => resolve();
        del.onerror = () => resolve();
        del.onblocked = () => resolve();
      });
      db = await openAt(DB_VERSION, []);
      const stillMissing = missingStores(db);
      if (stillMissing.length > 0) {
        dbPromise = null;
        throw new Error(`IndexedDB schema incomplete after rebuild: missing ${stillMissing.join(', ')}`);
      }
    }
    return db;
  })();
  try {
    return await dbPromise;
  } catch (e) {
    dbPromise = null;
    throw e;
  }
}

/**
 * Guarantees `store` exists before transaction() runs. If the open connection
 * lacks it, closes the connection and reopens at db.version + 1, creating the
 * store (plus any other known-but-missing stores) in onupgradeneeded.
 */
async function ensureStore(db: IDBDatabase, store: string): Promise<IDBDatabase> {
  if (db.objectStoreNames.contains(store)) return db;
  const nextVersion = db.version + 1;
  db.close();
  dbPromise = null;
  const fresh = await openAt(nextVersion, [store]);
  dbPromise = Promise.resolve(fresh);
  return fresh;
}

async function withStore(
  store: string,
  mode: IDBTransactionMode,
  run: (os: IDBObjectStore) => IDBRequest<unknown> | void,
): Promise<void> {
  if (useMemory) return;
  try {
    const db = await openDB();
    const ready = await ensureStore(db, store);
    const tx = ready.transaction(store, mode);
    const req = run(tx.objectStore(store));
    await txDone(tx);
    void req;
  } catch (err) {
    // Sandboxed iframe or corrupted schema: degrade to in-memory backend.
    if (err instanceof Error && err.message.includes('memory fallback')) throw err;
    useMemory = true;
    dbPromise = null;
  }
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB tx failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB tx aborted'));
  });
}

function reqAs<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

export async function idbPut(store: string, key: string, value: unknown): Promise<void> {
  await withStore(store, 'readwrite', (os) => {
    os.put(value, key);
  });
  if (useMemory) memStore(store).set(key, value);
}

export async function idbGet<T>(store: string, key: string): Promise<T | undefined> {
  if (useMemory) return memStore(store).get(key) as T | undefined;
  let result: T | undefined;
  await withStore(store, 'readonly', (os) => {
    void reqAs<T | undefined>(os.get(key) as IDBRequest<T | undefined>).then((v) => {
      result = v;
    });
  });
  if (useMemory) return memStore(store).get(key) as T | undefined;
  return result;
}

export function probeMemoryBackend(): boolean {
  return useMemory;
}

export async function idbDelete(store: string, key: string): Promise<void> {
  await withStore(store, 'readwrite', (os) => {
    os.delete(key);
  });
  if (useMemory) memStore(store).delete(key);
}

export async function idbGetAll<T>(store: string): Promise<T[]> {
  if (useMemory) return Array.from(memStore(store).values()) as T[];
  let result: T[] = [];
  await withStore(store, 'readonly', (os) => {
    void reqAs<T[]>(os.getAll() as IDBRequest<T[]>).then((v) => {
      result = v;
    });
  });
  if (useMemory) return Array.from(memStore(store).values()) as T[];
  return result;
}

export async function idbGetAllKeys(store: string): Promise<string[]> {
  if (useMemory) return Array.from(memStore(store).keys());
  let result: string[] = [];
  await withStore(store, 'readonly', (os) => {
    void reqAs<IDBValidKey[]>(os.getAllKeys()).then((keys) => {
      result = keys.map(String);
    });
  });
  if (useMemory) return Array.from(memStore(store).keys());
  return result;
}

export async function idbClear(store: string): Promise<void> {
  await withStore(store, 'readwrite', (os) => {
    os.clear();
  });
  if (useMemory) memStore(store).clear();
}

export { txDone };
