/** Tiny IndexedDB wrapper. Stores only what the user chose to keep: history, templates, settings, optional working copies. */
const DB = 'metaforge'; const VERSION = 1;
export type StoreName = 'history' | 'templates' | 'settings' | 'workspace';

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') { rej(new Error('IndexedDB unavailable')); return; }
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => { const d = r.result; for (const s of ['history', 'templates', 'settings', 'workspace'] as StoreName[]) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function tx<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((res, rej) => { const t = db.transaction(store, mode); const rq = fn(t.objectStore(store)); t.oncomplete = () => { res(rq.result); db.close(); }; t.onerror = () => { rej(t.error); db.close(); }; });
}
export const idbGet = <T,>(s: StoreName, k: string) => tx<T | undefined>(s, 'readonly', st => st.get(k) as IDBRequest<T | undefined>);
export const idbSet = (s: StoreName, k: string, v: unknown) => tx(s, 'readwrite', st => st.put(v, k));
export const idbDel = (s: StoreName, k: string) => tx(s, 'readwrite', st => st.delete(k));
export const idbClear = (s: StoreName) => tx(s, 'readwrite', st => st.clear());
export const idbAll = async <T,>(s: StoreName): Promise<T[]> => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction(s, 'readonly'); const rq = t.objectStore(s).getAll(); t.oncomplete = () => { res(rq.result as T[]); db.close(); }; t.onerror = () => { rej(t.error); db.close(); }; }); };
