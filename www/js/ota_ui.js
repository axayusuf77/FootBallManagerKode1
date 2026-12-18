(function (global) {
  "use strict";
  if (typeof document === "undefined") return;

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

  const fmtSize = (bytes) => {
    if (!bytes) return "";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  };

  async function openModal() {
    if (!global.OTA) return;
    await global.OTA.init();
    let m = document.getElementById("ota-modal");
    if (!m) {
      m = document.createElement("div");
      m.id = "ota-modal";
      m.style.cssText = "position:fixed;inset:0;z-index:9998;background:rgba(0,0,0,.78);display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,sans-serif";
      m.addEventListener("click", (e) => { if (e.target === m) closeModal(); });
      document.body.appendChild(m);
    }

    let checkRes = global.OTA.getState().lastCheck;
    let statusMsg = "";
    let statusType = "info";

    function render() {
      const st = global.OTA.getState();
      const modeLabel = st.mode === "native-capacitor"
        ? "Capacitor Android Native (OTA ZIP Bundle)"
        : "Browser / PWA Web (Cache Overlay OTA)";
      const hasUpd = !!(checkRes && checkRes.hasUpdate);
      const notes = (checkRes && checkRes.notes && checkRes.notes.length ? checkRes.notes : st.notes) || [];

      const notesHtml = notes.length
        ? `<ul style="margin:6px 0 0 18px;padding:0;font-size:12px;color:#cbd5e1;line-height:1.5">${notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`
        : `<div style="font-size:12px;color:#8ea0bd">Tidak ada catatan patch tambahan.</div>`;

      const histHtml = st.history && st.history.length
        ? st.history.slice(0, 4).map((h) => {
            const d = new Date(h.at).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" });
            return `<div style="display:flex;justify-content:space-between;font-size:11px;color:#94a3b8;padding:3px 0;border-bottom:1px solid rgba(52,73,109,.4)"><span>v${esc(h.version)} (${esc(h.mode)})</span><span>${esc(d)}</span></div>`;
          }).join("")
        : `<div style="font-size:11px;color:#64748b">Belum ada riwayat update OTA.</div>`;

      const statusBg = statusType === "error" ? "rgba(220,38,38,.18);border:1px solid rgba(239,68,68,.5);color:#fca5a5"
        : statusType === "ok" ? "rgba(18,165,127,.18);border:1px solid rgba(18,165,127,.5);color:#6ee7b7"
        : "rgba(30,58,138,.25);border:1px solid rgba(59,130,246,.35);color:#bfdbfe";

      m.innerHTML = `<div style="background:#0f172a;border:1px solid #334155;border-radius:10px;max-width:540px;width:100%;max-height:92vh;overflow:auto;padding:20px 22px;color:#e2e8f0;box-shadow:0 20px 50px rgba(0,0,0,.6)">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #1e293b;padding-bottom:10px;margin-bottom:14px">
          <div>
            <div style="font-size:17px;font-weight:800;color:#fff;letter-spacing:.4px">⟳ UPDATE PATCH &amp; OTA SYSTEM</div>
            <div style="font-size:11px;color:#94a3b8;margin-top:2px">${esc(modeLabel)}</div>
          </div>
          <button id="ota-x" style="background:none;border:0;color:#94a3b8;font-size:24px;cursor:pointer;line-height:1">×</button>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px">
          <div style="background:#1e293b;border:1px solid #334155;border-radius:6px;padding:10px">
            <div style="font-size:10px;text-transform:uppercase;color:#94a3b8">Versi Terpasang</div>
            <div style="font-size:18px;font-weight:800;color:#facc15;margin-top:2px">v${esc(st.activeVersion)}</div>
            <div style="font-size:11px;color:#94a3b8">Build #${esc(st.build)}</div>
          </div>
          <div style="background:#1e293b;border:1px solid #334155;border-radius:6px;padding:10px">
            <div style="font-size:10px;text-transform:uppercase;color:#94a3b8">Versi Server Terbaru</div>
            <div style="font-size:18px;font-weight:800;color:${hasUpd ? "#4ade80" : "#e2e8f0"};margin-top:2px">${checkRes ? "v" + esc(checkRes.latestVersion) : "Belum dicek"}</div>
            <div style="font-size:11px;color:#94a3b8">${checkRes ? (hasUpd ? "Pembaruan tersedia!" : "Sudah paling baru ✓") + (checkRes.sizeBytes ? " • " + fmtSize(checkRes.sizeBytes) : "") : "Tekan Cek Update"}</div>
          </div>
        </div>

        <div style="background:#1e293b;border:1px solid #334155;border-radius:6px;padding:10px;margin-bottom:12px">
          <label style="display:block;font-size:10px;text-transform:uppercase;color:#94a3b8;margin-bottom:5px">URL Manifest Server Update OTA</label>
          <div style="display:flex;gap:6px">
            <input id="ota-url" type="text" value="${esc(st.manifestUrl)}" placeholder="${esc(global.OTA.DEFAULT_MANIFEST_URL)}" style="flex:1;background:#020617;border:1px solid #334155;border-radius:5px;color:#f8fafc;padding:7px 9px;font-size:12px;font-family:monospace">
            <button id="ota-save-url" style="background:#334155;border:0;border-radius:5px;color:#fff;padding:0 11px;font-size:11px;font-weight:700;cursor:pointer">Simpan</button>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
            <button type="button" class="ota-preset" data-u="${esc(global.OTA.DEFAULT_MANIFEST_URL)}" style="background:#0f172a;border:1px solid #334155;border-radius:4px;color:#cbd5e1;padding:3px 7px;font-size:10px;cursor:pointer">GitHub (Resmi)</button>
            <button type="button" class="ota-preset" data-u="/ota/manifest.json" style="background:#0f172a;border:1px solid #334155;border-radius:4px;color:#cbd5e1;padding:3px 7px;font-size:10px;cursor:pointer">Server Lokal (/ota)</button>
            <button type="button" class="ota-preset" data-u="http://10.0.2.2:8000/ota/manifest.json" style="background:#0f172a;border:1px solid #334155;border-radius:4px;color:#cbd5e1;padding:3px 7px;font-size:10px;cursor:pointer">Emulator (10.0.2.2:8000)</button>
          </div>
        </div>

        ${statusMsg ? `<div style="border-radius:6px;padding:9px 11px;font-size:12px;margin-bottom:12px;background:${statusBg}">${esc(statusMsg)}</div>` : ""}

        ${st.downloading ? `<div style="margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;font-size:11px;color:#94a3b8;margin-bottom:4px"><span>Mengunduh &amp; menerapkan patch…</span><span>${st.progress}%</span></div>
          <div style="height:8px;background:#020617;border-radius:999px;overflow:hidden;border:1px solid #334155">
            <div style="height:100%;width:${st.progress}%;background:linear-gradient(90deg,#10b981,#facc15);transition:width .2s"></div>
          </div>
        </div>` : ""}

        <div style="background:#1e293b;border:1px solid #334155;border-radius:6px;padding:10px;margin-bottom:12px">
          <div style="font-size:10px;text-transform:uppercase;color:#facc15;font-weight:700">Catatan Patch ${checkRes ? "v" + esc(checkRes.latestVersion) : "v" + esc(st.activeVersion)}</div>
          ${notesHtml}
        </div>

        <div style="background:#0b1220;border:1px solid #1e293b;border-radius:6px;padding:9px 10px;margin-bottom:14px">
          <div style="font-size:10px;text-transform:uppercase;color:#94a3b8;margin-bottom:4px">Riwayat Update</div>
          ${histHtml}
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <button id="ota-rollback" style="background:#2a1515;border:1px solid #5f2424;color:#fca5a5;border-radius:6px;padding:8px 12px;font-size:12px;font-weight:700;cursor:pointer">Rollback Bawaan</button>
          <div style="display:flex;gap:8px">
            <button id="ota-check" ${st.checking || st.downloading ? "disabled" : ""} style="background:#2563eb;border:0;color:#fff;border-radius:6px;padding:9px 14px;font-size:12px;font-weight:700;cursor:pointer">${st.checking ? "Mengecek…" : "Cek Update"}</button>
            <button id="ota-apply" ${st.downloading || !checkRes ? "disabled" : ""} style="background:${hasUpd ? "#10b981" : "#334155"};border:0;color:${hasUpd ? "#052e16" : "#94a3b8"};border-radius:6px;padding:9px 16px;font-size:12px;font-weight:800;cursor:pointer">${hasUpd ? "Unduh & Pasang" : "Pasang Ulang"}</button>
          </div>
        </div>
      </div>`;

      const q = (id) => m.querySelector(id);
      q("#ota-x").onclick = closeModal;
      q("#ota-save-url").onclick = () => {
        const u = global.OTA.setManifestUrl(q("#ota-url").value);
        statusMsg = "URL Server Update disimpan: " + u;
        statusType = "info";
        render();
      };
      m.querySelectorAll(".ota-preset").forEach((btn) => {
        btn.onclick = () => {
          q("#ota-url").value = btn.dataset.u;
          global.OTA.setManifestUrl(btn.dataset.u);
          statusMsg = "Preset URL dipilih: " + btn.dataset.u;
          statusType = "info";
          render();
        };
      });
      q("#ota-check").onclick = async () => {
        statusMsg = "";
        global.OTA.setManifestUrl(q("#ota-url").value);
        render();
        try {
          checkRes = await global.OTA.checkForUpdate(q("#ota-url").value);
          statusMsg = checkRes.hasUpdate
            ? `Patch baru v${checkRes.latestVersion} siap diunduh!`
            : `Game sudah di versi terbaru (v${checkRes.activeVersion || checkRes.currentVersion}).`;
          statusType = checkRes.hasUpdate ? "ok" : "info";
        } catch (err) {
          statusMsg = "Gagal terhubung ke server OTA: " + (err && err.message ? err.message : String(err));
          statusType = "error";
        }
        render();
      };
      q("#ota-apply").onclick = async () => {
        if (!checkRes) return;
        statusMsg = "";
        try {
          const r = await global.OTA.downloadAndApply(checkRes, () => render());
          statusMsg = `Patch v${r.version} berhasil dipasang! Muat ulang halaman untuk menerapkan.`;
          statusType = "ok";
          render();
          setTimeout(() => {
            if (confirm(`Patch v${r.version} sudah siap. Muat ulang game sekarang?`)) {
              global.location.reload();
            }
          }, 250);
        } catch (err) {
          statusMsg = "Gagal mengunduh/memasang patch: " + (err && err.message ? err.message : String(err));
          statusType = "error";
          render();
        }
      };
      q("#ota-rollback").onclick = async () => {
        if (!confirm("Kembalikan patch game ke versi bawaan?")) return;
        try {
          const r = await global.OTA.rollback();
          checkRes = null;
          statusMsg = `Rollback ke versi bawaan v${r.version} selesai.`;
          statusType = "info";
          render();
          if (confirm("Rollback selesai. Muat ulang game sekarang?")) global.location.reload();
        } catch (err) {
          statusMsg = "Gagal rollback: " + err.message;
          statusType = "error";
          render();
        }
      };
    }

    const unsub = global.OTA.subscribe(() => render());
    m._unsub = unsub;
    render();
    m.querySelector("#ota-check").click(); // langsung cek GitHub saat menu Update dibuka
  }

  function closeModal() {
    const m = document.getElementById("ota-modal");
    if (!m) return;
    if (typeof m._unsub === "function") m._unsub();
    m.remove();
  }

  global.OTA_UI = { openModal, closeModal };
})(typeof window !== "undefined" ? window : globalThis);
