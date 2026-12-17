"use strict";
/* Pengaturan bersama (menu utama dan hub). Disimpan di localStorage; halaman laga membacanya saat dibuka. */
const SETK = { sfx: "fm-sfx", vol: "fm-vol", replay: "fm-replay", cam: "fm-cam", lines: "fm-lines", border: "fm-border", haptics: "fm-haptics", layout: "fm-layout-mode", winmode: "fm-transfer-window", speed: "fm-speed" };
const SETDEF = { sfx: "1", vol: "0.7", replay: "1", cam: "1", lines: "0", border: "1", haptics: "1", layout: "auto", winmode: "realistic", speed: "2" };
function setGet(k) { try { const v = localStorage.getItem(SETK[k]); return v == null ? SETDEF[k] : v; } catch (e) { return SETDEF[k]; } }
function setPut(k, v) { try { localStorage.setItem(SETK[k], String(v)); } catch (e) { /* abaikan */ } }

function applyLayoutMode(mode) {
  const m = mode || setGet("layout");
  try {
    if (m === "portrait" || m === "landscape") document.documentElement.dataset.layout = m;
    else delete document.documentElement.dataset.layout;
    // Sinkronkan juga ke iframe match apabila sedang terbuka di Hub
    const fr = document.getElementById("match-frame");
    if (fr && fr.contentDocument && fr.contentDocument.documentElement) {
      if (m === "portrait" || m === "landscape") fr.contentDocument.documentElement.dataset.layout = m;
      else delete fr.contentDocument.documentElement.dataset.layout;
    }
    if (typeof screen !== "undefined" && screen.orientation && typeof screen.orientation.lock === "function") {
      if (m === "landscape") screen.orientation.lock("landscape").catch(() => {});
      else if (m === "portrait") screen.orientation.lock("portrait").catch(() => {});
      else if (typeof screen.orientation.unlock === "function") try { screen.orientation.unlock(); } catch (_) {}
    }
    window.dispatchEvent(new Event("resize"));
  } catch (_) {}
}
if (typeof document !== "undefined") applyLayoutMode();

function bukaPengaturan() {
  let m = document.getElementById("set-modal");
  if (!m) {
    m = document.createElement("div"); m.id = "set-modal";
    m.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,sans-serif";
    m.addEventListener("click", (e) => { if (e.target === m) m.remove(); });
    document.body.appendChild(m);
  }
  const row = (lbl, inner, sub) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid #34496d"><div><div style="font-weight:600;color:#e8edf7">${lbl}</div>${sub ? `<div style="font-size:12px;color:#8ea0bd;margin-top:2px">${sub}</div>` : ""}</div><div>${inner}</div></div>`;
  const chk = (id, on) => `<input type="checkbox" id="${id}" ${on ? "checked" : ""} style="width:20px;height:20px;accent-color:#12a57f;cursor:pointer">`;
  const sp = +setGet("speed");
  m.innerHTML = `<div style="background:#1b2a47;border:1px solid #34496d;border-radius:12px;max-width:440px;width:100%;padding:20px 22px;color:#cbd5e1;max-height:90vh;overflow:auto">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b style="font-size:18px;color:#fff">Pengaturan</b><button id="set-x" style="background:none;border:0;color:#8ea0bd;font-size:22px;cursor:pointer">×</button></div>
    ${row("Tampilan HP (Orientasi)", `<select id="s-layout" style="background:#14213d;color:#e8edf7;border:1px solid #34496d;border-radius:6px;padding:6px 8px"><option value="auto" ${setGet("layout") === "auto" ? "selected" : ""}>Otomatis (Ikut HP)</option><option value="portrait" ${setGet("layout") === "portrait" ? "selected" : ""}>Portrait (Tegak)</option><option value="landscape" ${setGet("layout") === "landscape" ? "selected" : ""}>Landscape (Mendatar)</option></select>`, "Atur tata letak layar khusus HP agar nyaman digenggam")}
    ${row("Getar Haptic Android", chk("s-haptics", setGet("haptics") === "1"), "Getar lembut saat gol, peluit akhir, & pelanggaran")}
    ${row("Aturan Jendela Transfer", `<select id="s-winmode" style="background:#14213d;color:#e8edf7;border:1px solid #34496d;border-radius:6px;padding:6px 8px"><option value="realistic" ${setGet("winmode") === "realistic" ? "selected" : ""}>Realistis (Pk 1-6 & 18-23)</option><option value="free" ${setGet("winmode") === "free" ? "selected" : ""}>Bebas (Selalu Buka)</option></select>`)}
    ${row("Suara", chk("s-sfx", setGet("sfx") === "1"), "Tendangan, peluit, sorak penonton")}
    ${row("Volume", `<input type="range" id="s-vol" min="0" max="1" step="0.05" value="${setGet("vol")}" style="width:140px;accent-color:#12a57f">`)}
    ${row("Replay gol otomatis", chk("s-replay", setGet("replay") === "1"), "Ulangan gol dengan sudut kamera berputar")}
    ${row("Kamera ikut bola", chk("s-cam", setGet("cam") === "1"), "Mati = lapangan penuh")}
    ${row("Border pemain", chk("s-border", setGet("border") === "1"), "Tampilkan cincin penanda & sorotan di sekitar kaki pemain")}
    ${row("Garis offside", chk("s-lines", setGet("lines") === "1"), "Tampilkan garis offside tiap tim saat laga")}
    ${row("Tema tampilan", `<select id="s-tema" style="background:#14213d;color:#e8edf7;border:1px solid #34496d;border-radius:6px;padding:6px 8px"><option value="terang" ${CUACA.tema() === "terang" ? "selected" : ""}>Terang</option><option value="gelap" ${CUACA.tema() === "gelap" ? "selected" : ""}>Gelap</option></select>`)}
    ${row("Cuaca laga", `<select id="s-cuaca" style="background:#14213d;color:#e8edf7;border:1px solid #34496d;border-radius:6px;padding:6px 8px;max-width:190px">${CUACA.OPSI.map(([v, l]) => `<option value="${v}" ${CUACA.baca() === v ? "selected" : ""}>${l}</option>`).join("")}</select>`, "Waktu & cuaca di lapangan; malam menyalakan lampu stadion")}
    ${row("Kecepatan laga awal", `<select id="s-speed" style="background:#14213d;color:#e8edf7;border:1px solid #34496d;border-radius:6px;padding:6px 8px">${[1, 2, 5, 10].map((v) => `<option value="${v}" ${v === sp ? "selected" : ""}>${v}x</option>`).join("")}</select>`, "1x = 1 menit game 2 detik")}
    <div style="margin-top:14px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><button id="s-ota" style="background:#2a3d63;color:#e8edf7;border:1px solid #34496d;border-radius:8px;padding:9px 14px;font-weight:700;cursor:pointer">⟳ Cek Update Patch</button><button id="s-ok" style="background:#12a57f;color:#fff;border:0;border-radius:8px;padding:9px 18px;font-weight:700;cursor:pointer">Selesai</button></div>
  </div>`;
  const q = (id) => m.querySelector(id);
  q("#set-x").onclick = q("#s-ok").onclick = () => m.remove();
  q("#s-layout").onchange = (e) => { setPut("layout", e.target.value); applyLayoutMode(e.target.value); };
  q("#s-haptics").onchange = (e) => setPut("haptics", e.target.checked ? 1 : 0);
  q("#s-winmode").onchange = (e) => { setPut("winmode", e.target.value); if (typeof window.updateTransferBanner === "function") window.updateTransferBanner(); };
  q("#s-sfx").onchange = (e) => { setPut("sfx", e.target.checked ? 1 : 0); if (typeof SFX !== "undefined") SFX.set(e.target.checked); };
  q("#s-vol").oninput = (e) => { setPut("vol", e.target.value); if (typeof SFX !== "undefined") { SFX.setVol(+e.target.value); } };
  q("#s-vol").onchange = () => { if (typeof SFX !== "undefined" && setGet("sfx") === "1") SFX.play("pass", 1.5); };
  q("#s-replay").onchange = (e) => setPut("replay", e.target.checked ? 1 : 0);
  q("#s-cam").onchange = (e) => setPut("cam", e.target.checked ? 1 : 0);
  q("#s-border").onchange = (e) => setPut("border", e.target.checked ? 1 : 0);
  q("#s-lines").onchange = (e) => setPut("lines", e.target.checked ? 1 : 0);
  if (q("#s-ota")) q("#s-ota").onclick = () => { m.remove(); if (window.OTA_UI) window.OTA_UI.openModal(); };
  q("#s-tema").onchange = (e) => CUACA.setTema(e.target.value);
  q("#s-cuaca").onchange = (e) => { try { localStorage.setItem("fm-cuaca", e.target.value); } catch (er) { /* abaikan */ } };
  q("#s-speed").onchange = (e) => setPut("speed", e.target.value);
}
