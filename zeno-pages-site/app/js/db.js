/* ZENO database adapter
 * The current workspace is intentionally stored as one IndexedDB snapshot.
 * No `completed`/`done` boolean indexes are created or queried here. Those
 * flags are filtered in memory after the snapshot has been read. Keep this
 * invariant if the schema is normalised in a later phase.
 */
(function attachZenoDB(global) {
  'use strict';

  function clone(value) {
    if (value == null) return value;
    if (typeof global.structuredClone === 'function') return global.structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  }

  function create(options) {
    const config = {
      dbName: options.dbName,
      version: Number(options.version) || 1,
      storeName: options.storeName || 'state',
      stateId: options.stateId || 'main'
    };
    let writeTail = Promise.resolve();

    function open() {
      return new Promise((resolve, reject) => {
        if (!('indexedDB' in global)) {
          reject(new Error('IndexedDB is not available in this browser.'));
          return;
        }
        let settled = false;
        const request = global.indexedDB.open(config.dbName, config.version);
        const fail = error => {
          if (settled) return;
          settled = true;
          reject(error instanceof Error ? error : new Error('Could not open IndexedDB.'));
        };

        request.onupgradeneeded = () => {
          const database = request.result;
          if (!database.objectStoreNames.contains(config.storeName)) {
            // Single snapshot store only. Never create boolean indexes.
            database.createObjectStore(config.storeName, { keyPath: 'id' });
          }
        };
        request.onblocked = () => fail(new Error('Database upgrade is blocked by another open Zeno tab. Close other Zeno tabs and retry.'));
        request.onerror = () => fail(request.error || new Error('Could not open IndexedDB.'));
        request.onsuccess = () => {
          if (settled) {
            request.result.close();
            return;
          }
          settled = true;
          const database = request.result;
          database.onversionchange = () => database.close();
          resolve(database);
        };
      });
    }

    function readSnapshot(database, stateId = config.stateId) {
      return new Promise((resolve, reject) => {
        if (!database) return reject(new Error('Database is not open.'));
        let value = null;
        let request;
        let transaction;
        try {
          transaction = database.transaction(config.storeName, 'readonly');
          request = transaction.objectStore(config.storeName).get(stateId);
        } catch (error) {
          reject(error);
          return;
        }
        request.onsuccess = () => { value = request.result ? request.result.value : null; };
        request.onerror = () => reject(request.error || new Error('Could not read the saved workspace.'));
        transaction.oncomplete = () => resolve(value == null ? null : value);
        transaction.onerror = () => reject(transaction.error || new Error('Database read failed.'));
        transaction.onabort = () => reject(transaction.error || new Error('Database read was aborted.'));
      });
    }

    function writeSnapshotOnce(database, snapshot, stateId = config.stateId) {
      return new Promise((resolve, reject) => {
        if (!database) return reject(new Error('Database is not open.'));
        let transaction;
        try {
          transaction = database.transaction(config.storeName, 'readwrite');
          transaction.objectStore(config.storeName).put({ id: stateId, value: clone(snapshot) });
        } catch (error) {
          reject(error);
          return;
        }
        transaction.oncomplete = () => resolve(true);
        transaction.onerror = () => reject(transaction.error || new Error('Database write failed.'));
        transaction.onabort = () => reject(transaction.error || new Error('Database transaction was aborted.'));
      });
    }

    // Serialize writes at the adapter boundary as a second guard. The app's
    // commit queue serializes mutations; this queue protects direct writes too.
    function writeSnapshot(database, snapshot, stateId = config.stateId) {
      const operation = writeTail.then(() => writeSnapshotOnce(database, snapshot, stateId));
      writeTail = operation.catch(() => undefined);
      return operation;
    }

    function readFallback(key) {
      try {
        const raw = global.localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
      } catch (error) {
        console.warn('Could not read the local fallback store.', error);
        return null;
      }
    }

    function writeFallback(key, snapshot) {
      try {
        global.localStorage.setItem(key, JSON.stringify(clone(snapshot)));
        return true;
      } catch (error) {
        console.error('Local fallback write failed.', error);
        return false;
      }
    }

    return Object.freeze({
      open,
      readSnapshot,
      writeSnapshot,
      readFallback,
      writeFallback,
      clone
    });
  }

  global.ZenoDB = Object.freeze({ create, clone });
})(window);
