// IndexedDB blob storage for the current Keep project (recordings, photos, videos).
// Large media never goes into localStorage. Every call fails soft (returns null/false)
// so the app keeps working session-only when IndexedDB is unavailable (e.g. some private modes).
const DB_NAME = "keep-mvp";
const STORE = "blobs";

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      req.onerror = () => { dbPromise = null; resolve(null); };
      req.onblocked = () => { dbPromise = null; resolve(null); };
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | null> {
  return openDb().then(
    (db) =>
      new Promise<T | null>((resolve) => {
        if (!db) return resolve(null);
        try {
          const tx = db.transaction(STORE, mode);
          let req: IDBRequest<T> | void;
          try { req = fn(tx.objectStore(STORE)); }
          catch { tx.abort(); return resolve(null); }
          tx.oncomplete = () => resolve(req ? (req.result as T) : (true as T));
          tx.onerror = () => resolve(null);
          tx.onabort = () => resolve(null);
        } catch {
          resolve(null);
        }
      }),
  );
}

export async function putBlob(id: string, blob: Blob): Promise<boolean> {
  const r = await run("readwrite", (s) => s.put(blob, id));
  return r !== null;
}

export async function getBlob(id: string): Promise<Blob | null> {
  const r = await run<Blob | undefined>("readonly", (s) => s.get(id));
  return r instanceof Blob ? r : null;
}

export async function deleteBlobs(ids: string[]): Promise<void> {
  if (!ids.length) return;
  await run("readwrite", (s) => { ids.forEach((id) => s.delete(id)); });
}

export async function clearBlobs(): Promise<void> {
  await run("readwrite", (s) => s.clear());
}

/** Find recently persisted narration blobs that a browser crash may have orphaned.
 * Never attach one automatically: a person must listen and choose the correct take. */
export async function listStoredVoiceRecordings(maxAgeDays = 14, publicationId?: string): Promise<{id:string;size:number;mimeType:string;recordedAt:number}[]> {
  const keys = await run<IDBValidKey[]>("readonly", s => s.getAllKeys());
  if (!Array.isArray(keys)) return [];
  const earliest = Date.now() - maxAgeDays * 86400000;
  const candidates = keys.filter((key): key is string => typeof key === "string" && (publicationId ? key.startsWith("voice-" + publicationId + "-") && /^[a-z0-9]+-[a-z0-9]+$/.test(key.slice(("voice-" + publicationId + "-").length)) : /^voice-[a-z0-9]+-[a-z0-9]+$/.test(key)))
    .map(id => ({id, recordedAt: parseInt(id.split("-").at(-2)!,36)}))
    .filter(item => Number.isFinite(item.recordedAt) && item.recordedAt >= earliest && item.recordedAt <= Date.now()+60000)
    .sort((a,b)=>b.recordedAt-a.recordedAt).slice(0,12);
  const result: {id:string;size:number;mimeType:string;recordedAt:number}[] = [];
  for (const item of candidates) {
    const blob = await getBlob(item.id);
    if (blob?.size) result.push({...item,size:blob.size,mimeType:blob.type});
  }
  return result;
}


/** A batch is committed with every original in one transaction, before any
 * decoding, optimization, or network request. The manifest contains no URLs. */
export type PendingMomentBatch = {
  owner: string;
  keepId: string;
  replacementId?: string;
  contributorId?: string | undefined; // chosen before opening the picker; kept with recovery queue
  files: { id: string; name: string; type: string }[];
};
const pendingMomentsKey = (owner: string, keepId: string) =>
  "pending-moments:" + encodeURIComponent(owner) + ":" + encodeURIComponent(keepId);

export async function storePendingMoments(batch: PendingMomentBatch, files: File[]): Promise<boolean> {
  if (batch.files.length !== files.length || !files.length) return false;
  return (await run("readwrite", store => {
    batch.files.forEach(({id}, index) => store.put(files[index]!, id));
    store.put(batch, pendingMomentsKey(batch.owner, batch.keepId));
  })) !== null;
}

export async function loadPendingMoments(owner: string, keepId: string): Promise<PendingMomentBatch | null> {
  const pending = await run<PendingMomentBatch | undefined>("readonly", store => store.get(pendingMomentsKey(owner, keepId)));
  return pending?.owner === owner && pending.keepId === keepId && Array.isArray(pending.files) ? pending : null;
}

/** Only after the project metadata is durably checkpointed. Keep originals
 * referenced by the draft; remove just the manifest and rejected files. */
export async function finishPendingMoments(batch: PendingMomentBatch, rejected: string[]): Promise<boolean> {
  return (await run("readwrite", store => {
    store.delete(pendingMomentsKey(batch.owner, batch.keepId));
    rejected.forEach(id => store.delete(id));
  })) !== null;
}
