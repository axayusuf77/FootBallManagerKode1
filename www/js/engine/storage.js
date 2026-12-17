/* Penyimpanan persisten lintas platform: IndexedDB (Browser / Capacitor Android) + Memori/FS (Node.js).
   Menyediakan cache sinkron sesudah init() agar engine JS berjalan cepat tanpa lag I/O. */
(function (root) {
  "use strict";

  const DB_NAME = "pixel_pitch_manager_db";
  const DB_VER = 1;
  const STORE_NAME = "kv";

  class GameStorage {
    constructor() {
      this._mem = new Map();
      this._db = null;
      this._initPromise = null;
      this._slot = 1;
    }

    getSlot() {
      try {
        if (typeof localStorage !== "undefined") {
          const ls = localStorage.getItem("fm-active-slot");
          if (ls && ["1", "2", "3"].includes(ls)) return Number(ls);
        }
        if (typeof document !== "undefined" && document.cookie) {
          const m = document.cookie.match(/(?:^|;\s*)slot=(\d)/);
          if (m && ["1", "2", "3"].includes(m[1])) return Number(m[1]);
        }
      } catch (e) { /* abaikan */ }
      return this._slot || 1;
    }

    setSlot(n) {
      const s = [1, 2, 3].includes(Number(n)) ? Number(n) : 1;
      this._slot = s;
      try {
        if (typeof localStorage !== "undefined") localStorage.setItem("fm-active-slot", String(s));
        if (typeof document !== "undefined") {
          document.cookie = `slot=${s}; path=/; max-age=31536000; SameSite=Lax`;
        }
      } catch (e) { /* abaikan */ }
      return s;
    }

    async init() {
      if (this._initPromise) return this._initPromise;
      this._initPromise = (async () => {
        if (typeof indexedDB !== "undefined") {
          try {
            this._db = await new Promise((resolve, reject) => {
              const req = indexedDB.open(DB_NAME, DB_VER);
              req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
              };
              req.onsuccess = () => resolve(req.result);
              req.onerror = () => reject(req.error);
            });
            await this._preloadFromIDB();
          } catch (e) {
            this._db = null;
          }
        }
        this._slot = this.getSlot();
      })();
      return this._initPromise;
    }

    async _preloadFromIDB() {
      if (!this._db) return;
      return new Promise((resolve) => {
        const tx = this._db.transaction(STORE_NAME, "readonly");
        const st = tx.objectStore(STORE_NAME);
        const req = st.openCursor();
        req.onsuccess = (ev) => {
          const cur = ev.target.result;
          if (cur) {
            this._mem.set(cur.key, cur.value);
            cur.continue();
          } else {
            resolve();
          }
        };
        req.onerror = () => resolve();
      });
    }

    getSync(key, fallback = null) {
      if (this._mem.has(key)) {
        const v = this._mem.get(key);
        return v === undefined ? fallback : JSON.parse(JSON.stringify(v));
      }
      try {
        if (typeof localStorage !== "undefined") {
          const raw = localStorage.getItem("fm-kv-" + key);
          if (raw != null) {
            const parsed = JSON.parse(raw);
            this._mem.set(key, parsed);
            return parsed;
          }
        }
      } catch (e) { /* abaikan */ }
      return fallback;
    }

    hasSync(key) {
      if (this._mem.has(key) && this._mem.get(key) !== null && this._mem.get(key) !== undefined) return true;
      try {
        if (typeof localStorage !== "undefined" && localStorage.getItem("fm-kv-" + key) != null) return true;
      } catch (e) { /* abaikan */ }
      return false;
    }

    setSync(key, val) {
      const cloned = val === null || val === undefined ? null : JSON.parse(JSON.stringify(val));
      if (cloned === null) this._mem.delete(key);
      else this._mem.set(key, cloned);

      if (this._db) {
        try {
          const tx = this._db.transaction(STORE_NAME, "readwrite");
          const st = tx.objectStore(STORE_NAME);
          if (cloned === null) st.delete(key);
          else st.put(cloned, key);
        } catch (e) { /* abaikan */ }
      } else {
        try {
          if (typeof localStorage !== "undefined") {
            if (cloned === null) localStorage.removeItem("fm-kv-" + key);
            else localStorage.setItem("fm-kv-" + key, JSON.stringify(cloned));
          }
        } catch (e) { /* kuota penuh */ }
      }
    }

    deleteSync(key) {
      this.setSync(key, null);
    }

    skuadKey(slot) {
      return `skuad_${slot || this.getSlot()}`;
    }

    simpananKey(slot) {
      return `simpanan_${slot || this.getSlot()}`;
    }
  }

  const storage = new GameStorage();
  const api = { GameStorage, storage };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.FM_STORAGE = api;
})(typeof window !== "undefined" ? window : globalThis);
