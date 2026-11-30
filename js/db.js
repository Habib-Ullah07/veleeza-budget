/* Veleeza — local storage layer.
   Primary: IndexedDB (database "veleeza-budget", store "kv").
   Every save writes the new state AND keeps the previous state as "state_prev" inside ONE
   transaction, so an interrupted write can never leave a half-written record.
   Fallback: localStorage (if IndexedDB is blocked). Demo mode: memory only, nothing saved. */
(function (root) {
  'use strict';
  var DB_NAME = 'veleeza-budget', DB_VERSION = 1, STORE = 'kv';
  var db = null, mode = 'none', lastError = null;

  function openIDB() {
    return new Promise(function (resolve, reject) {
      if (!('indexedDB' in root) || !root.indexedDB) return reject(new Error('IndexedDB not available'));
      var req;
      try { req = root.indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { return reject(e); }
      req.onupgradeneeded = function () {
        var d = req.result;
        /* future database upgrades go here, keyed by event.oldVersion */
        if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE);
      };
      req.onsuccess = function () { var d = req.result; d.onversionchange = function () { d.close(); }; resolve(d); };
      req.onerror = function () { reject(req.error || new Error('IndexedDB open failed')); };
      req.onblocked = function () { reject(new Error('Database is open in another tab with an older version. Close other tabs and reload.')); };
      setTimeout(function () { reject(new Error('IndexedDB timed out')); }, 6000);
    });
  }
  function idbGet(key) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE, 'readonly'), r = tx.objectStore(STORE).get(key);
      r.onsuccess = function () { resolve(r.result); }; r.onerror = function () { reject(r.error); };
    });
  }
  function idbSave(value) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE, 'readwrite'), st = tx.objectStore(STORE);
      var cur = st.get('state');
      cur.onsuccess = function () {
        if (cur.result) st.put(cur.result, 'state_prev');
        st.put(value, 'state');
        st.put(new Date().toISOString(), 'savedAt');
      };
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error || new Error('Save failed')); };
      tx.onabort = function () { reject(tx.error || new Error('Save was interrupted')); };
    });
  }
  function idbClear() {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).clear();
      tx.oncomplete = function () { resolve(); }; tx.onerror = function () { reject(tx.error); };
    });
  }

  var LS_KEY = 'veleeza-budget-state';
  var Store = {
    init: function (opts) {
      opts = opts || {};
      if (opts.demo) { mode = 'memory'; return Promise.resolve(mode); }
      return openIDB().then(function (d) { db = d; mode = 'indexeddb'; return mode; })
        .catch(function (e) {
          lastError = e;
          try { localStorage.setItem('veleeza-test', '1'); localStorage.removeItem('veleeza-test'); mode = 'localstorage'; }
          catch (e2) { mode = 'memory'; }
          return mode;
        });
    },
    mode: function () { return mode; },
    lastError: function () { return lastError; },
    load: function () {
      if (mode === 'indexeddb') return idbGet('state').then(function (v) { return v || null; });
      if (mode === 'localstorage') { try { var s = localStorage.getItem(LS_KEY); return Promise.resolve(s ? JSON.parse(s) : null); } catch (e) { return Promise.reject(e); } }
      return Promise.resolve(null);
    },
    loadPrevious: function () { return mode === 'indexeddb' ? idbGet('state_prev') : Promise.resolve(null); },
    save: function (state) {
      var clone;
      try { clone = JSON.parse(JSON.stringify(state)); } catch (e) { return Promise.reject(e); }
      if (mode === 'indexeddb') return idbSave(clone);
      if (mode === 'localstorage') {
        try { var prev = localStorage.getItem(LS_KEY); if (prev) localStorage.setItem(LS_KEY + '-prev', prev); localStorage.setItem(LS_KEY, JSON.stringify(clone)); return Promise.resolve(); }
        catch (e) { return Promise.reject(e); }
      }
      return Promise.resolve();
    },
    clear: function () {
      if (mode === 'indexeddb') return idbClear();
      if (mode === 'localstorage') { localStorage.removeItem(LS_KEY); localStorage.removeItem(LS_KEY + '-prev'); }
      return Promise.resolve();
    },
    isQuotaError: function (e) { return !!e && (e.name === 'QuotaExceededError' || e.code === 22 || /quota/i.test(String(e.message))); },
    estimate: function () {
      if (navigator.storage && navigator.storage.estimate) return navigator.storage.estimate().catch(function () { return null; });
      return Promise.resolve(null);
    },
    persisted: function () {
      if (navigator.storage && navigator.storage.persisted) return navigator.storage.persisted().catch(function () { return null; });
      return Promise.resolve(null);
    },
    requestPersist: function () {
      if (navigator.storage && navigator.storage.persist) return navigator.storage.persist().catch(function () { return false; });
      return Promise.resolve(null);
    }
  };
  root.VStore = Store;
})(this);
