(function (global) {
  "use strict";

  // ===== SUMBER UPDATE (ubah di sini bila repo/branch pindah) =====
  const GITHUB_REPO = "axayusuf77/FootBallManagerKode1";
  const GITHUB_BRANCH = "main";
  const DEFAULT_MANIFEST_URL = `https://raw.githubusercontent.com/${GITHUB_REPO}/${GITHUB_BRANCH}/ota-releases/manifest.json`;
  // ================================================================

  const MIME = {
    html: "text/html; charset=utf-8",
    js: "text/javascript; charset=utf-8",
    css: "text/css; charset=utf-8",
    json: "application/json; charset=utf-8",
  };

  const KEYS = {
    manifestUrl: "fm-ota-manifest-url-v2", // v2: abaikan URL server lokal lama yang tersimpan
    activeVersion: "fm-ota-active-version",
    fileHashes: "fm-ota-file-hashes",
    history: "fm-ota-history",
    overlayCache: "ppm-ota-overlay-v1",
  };

  const listeners = new Set();
  let state = {
    embeddedVersion: "2.0.0",
    activeVersion: "2.0.0",
    build: 200,
    releasedAt: "",
    notes: [],
    mode: "web-sw",
    ready: false,
    checking: false,
    downloading: false,
    progress: 0,
    lastCheck: null,
  };

  function emit() {
    listeners.forEach((fn) => {
      try { fn(getState()); } catch (_) {}
    });
  }

  function lsGet(k, defVal = null) {
    try {
      const v = global.localStorage && global.localStorage.getItem(k);
      return v == null ? defVal : v;
    } catch (_) { return defVal; }
  }
  function lsSet(k, v) {
    try { if (global.localStorage) global.localStorage.setItem(k, String(v)); } catch (_) {}
  }
  function lsDel(k) {
    try { if (global.localStorage) global.localStorage.removeItem(k); } catch (_) {}
  }

  function compareSemver(a, b) {
    const pa = String(a || "0.0.0").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
    const pb = String(b || "0.0.0").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
    const len = Math.max(pa.length, pb.length, 3);
    for (let i = 0; i < len; i++) {
      const da = pa[i] || 0;
      const db = pb[i] || 0;
      if (da > db) return 1;
      if (da < db) return -1;
    }
    return 0;
  }

  function getPlugin() {
    return global.Capacitor && global.Capacitor.Plugins && global.Capacitor.Plugins.CapacitorUpdater
      ? global.Capacitor.Plugins.CapacitorUpdater
      : null;
  }

  function isNativeCapacitor() {
    try {
      if (global.Capacitor && typeof global.Capacitor.isNativePlatform === "function") {
        return !!global.Capacitor.isNativePlatform() && !!getPlugin();
      }
      return !!getPlugin();
    } catch (_) {
      return !!getPlugin();
    }
  }

  function getManifestUrl() {
    return lsGet(KEYS.manifestUrl, "") || DEFAULT_MANIFEST_URL;
  }

  function setManifestUrl(url) {
    const clean = String(url || "").trim();
    if (!clean || clean === DEFAULT_MANIFEST_URL) { lsDel(KEYS.manifestUrl); return DEFAULT_MANIFEST_URL; }
    lsSet(KEYS.manifestUrl, clean);
    return clean;
  }

  function getHistory() {
    try {
      const h = JSON.parse(lsGet(KEYS.history, "[]"));
      return Array.isArray(h) ? h : [];
    } catch (_) { return []; }
  }

  function pushHistory(entry) {
    const list = getHistory();
    list.unshift({ ...entry, at: Date.now() });
    lsSet(KEYS.history, JSON.stringify(list.slice(0, 12)));
  }

  function resolveUrl(relOrAbs, baseUrl) {
    try {
      const origin = (global.location && global.location.origin && global.location.origin !== "null")
        ? global.location.origin
        : "http://localhost:8000";
      const base = new URL(baseUrl, origin).toString();
      return new URL(relOrAbs, base).toString();
    } catch (_) {
      return relOrAbs;
    }
  }

  async function init() {
    if (state.ready) return getState();
    // 1. Muat version.json lokal
    if (typeof global.fetch === "function") {
      try {
        const res = await global.fetch("version.json?_t=" + Date.now(), { cache: "no-store" });
        if (res && res.ok) {
          const v = await res.json();
          if (v.version) state.embeddedVersion = String(v.version);
          if (v.build != null) state.build = Number(v.build) || state.build;
          if (v.releasedAt) state.releasedAt = String(v.releasedAt);
          if (Array.isArray(v.notes)) state.notes = v.notes;
        }
      } catch (_) {}
    }

    // Di native, version.json milik bundle yang sedang berjalan adalah acuan (bukan localStorage).
    const webActive = isNativeCapacitor() ? "" : lsGet(KEYS.activeVersion, "");
    state.activeVersion = webActive || state.embeddedVersion;

    // 2. Native CapacitorUpdater: wajib notifyAppReady() agar tidak rollback otomatis
    const plugin = getPlugin();
    if (plugin && isNativeCapacitor()) {
      state.mode = "native-capacitor";
      try {
        await plugin.notifyAppReady();
      } catch (_) {}
      try {
        if (typeof plugin.current === "function") {
          const cur = await plugin.current();
          const b = cur && cur.bundle;
          const name = b && b.id !== "builtin" ? (b.versionName || b.version) : "";
          if (name && name !== "builtin") state.activeVersion = name;
        }
      } catch (_) {}
      try {
        if (typeof plugin.addListener === "function") {
          plugin.addListener("download", (info) => {
            if (info && typeof info.percent === "number") {
              state.progress = Math.max(0, Math.min(100, Math.round(info.percent)));
              emit();
            }
          });
        }
      } catch (_) {}
    } else {
      state.mode = "web-sw";
      // 3. Daftarkan Service Worker di mode Web/PWA agar patch tersimpan & bisa dimuat offline
      try {
        if (typeof global.navigator !== "undefined" && global.navigator.serviceWorker &&
            global.location && (global.location.protocol === "http:" || global.location.protocol === "https:")) {
          global.navigator.serviceWorker.register("sw.js").catch(() => {});
        }
      } catch (_) {}
    }

    state.ready = true;
    emit();
    return getState();
  }

  async function checkForUpdate(customUrl) {
    await init();
    const manifestUrl = customUrl ? setManifestUrl(customUrl) : getManifestUrl();
    state.checking = true;
    emit();
    try {
      const sep = manifestUrl.includes("?") ? "&" : "?";
      const res = await global.fetch(manifestUrl + sep + "_t=" + Date.now(), { cache: "no-store" });
      if (!res.ok) throw new Error(`Server update merespons HTTP ${res.status}`);
      const m = await res.json();
      const latestVersion = String(m.latest || m.version || "").trim();
      if (!latestVersion) throw new Error("Format manifest.json tidak valid (field 'latest' kosong).");
      const cmp = compareSemver(latestVersion, state.activeVersion);
      const buildNewer = (m.build != null && compareSemver(latestVersion, state.activeVersion) === 0 && Number(m.build) > Number(state.build));
      const hasUpdate = cmp > 0 || !!buildNewer;
      const resolvedZipUrl = m.zipUrl ? resolveUrl(m.zipUrl, manifestUrl) : "";
      let oldHashes = {};
      try { oldHashes = JSON.parse(lsGet(KEYS.fileHashes, "{}")); } catch (_) { oldHashes = {}; }
      const rawFiles = Array.isArray(m.files) ? m.files : [];
      const changedFiles = rawFiles.filter((f) => typeof f === "object" && f.sha256 ? oldHashes[f.path] !== f.sha256 : true);
      const changedBytes = changedFiles.reduce((s, f) => s + (Number(f.size) || 0), 0);
      const out = {
        ok: true,
        manifestUrl,
        currentVersion: state.activeVersion,
        embeddedVersion: state.embeddedVersion,
        latestVersion,
        build: m.build || state.build,
        releasedAt: m.releasedAt || "",
        notes: Array.isArray(m.notes) ? m.notes : [],
        mandatory: !!m.mandatory,
        hasUpdate,
        resolvedZipUrl,
        sha256: m.sha256 || "",
        sizeBytes: m.sizeBytes || 0,
        files: rawFiles,
        changedCount: changedFiles.length || rawFiles.length,
        changedBytes,
        baseUrl: m.baseUrl ? resolveUrl(m.baseUrl, manifestUrl) : resolveUrl("/", manifestUrl),
      };
      state.lastCheck = out;
      return out;
    } finally {
      state.checking = false;
      emit();
    }
  }

  async function downloadAndApply(checkRes, onProgress) {
    await init();
    const info = checkRes || state.lastCheck || await checkForUpdate();
    if (!info || !info.ok) throw new Error("Cek update terlebih dahulu.");
    state.downloading = true;
    state.progress = 2;
    emit();
    const report = (pct) => {
      state.progress = Math.max(0, Math.min(100, Math.round(pct)));
      emit();
      if (typeof onProgress === "function") onProgress(state.progress);
    };

    try {
      const plugin = getPlugin();
      if (plugin && isNativeCapacitor()) {
        if (!info.resolvedZipUrl) throw new Error("URL bundle ZIP tidak ditemukan di manifest.");
        report(10);
        const bundle = await plugin.download({
          url: info.resolvedZipUrl,
          version: info.latestVersion,
          ...(info.sha256 ? { checksum: info.sha256 } : {}),
        });
        report(85);
        // set() langsung memuat ulang app, jadi riwayat dicatat sebelumnya
        pushHistory({ version: info.latestVersion, mode: "native", notes: info.notes });
        await plugin.set(bundle);
        report(100);
        state.activeVersion = info.latestVersion;
        if (info.build) state.build = info.build;
        emit();
        return { ok: true, applied: true, version: info.latestVersion, mode: "native-capacitor" };
      }

      // Mode Web / Service Worker + CacheStorage OTA overlay (inkremental berdasar diff SHA-256!)
      let oldHashes = {};
      try { oldHashes = JSON.parse(lsGet(KEYS.fileHashes, "{}")); } catch (_) { oldHashes = {}; }
      const rawEntries = (info.files && info.files.length)
        ? info.files.map((f) => (typeof f === "string" ? { path: f, sha256: "" } : f)).filter((f) => f && f.path)
        : ["index.html", "hub.html", "match.html", "version.json", "app.js", "hub.js", "hub2.js", "karier.js", "menu.js", "settings.js", "choreo.js", "stage.js", "pixelrig.js", "mobile.css", "style.css"].map((p) => ({ path: p, sha256: "" }));

      const toDownload = rawEntries.filter((f) => !f.sha256 || oldHashes[f.path] !== f.sha256 || f.path === "version.json");
      const nextHashes = { ...oldHashes };
      let fetchedCount = 0;

      if (typeof global.caches !== "undefined") {
        const cache = await global.caches.open(KEYS.overlayCache);
        const total = Math.max(1, toDownload.length);
        const staged = []; // disimpan ke cache hanya bila semua file berhasil diunduh
        for (let i = 0; i < toDownload.length; i++) {
          const entry = toDownload[i];
          const rel = entry.path.replace(/^\/+/, "");
          const fileUrl = resolveUrl(rel, info.baseUrl);
          const sep = fileUrl.includes("?") ? "&" : "?";
          const resp = await global.fetch(fileUrl + sep + "_ota=" + encodeURIComponent(info.latestVersion), { cache: "no-store" });
          if (!resp || !resp.ok) throw new Error(`Gagal mengunduh ${rel}`);
          // Simpan dengan alamat lokal game agar Service Worker bisa menyajikannya.
          // Content-Type diset ulang karena GitHub Raw mengirim text/plain.
          const localUrl = new URL(rel, global.location.href || global.location.origin + "/").toString();
          const type = MIME[rel.split(".").pop()];
          const copy = type && global.Response && resp.blob
            ? new global.Response(await resp.blob(), { headers: { "Content-Type": type } })
            : resp.clone();
          staged.push([localUrl, copy]);
          if (entry.sha256) nextHashes[entry.path] = entry.sha256;
          fetchedCount++;
          report(5 + ((i + 1) / total) * 90);
        }
        for (const [url, copy] of staged) await cache.put(new global.Request(url), copy);
      } else {
        for (let i = 0; i < Math.min(toDownload.length, 5); i++) {
          const fileUrl = resolveUrl(toDownload[i].path.replace(/^\/+/, ""), info.baseUrl);
          await global.fetch(fileUrl + "?_ota=" + Date.now(), { cache: "reload" }).catch(() => {});
          if (toDownload[i].sha256) nextHashes[toDownload[i].path] = toDownload[i].sha256;
          fetchedCount++;
          report(20 + i * 15);
        }
      }
      lsSet(KEYS.fileHashes, JSON.stringify(nextHashes));

      report(100);
      lsSet(KEYS.activeVersion, info.latestVersion);
      state.activeVersion = info.latestVersion;
      if (info.build) state.build = info.build;
      pushHistory({ version: info.latestVersion, mode: "web-sw", fetchedCount, notes: info.notes });
      emit();
      return { ok: true, applied: true, version: info.latestVersion, fetchedCount, mode: "web-sw", needsReload: true };
    } finally {
      state.downloading = false;
      emit();
    }
  }

  async function rollback() {
    const plugin = getPlugin();
    if (plugin && isNativeCapacitor()) {
      await plugin.reset();
    }
    if (typeof global.caches !== "undefined") {
      await global.caches.delete(KEYS.overlayCache).catch(() => {});
    }
    try {
      if (global.navigator && global.navigator.serviceWorker && global.navigator.serviceWorker.controller) {
        global.navigator.serviceWorker.controller.postMessage({ type: "OTA_RESET" });
      }
    } catch (_) {}
    lsDel(KEYS.activeVersion);
    lsDel(KEYS.fileHashes);
    state.activeVersion = state.embeddedVersion;
    state.lastCheck = null;
    pushHistory({ version: state.embeddedVersion, mode: "rollback", notes: ["Kembali ke versi bawaan"] });
    emit();
    return { ok: true, version: state.embeddedVersion };
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function getState() {
    return {
      ...state,
      manifestUrl: getManifestUrl(),
      history: getHistory(),
    };
  }

  const OTA = {
    DEFAULT_MANIFEST_URL,
    init,
    compareSemver,
    getManifestUrl,
    setManifestUrl,
    checkForUpdate,
    downloadAndApply,
    rollback,
    getState,
    getHistory,
    subscribe,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = OTA;
  }
  if (global) {
    global.OTA = OTA;
    if (typeof global.document !== "undefined") {
      if (global.document.readyState === "loading") {
        global.document.addEventListener("DOMContentLoaded", () => { init().catch(() => {}); });
      } else {
        setTimeout(() => { init().catch(() => {}); }, 0);
      }
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
