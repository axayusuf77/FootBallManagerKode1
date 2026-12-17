"use strict";
const $ = (s) => document.querySelector(s);
const metaKey = (n) => `fm-slot-meta-${n}`;
const karKey = (n) => (n === 1 ? "fm-karier-v1" : `fm-karier-s${n}`);
function getMeta(n) { try { return JSON.parse(localStorage.getItem(metaKey(n)) || "null"); } catch (e) { return null; } }
function setSlotCookie(n) {
  try { localStorage.setItem("fm-active-slot", String(n)); } catch (_) {}
  document.cookie = `slot=${n}; path=/; max-age=31536000; SameSite=Lax`;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
let serverAda = {};

async function muatSlot() { render(); }
function render() {
  $("#slots").innerHTML = [1, 2, 3].map((n) => {
    const m = getMeta(n), ada = KAR.ada(n) && m;
    if (!ada) return `<div class="slot"><span class="no">SLOT ${n}</span><div class="empty"><div class="plus">+</div><div>Slot kosong</div></div><div class="btns"><button class="p" data-new="${n}">Karier baru</button></div></div>`;
    const tgl = m.diperbarui ? new Date(m.diperbarui).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "-";
    return `<div class="slot ada"><span class="no">SLOT ${n}</span>
      <div style="display:flex;gap:12px;align-items:center"><div class="crest">${esc((m.klub || "?").replace(/[^A-Za-zÀ-ÿ ]/g, "").split(" ").map((x) => x[0]).join("").slice(0, 2).toUpperCase())}</div><div><div class="club">${esc(m.klub || "Tanpa klub")}</div><div class="mgr">${esc(m.liga || "")} · Manajer: ${esc(m.manajer || "Manajer")}</div></div></div>
      <div class="date">${esc(m.tanggal || "Awal musim")}</div>
      <div class="stats"><div class="stat"><b>${m.pos ? "#" + m.pos : "-"}</b><small>Peringkat liga</small></div><div class="stat"><b>${m.main != null ? m.main : 0}</b><small>Laga dimainkan</small></div>
        <div class="stat"><b>${m.poin != null ? m.poin : 0}</b><small>Poin</small></div><div class="stat"><b>${m.rep != null ? Math.round(m.rep) : "-"}</b><small>Reputasi manajer</small></div></div>
      <div class="btns"><button class="p" data-go="${n}">Lanjutkan</button><button class="d" style="color:#0e8f6d;border-color:#9fdcc8" data-exp="${n}" title="Ekspor Save (.json)">📤</button><button class="d" data-del="${n}">Hapus</button></div></div>`;
  }).join("");
}
function masuk(n) { setSlotCookie(n); location.href = "hub.html"; }
let pendingNew = 0, pendingDel = 0;
$("#slots").addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.go) masuk(+b.dataset.go);
  if (b.dataset.exp) {
    try {
      const n = +b.dataset.exp;
      const d = await (await fetch(`/api/save_export?slot=${n}`)).json();
      const blob = new Blob([JSON.stringify(d, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `ppm-save-slot${n}-${(d.skuad && d.skuad.nama || "klub").replace(/[^a-z0-9]/gi, "_")}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (er) { alert("Gagal mengekspor save: " + er.message); }
    return;
  }
  if (b.dataset.new) { pendingNew = +b.dataset.new; $("#new-slot").textContent = pendingNew; $("#new-name").value = ""; modeBaru = "pilih"; klubPilih = null; $("#new-ok").textContent = "Mulai karier"; gambarWizard(); $("#new-modal").classList.add("on"); }
  if (b.dataset.del) { pendingDel = +b.dataset.del; const m = getMeta(pendingDel) || {}; $("#del-txt").textContent = `Slot ${pendingDel} (${m.manajer || "Manajer"}, ${m.klub || "Persis Surakarta"}) akan dihapus permanen: skuad, transfer, klasemen, dan kalender.`; $("#del-modal").classList.add("on"); }
});
$("#del-cancel").onclick = () => $("#del-modal").classList.remove("on");
async function bersihkan(n) {
  setSlotCookie(n);
  try { await fetch("/api/slot_hapus", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slot: n }) }); } catch (e) { /* abaikan */ }
  try { localStorage.removeItem(karKey(n)); localStorage.removeItem(metaKey(n)); KAR.hapus(n); } catch (e) { /* abaikan */ }
  serverAda[n] = false;
}
let modeBaru = "pilih", ligaBaru = LIGA_KODE[0], klubPilih = null;
const bintang5 = (rep) => Math.max(1, Math.round(rep / 20));
function gambarWizard() {
  document.querySelectorAll("[data-mode]").forEach((b) => b.classList.toggle("on", b.dataset.mode === modeBaru));
  $("#liga-tabs").innerHTML = LIGA_KODE.map((l) => `<button class="tb ${l === ligaBaru ? "on" : ""}" data-liga="${l}">${DUNIA[l].nama}</button>`).join("");
  const acak = modeBaru === "acak";
  $("#klub-list").style.display = acak ? "none" : ""; $("#acak-info").style.display = acak ? "" : "none";
  if (acak) $("#acak-info").innerHTML = `Klub baru dengan nama acak dan skuad acak akan bergabung di <b>${DUNIA[ligaBaru].nama}</b>, menggantikan klub terlemahnya. Kamu mulai dari bawah: reputasi manajer rendah, target ringan.`;
  else {
    $("#klub-list").innerHTML = DUNIA[ligaBaru].klub.slice().sort((a, b) => b[2] - a[2]).map((k) => {
      const id = ligaBaru + "-" + k[0], sulit = k[3] >= 85 ? "Target juara" : k[3] >= 70 ? "Papan atas" : k[3] >= 55 ? "Papan tengah" : "Papan bawah";
      return `<div class="kr ${klubPilih === id ? "on" : ""}" data-klub="${id}"><span class="nm">${esc(k[1])}</span><span class="tag">${sulit}</span><small>OVR ${k[2]}</small><div class="bar"><i style="width:${k[3]}%"></i></div></div>`;
    }).join("");
  }
  $("#new-ok").disabled = !acak && !klubPilih;
}
$("#new-modal").addEventListener("click", (e) => {
  const t = e.target.closest("[data-mode],[data-liga],[data-klub]"); if (!t) return;
  if (t.dataset.mode) modeBaru = t.dataset.mode; if (t.dataset.liga) { ligaBaru = t.dataset.liga; klubPilih = null; } if (t.dataset.klub) klubPilih = t.dataset.klub;
  gambarWizard();
});
$("#new-cancel").onclick = () => $("#new-modal").classList.remove("on");
$("#new-ok").onclick = async () => {
  const n = pendingNew, nama = $("#new-name").value.trim() || "Manajer";
  $("#new-ok").disabled = true; $("#new-ok").textContent = "Membuat skuad…";
  await bersihkan(n);
  KAR.baru(modeBaru === "acak" ? { mode: "acak", liga: ligaBaru, nama } : { mode: "pilih", klubId: klubPilih, nama });
  try { await fetch("/api/skuad_baru", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(KAR.paramSkuad()) }); } catch (e) { /* abaikan */ }
  masuk(n);
};
$("#del-ok").onclick = async () => { await bersihkan(pendingDel); $("#del-modal").classList.remove("on"); render(); };
$("#btn-set").onclick = () => bukaPengaturan();
if ($("#btn-ota")) $("#btn-ota").onclick = () => { if (window.OTA_UI) window.OTA_UI.openModal(); };
if ($("#btn-import-save") && $("#imp-file")) {
  $("#btn-import-save").onclick = () => $("#imp-file").click();
  $("#imp-file").onchange = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const slot = parsed.slot || parseInt(prompt("Simpan ke Slot (1, 2, atau 3):", String(parsed.slot || 1)) || "1", 10);
      const res = await fetch("/api/save_import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slot, data: parsed }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Gagal impor");
      alert(`Save "${j.klub}" berhasil diimpor ke Slot ${j.slot}!`);
      muatSlot();
    } catch (er) {
      alert("Gagal mengimpor save: " + er.message);
    } finally {
      e.target.value = "";
    }
  };
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape") document.querySelectorAll(".modal.on").forEach((m) => m.classList.remove("on")); });
(async () => {
  if (window.GameAPI && window.GameAPI.ensureReady) await window.GameAPI.ensureReady();
  muatSlot();
})();
