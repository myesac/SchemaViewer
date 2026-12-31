// ----------------------------------------------------------------------------------
//  Name:    browser-db.ts
//  Author:  Mark Casey
//
//  Purpose: The IndexedDB store in this browser, for what does not fit in localStorage: the handles of the
//           remembered folders, and the last results of checking several files.
//
//  Exported API:
//   • idb()                        → Promise
// ----------------------------------------------------------------------------------

// ── Constants ──────────────────────────────────────────────
// Renaming either of these loses what people have stored.
const DB_NAME = 'schema-explorer';
const STORE   = 'handles';

// ── One request ────────────────────────────────────────────
export function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {

  return new Promise((resolve, reject) => {

    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);

    open.onsuccess = () => {

      const tx = open.result.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      req.onsuccess = () => resolve(req.result as T);
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => open.result.close();

    };

  });

}
