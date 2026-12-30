// Offline support for engineers: cached lists plus an outbox of reports made without signal.
// Everything is tagged with the CSRC account it belongs to, so people sharing a device
// never see or send each other's data.
import type { ReportFields } from "./types.ts";

export type QueuedReport = ReportFields & {
  serviceId: number; actual_date: string; customer_name: string | null; scheduled_date: string;
};
export type OutboxItem = { id: number; owner: string; payload: QueuedReport; createdAt: number };

const DB_NAME = "printcell-csrc";
let dbPromise: Promise<IDBDatabase> | null = null;

function openDB() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("cache", { keyPath: "key" });
      req.result.createObjectStore("outbox", { keyPath: "id", autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function run<T>(store: "cache" | "outbox", mode: IDBTransactionMode, make: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await openDB();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = make(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export async function cacheSet(owner: string, key: string, value: unknown) {
  try { await run("cache", "readwrite", (s) => s.put({ key: `${owner}:${key}`, value })); } catch { /* not fatal */ }
}
export async function cacheGet<T>(owner: string, key: string): Promise<T | null> {
  try {
    const row = await run<{ value: T } | undefined>("cache", "readonly", (s) => s.get(`${owner}:${key}`));
    return row?.value ?? null;
  } catch { return null; }
}
/** On sign-out. The outbox is kept: unsent reports must not be lost. */
export async function clearCache() {
  try { await run("cache", "readwrite", (s) => s.clear()); } catch { /* not fatal */ }
}

export async function outboxAdd(owner: string, payload: QueuedReport) {
  await run("outbox", "readwrite", (s) => s.add({ owner, payload, createdAt: Date.now() }));
}
export async function outboxFor(owner: string): Promise<OutboxItem[]> {
  const all = await run<OutboxItem[]>("outbox", "readonly", (s) => s.getAll());
  return all.filter((i) => i.owner === owner);
}

let syncing = false;
/** Sends queued reports in order and stops at the first failure. Returns how many went. */
export async function syncOutbox(owner: string, send: (p: QueuedReport) => Promise<void>) {
  if (syncing || !navigator.onLine) return 0;
  syncing = true;
  let sent = 0;
  try {
    for (const item of await outboxFor(owner)) {
      try { await send(item.payload); } catch { break; }
      await run("outbox", "readwrite", (s) => s.delete(item.id));
      sent++;
    }
  } finally {
    syncing = false;
  }
  return sent;
}
