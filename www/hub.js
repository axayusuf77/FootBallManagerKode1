"use strict";
/* Penghubung antara UI hub (index.html) dan backend/mesin pertandingan asli.
   Menimpa fungsi demo di index.html: skuad, taktik, dan pertandingan sekarang memakai data nyata. */

const EUR = (n) => "€" + Math.round(n).toLocaleString("en-US");
const HUB = { pasar: [], kas: 0, squad: [], formasi: "4-3-3", mental: 3, tempo: 4, defline: 4,
  fokus_serang: "seimbang", gaya_umpan: "campuran", pressing: "sedang", target_pemain: "",
  eksekutor: { penalti: "", bebas: "", sudut: "" },
  auto_latih: { aktif: false, fokus: "seimbang", simpanKasMin: 500000 },
  info: null, sus: null, filter: "ALL", main: false, selesai: false,
  klub: "Klub Anda", lawan: { nama: "Lawan Berikutnya", formasi: "4-4-2", mental: "seimbang" } };

inboxMessages.length = 0;                      // buang pesan contoh; isi sebenarnya dimuat dari server
const _renderInbox = window.renderInbox;
window.renderInbox = function (id) {
  if (!inboxMessages.length) {
    const l = document.getElementById("inbox-list"), r = document.getElementById("inbox-reader");
    if (l) l.innerHTML = ""; if (r) r.innerHTML = '<p class="text-sm text-slate-400">Memuat kotak masuk…</p>';
    const b = document.getElementById("unread-badge"); if (b) b.classList.add("hidden");
    return;
  }
  _renderInbox(id);
};

const GRUP = { GK: "GK", LB: "DEF", RB: "DEF", CB: "DEF", LWB: "DEF", RWB: "DEF", CDM: "MID", CM: "MID", CAM: "MID", LM: "MID", RM: "MID",
  LW: "FWD", RW: "FWD", ST: "FWD", CF: "FWD", "False Nine": "FWD" };
const URUT = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
const SLOT_XY = {
  GK: [[50, 91]], LB: [[15, 72]], RB: [[85, 72]], LWB: [[12, 58]], RWB: [[88, 58]],
  CB: [[50, 76], [37, 76, 63, 76], [22, 74, 50, 72, 78, 74]], CDM: [[50, 60], [36, 60, 64, 60]],
  CM: [[50, 46], [30, 46, 70, 46]], CAM: [[50, 36], [33, 36, 67, 36]], LM: [[15, 45]], RM: [[85, 45]],
  LW: [[17, 24]], RW: [[83, 24]], ST: [[50, 15], [38, 15, 62, 15]], CF: [[50, 17]], "False Nine": [[50, 23]],
};
const DESK = {
  "4-4-2": ["Dua Striker", "Dua lini rapat, serangan langsung ke dua penyerang"],
  "4-3-3": ["Tiga Penyerang", "Sayap lebar & satu striker, tekanan di lini depan"],
  "4-3-3 Menyerang": ["Menyerang", "Dua gelandang serang di belakang trio depan"],
  "4-3-3 Bertahan": ["Bertahan", "Dua gelandang jangkar menjaga blok tengah"],
  "4-2-3-1": ["Tiki-Taka", "Dua jangkar, tiga gelandang serang di belakang striker"],
  "3-5-2": ["Wing-Back", "Tiga bek, sayap bertugas naik-turun, dua striker"],
  "4-3-3 False Nine": ["False Nine", "Striker turun menjemput bola, sayap menusuk ke dalam"],
  "4-4-1-1": ["Penyerang Bayangan", "Satu striker dan satu penyerang di belakangnya"],
};
const MENT = ["bertahan", "bertahan", "seimbang", "menyerang", "menyerang"];
const LBL = { mentality: ["Sangat Bertahan", "Hati-Hati", "Seimbang", "Menyerang", "Sangat Menyerang"], other: ["Sangat Rendah", "Rendah", "Standar", "Tinggi", "Sangat Tinggi"] };
const $h = (id) => document.getElementById(id);
const H = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sing = (n) => { const a = n.split(" "); return a.length > 1 ? a[0][0] + ". " + a.slice(1).join(" ") : n; };

async function hubApi(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error("Server menolak permintaan");
  return r.json();
}

async function muatSkuad() {
  try {
    const d = await hubApi("/api/skuad");
    HUB.auto_latih = d.auto_latih || HUB.auto_latih;
    HUB.katalog = d.katalog || []; HUB.syarat = d.syarat || {};
    HUB.squad = d.pemain.slice().sort((a, b) => URUT[GRUP[a.pos]] - URUT[GRUP[b.pos]] || b.ovr - a.ovr).map((p, i) => ({ ...p, no: i + 1, grup: GRUP[p.pos] || "MID" }));
    const sb = $h("squad-count-badge"); if (sb) sb.textContent = HUB.squad.length;
    setKas(d.kas); setGaji();
    isiDropdownTarget();
    renderSquadTable(HUB.filter);
    if (typeof window.renderTopStats === "function") window.renderTopStats();
    kunci();
  } catch (e) {
    const tb = $h("squad-table-body");
    if (tb) tb.innerHTML = `<tr><td colspan="11" class="py-6 px-3 text-center text-red-300 font-mono text-xs">Gagal memuat mesin permainan lokal.</td></tr>`;
  }
}

function kunci() {
  const arr = HUB.squad.slice().sort((a, b) => (b.laga ? b.kon / b.laga : -1) - (a.laga ? a.kon / a.laga : -1) || b.ovr - a.ovr);
  const p = arr[0]; if (!p) return;
  if ($h("key-name")) { $h("key-name").textContent = sing(p.nama); $h("key-stat").textContent = `${p.gol} Gol • ${p.assist} Assist`; $h("key-rate").textContent = p.ovr; }
}

/* ------------------------------------------------ skuad */
window.renderSquadTable = function (filter) {
  HUB.filter = filter;
  const tb = $h("squad-table-body"); if (!tb) return;
  const list = filter === "ALL" ? HUB.squad : HUB.squad.filter((p) => p.grup === filter);
  if (!list.length) { tb.innerHTML = `<tr><td colspan="11" class="py-6 px-3 text-center text-slate-400 font-mono text-xs">Memuat skuad…</td></tr>`; return; }
  const badge = { GK: "bg-amber-500/20 text-amber-300 border-amber-500/40", DEF: "bg-sky-500/20 text-sky-300 border-sky-500/40", MID: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40", FWD: "bg-crimson-500/20 text-red-300 border-crimson-500/40" };
  tb.innerHTML = list.map((p) => {
    const sk = p.cedera > 0 ? `<span class="text-red-400 font-bold text-[11px]"><i class="ph-fill ph-first-aid"></i> Cedera ${p.cedera} laga</span>`
      : p.pinjaman ? `<span class="text-sky-300 text-[11px]">Pinjaman (${H(p.pinjaman.asal_klub)})</span>`
      : p.kontrak === 0 ? `<span class="text-amber-400 font-bold text-[11px]">⚠ Kontrak Habis</span>`
      : p.kondisi < 60 ? `<span class="text-amber-400 text-[11px]">Kelelahan</span>` : `<span class="text-emerald-400 text-[11px]">Siap (${p.kontrak ?? 2}th)</span>`;
    const kc = p.kondisi >= 80 ? "text-emerald-400" : p.kondisi >= 60 ? "text-amber-400" : "text-red-400";
    return `<tr onclick="openPlayerModal('${H(p.nama).replace(/'/g, "")}')" class="hover:bg-obsidian-800/80 transition cursor-pointer group">
      <td class="py-2 px-3 font-mono text-slate-400">${p.no}</td>
      <td class="py-2 px-3"><span class="px-1.5 py-0.5 font-mono text-[10px] font-bold border rounded-[2px] ${badge[p.grup]}">${p.grup}</span></td>
      <td class="py-1.5 px-3 font-bold text-white group-hover:text-gold-400 transition"><span class="inline-flex items-center gap-2">${faceSVG(p.nama, p.negara, p.umur, { size: 26, round: true })}<span>${H(p.nama)}</span>${kodeBadge(p.negara)}${(p.skill || []).map((k) => skillIcon(k.id, 18, k.level)).join("")}</span></td>
      <td class="py-2 px-3 text-slate-400 text-[11px]">${H(p.pos)}</td>
      <td class="py-2 px-3 text-center font-mono text-slate-300">${p.umur}</td>
      <td class="py-2 px-3 text-center"><span class="inline-flex items-center gap-1 font-mono text-[11px] ${kc}"><i class="ph-fill ph-heart"></i> ${p.kondisi}%</span></td>
      <td class="py-2 px-3 text-center font-mono text-[11px] text-gold-400">${p.gol} / ${p.assist}</td>
      <td class="py-2 px-3 text-center font-mono text-[11px] text-slate-300">${p.laga}</td>
      <td class="py-2 px-3 text-center font-mono font-bold text-slate-200">${p.laga ? (p.kon / p.laga).toFixed(1) : "–"}</td>
      <td class="py-2 px-3 text-center"><span class="px-1.5 py-0.5 font-mono font-extrabold text-xs rounded-[2px] ${p.ovr >= 70 ? "bg-gold-500/20 text-gold-400 border border-gold-500/40" : "bg-obsidian-950 text-white border border-hairline"}">${p.ovr}</span></td>
      <td class="py-2 px-3 text-right">${sk}</td></tr>`;
  }).join("");
};

window.openPlayerModal = function (nama) {
  const p = HUB.squad.find((x) => x.nama === nama) || HUB.squad.find((x) => H(x.nama).replace(/'/g, "") === nama);
  if (!p) return;
  $h("modal-player-pos").textContent = `${p.pos} • #${p.no}`;
  $h("modal-player-name").textContent = p.nama;
  $h("modal-face").innerHTML = faceSVG(p.nama, p.negara, p.umur, { size: 84 });
  $h("modal-player-meta").textContent = `${p.umur} Tahun • ${p.negara_nama} • ${p.laga} laga, ${p.menit} menit • Moral ${p.moral ?? 75}% • ${p.kuning} kuning, ${p.merah} merah`;
  const v = $h("modal-player-value"); v.textContent = `${EUR(p.nilai)} • gaji ${EUR(p.gaji)}/mgg • ${p.pinjaman ? "Pinjaman" : "Kontrak " + (p.kontrak ?? 2) + " musim"}`;
  if (v.parentNode.firstChild && v.parentNode.firstChild.nodeType === 3) v.parentNode.firstChild.textContent = "Nilai pasar: ";
  $h("modal-player-ovr").textContent = p.ovr;
  const nm = (k) => k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  $h("modal-player-stats").innerHTML = Object.entries(p.stat).sort((a, b) => b[1] - a[1]).map(([k, val]) => {
    const v20 = Math.max(1, Math.round(val / 5));
    const c = v20 >= 17 ? "text-gold-400 font-extrabold" : v20 >= 14 ? "text-emerald-400 font-bold" : "text-slate-200";
    return `<div class="px-2.5 py-1.5 bg-obsidian-950 border border-hairline rounded-[2px] flex items-center justify-between"><span class="text-[11px] text-slate-400">${nm(k)}</span><span class="font-mono text-xs ${c}">${v20}</span></div>`;
  }).join("");
  profilExtra(p);
  const m = $h("player-modal"); m.classList.remove("hidden"); m.classList.add("flex");
};

const JENIS = { pasif: "PASIF", instan: "INSTAN", durasi: "DURASI" };
function profilExtra(p) {
  let ex = $h("modal-extra");
  if (!ex) { ex = document.createElement("div"); ex.id = "modal-extra"; ex.className = "mt-4 space-y-4"; $h("modal-player-stats").after(ex); }
  const sec = (judul, isi) => `<div><div class="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1.5">${judul}</div>${isi}</div>`;
  const bintang = (n) => "★".repeat(n) + "☆".repeat(5 - n);
  const punya = p.skill.filter((k) => k.level_dasar > 0);
  const skills = punya.length ? punya.map((k) => {
    const turun = k.level < k.level_dasar ? ` <span class="text-amber-400 text-[10px]">(statistik baru cukup untuk ★${k.level})</span>` : "";
    const xpBar = k.butuh ? `<div class="mt-1 flex items-center gap-2"><div class="h-1.5 w-24 bg-obsidian-800 rounded-full overflow-hidden"><div class="h-full bg-gold-500" style="width:${Math.min(100, Math.round((k.xp / k.butuh) * 100))}%"></div></div><span class="font-mono text-[10px] text-slate-400">XP ${k.xp}/${k.butuh} • ★${k.level_dasar + 1} butuh stat ${k.ambang} (kini ${k.nilai})</span></div>` : `<div class="mt-1 font-mono text-[10px] text-gold-400">Bintang maksimal</div>`;
    return `<div class="px-2.5 py-2 bg-obsidian-950 border border-hairline rounded-[2px]"><div class="flex items-center justify-between gap-2"><span class="text-xs font-bold text-white inline-flex items-center gap-2">${skillIcon(k.id, 30, k.level)}${H(k.nama)}</span>
      <span class="font-mono text-[11px] text-gold-400" title="${JENIS[k.jenis] || ""}">${bintang(k.level_dasar)}</span></div><div class="text-[11px] text-slate-400 mt-0.5" title="${H(k.desk)}">${H(skillRingkas(k.id, k.level))}${turun}</div>${xpBar}</div>`;
  }).join("") : `<div class="text-[11px] text-slate-500">Belum punya skill khusus.</div>`;
  const akr = Object.entries(p.akrab || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<span class="px-1.5 py-0.5 bg-obsidian-950 border border-hairline font-mono text-[10px] text-slate-300">${H(k)} ${Math.round(v)}%</span>`).join(" ");
  const acc = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "–");
  const stat = [["Laga", p.laga], ["Menit", p.menit], ["Gol", p.gol], ["Assist", p.assist], ["Tembakan tepat", `${p.tepat}/${p.tembak}`], ["Akurasi umpan", acc(p.ok, p.pas)],
    ["Rebut bola", p.rebut], ["Moral", `${p.moral ?? 75}%`], ["Karir (L/G/A)", `${p.karir_laga ?? p.laga}/${p.karir_gol ?? p.gol}/${p.karir_assist ?? p.assist}`], ["Cedera", p.cedera > 0 ? p.cedera + " laga" : "tidak"]]
    .map(([a, b]) => `<div class="px-2 py-1.5 bg-obsidian-950 border border-hairline rounded-[2px] flex justify-between"><span class="text-[11px] text-slate-400">${a}</span><span class="font-mono text-xs text-slate-200">${b}</span></div>`).join("");
  const kat = (HUB.katalog || []).filter((k) => k.gk === (p.pos === "GK")), kels = [...new Set(kat.map((k) => k.kelompok))];
  const cari = (id) => p.skill.find((x) => x.id === id) || {};
  const opsi = kels.map((g) => `<optgroup label="${H(g)}">` + kat.filter((k) => k.kelompok === g).map((k) => { const cur = cari(k.id).level_dasar || 0;
    if (cur >= 5) return "";
    const nilai = Math.round(k.acuan.reduce((a, x) => a + (p.stat[x] || 0), 0) / k.acuan.length), butuh = (HUB.syarat || {})[cur + 1] || 0;
    return `<option value="${k.id}">${H(k.nama)} ${cur ? "★" + cur + " → " : "baru → "}★${cur + 1} (stat ${nilai}/${butuh}${nilai >= butuh ? " ✓" : ""})</option>`; }).join("") + "</optgroup>").join("");
  const latih = `<div class="flex flex-wrap gap-2 items-center">
      <select id="skill-pick" class="bg-obsidian-950 border border-hairline text-xs text-slate-200 px-2 py-1.5 rounded-[2px] max-w-full">${opsi}</select>
      <button id="skill-go" ${p.bisa_latih ? "" : "disabled"} class="px-3 py-1.5 bg-pitch-600 hover:bg-pitch-500 disabled:opacity-40 text-white font-display text-sm font-bold uppercase tracking-wider rounded-[2px]">Latih</button>
      <span class="text-[10px] text-slate-500">${p.bisa_latih ? "1 sesi per pemain per laga (+1 XP, biaya €100.000 × bintang berikutnya). Skill juga berkembang sendiri lewat jam terbang." : "Sudah berlatih. Main satu laga dulu."}</span></div>`;
  const semua = kat.map((k) => { const cur = cari(k.id).level_dasar || 0; return `<button type="button" data-sk="${k.id}" class="flex flex-col items-center gap-0.5 w-16 text-center hover:opacity-80" title="${H(k.nama)} — ${H(skillRingkas(k.id, cur || 1))}">${skillIcon(k.id, 34, cur)}<span class="text-[9px] leading-tight text-slate-400">${H(k.nama)}</span></button>`; }).join("");
  ex.innerHTML = sec("Kontrak &amp; Status", `<div class="bg-obsidian-950 border border-hairline rounded-[2px] p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
      <div>${p.pinjaman
        ? `<span class="text-sky-300 font-bold">Pemain Pinjaman dari ${H(p.pinjaman.asal_klub)}</span><div class="text-[11px] text-slate-400">Opsi tebus permanen: ${EUR(p.pinjaman.opsi_beli || p.nilai)}</div>`
        : `<span class="${p.kontrak === 0 ? "text-amber-400 font-bold" : "text-slate-200"}">Sisa Kontrak: <b>${p.kontrak ?? 2} musim</b></span> • Gaji ${EUR(p.gaji)}/minggu`}</div>
      <div>${p.pinjaman
        ? `<button id="btn-tebus-loan" type="button" class="px-3 py-1 bg-pitch-600 hover:bg-pitch-500 text-white font-display text-xs font-bold uppercase rounded-[2px]">Tebus Permanen</button>`
        : `<button id="btn-renew-kontrak" type="button" class="px-3 py-1 bg-obsidian-800 hover:bg-obsidian-700 border border-gold-500/40 text-gold-400 font-display text-xs font-bold uppercase rounded-[2px]">Perpanjang +3 Musim</button>`}</div>
    </div>`)
    + sec("Peran &amp; Instruksi Pemain", `<div class="bg-obsidian-950 border border-hairline rounded-[2px] p-2.5 space-y-2">
      <div class="text-[11px] text-slate-300">Peran otomatis terbaik: <b class="text-pitch-400">${H(p.peran_auto_nama || "-")}</b></div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div><label class="block text-[10px] text-slate-400 mb-0.5">Instruksi Penyelesaian</label>
          <select id="pm-tembak" class="w-full bg-obsidian-900 border border-hairline text-xs text-slate-200 px-2 py-1.5 rounded-[2px]">
            <option value="normal">Normal (sesuai peran)</option>
            <option value="tembak_kotak">Selalu Tembak di Kotak Penalti</option>
            <option value="tembak_bebas">Sering Tembak Jarak Jauh</option>
            <option value="umpan_dulu">Utamakan Umpan ke Rekan</option>
          </select></div>
        <div><label class="block text-[10px] text-slate-400 mb-0.5">Pergerakan &amp; Disiplin</label>
          <select id="pm-gerak" class="w-full bg-obsidian-900 border border-hairline text-xs text-slate-200 px-2 py-1.5 rounded-[2px]">
            <option value="normal">Normal (sesuai peran)</option>
            <option value="tetap_belakang">Menetap di Pertahanan (Stay Back)</option>
            <option value="ikut_serang">Ikut Maju Menyerang (Overlap)</option>
            <option value="tekan_ketat">Tekan &amp; Kawal Lawan Ketat</option>
          </select></div>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
        <label class="inline-flex items-center gap-2 text-xs text-gold-300 cursor-pointer"><input type="checkbox" id="pm-target" class="accent-amber-400"> Jadikan Target Utama Umpan Tim</label>
        <button id="pm-inst-save" type="button" class="px-3 py-1 bg-gold-500 hover:bg-gold-400 text-obsidian-950 font-display text-xs font-bold uppercase tracking-wider rounded-[2px]">Simpan Instruksi</button>
      </div>
    </div>`)
    + sec("Skill khusus", `<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">${skills}</div>`) + sec("Latihan skill (klik ikon untuk memilih)", `<div class="flex flex-wrap gap-1 mb-2 max-h-40 overflow-y-auto">${semua}</div>` + latih)
    + sec("Transfer", `<button id="btn-jual" class="px-3 py-1.5 bg-crimson-600 hover:bg-crimson-500 text-white font-display text-sm font-bold uppercase tracking-wider rounded-[2px]">Jual pemain</button> <span class="text-[10px] text-slate-500">Minta tawaran klub lain. Skuad minimal 18 pemain dan 2 kiper.</span>`)
    + sec("Statistik musim", `<div class="grid grid-cols-2 sm:grid-cols-5 gap-1.5">${stat}</div>`) + sec("Kecocokan posisi", `<div class="flex flex-wrap gap-1">${akr || "–"}</div>`);
  const brk = $h("btn-renew-kontrak");
  if (brk) brk.onclick = async () => {
    try {
      const r = await hubPost("/api/kontrak_perpanjang", { nama: p.nama, tahun: 3 });
      window.showToast(`Kontrak ${p.nama} diperpanjang hingga ${r.kontrak} musim (bonus ${EUR(r.biaya)}).`);
      await muatSkuad(); await muatInbox(); window.openPlayerModal(p.nama);
    } catch (er) { window.showToast(er.message); }
  };
  const btl = $h("btn-tebus-loan");
  if (btl) btl.onclick = async () => {
    if (!confirm(`Tebus permanen ${p.nama} dari ${p.pinjaman.asal_klub} seharga ${EUR(p.pinjaman.opsi_beli || p.nilai)}?`)) return;
    try {
      const r = await hubPost("/api/tebus_pinjaman", { nama: p.nama });
      window.showToast(`${p.nama} resmi dipermanenkan! Sisa kas ${EUR(r.kas)}.`);
      await muatSkuad(); await muatInbox(); window.openPlayerModal(p.nama);
    } catch (er) { window.showToast(er.message); }
  };
  const curInst = p.instruksi || {};
  if ($h("pm-tembak")) $h("pm-tembak").value = curInst.tembak_mode || "normal";
  if ($h("pm-gerak")) $h("pm-gerak").value = curInst.gerak_mode || "normal";
  if ($h("pm-target")) $h("pm-target").checked = !!curInst.target_utama || HUB.target_pemain === p.nama;
  if ($h("pm-inst-save")) $h("pm-inst-save").onclick = async () => {
    try {
      const targetUtama = $h("pm-target").checked;
      await hubPost("/api/instruksi_simpan", {
        nama: p.nama,
        tembak_mode: $h("pm-tembak").value,
        gerak_mode: $h("pm-gerak").value,
        target_utama: targetUtama,
      });
      if (targetUtama) HUB.target_pemain = p.nama;
      else if (HUB.target_pemain === p.nama) HUB.target_pemain = "";
      HUB.info = await hubApi("/api/info");
      await muatSkuad();
      isiDropdownTarget();
      window.renderPitchPlayers(HUB.formasi);
      window.showToast(`Instruksi khusus untuk ${p.nama} disimpan.`);
    } catch (er) { window.showToast(er.message); }
  };
  $h("btn-jual").onclick = async () => {
    try {
      const t = await hubPost("/api/tawaran_jual", { nama: p.nama });
      if (!confirm(`${t.klub} menawar ${EUR(t.harga)} untuk ${p.nama} (nilai pasar ${EUR(t.nilai)}). Jual?`)) return;
      await hubPost("/api/jual", { nama: p.nama });
      window.closeModal("player-modal"); window.showToast(`${p.nama} dijual ke ${t.klub} (${EUR(t.harga)}).`);
      await muatSkuad(); await muatInbox(); window.renderPitchPlayers(HUB.formasi);
    } catch (e) { window.showToast(e.message); }
  };
  ex.querySelectorAll("[data-sk]").forEach((b) => (b.onclick = () => { const sl = $h("skill-pick"); if (sl) sl.value = b.dataset.sk; }));
  const go = $h("skill-go");
  if (go) go.onclick = async () => {
    try { const r = await hubPost("/api/skill", { nama: p.nama, skill: $h("skill-pick").value }); window.showToast(r.naik ? `Skill naik ke ★${r.level}!` : `Latihan: +1 XP (${r.xp}). Biaya ${EUR(r.biaya)}.`); await muatSkuad(); window.openPlayerModal(p.nama); }
    catch (e) { window.showToast(e.message); }
  };
}

async function hubPost(path, body) {
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Terjadi kesalahan di server.");
  return j;
}

/* ------------------------------------------------ taktik */
function daftarFormasi() {
  const box = $h("formation-list"); if (!box || !HUB.info) return;
  box.innerHTML = HUB.info.formasi.map((f) => {
    const on = f === HUB.formasi, d = DESK[f] || ["", ""];
    return `<button onclick="setFormation('${f}')" id="form-btn-${f.replace(/ /g, "_")}" class="formation-btn w-full flex items-center justify-between px-3 py-2 rounded-[2px] border-l-[3px] ${on ? "border-gold-500 bg-obsidian-800" : "border-transparent bg-obsidian-950 hover:bg-obsidian-800/70 border border-hairline"} text-left transition">
      <div><div class="font-display text-base font-bold uppercase text-white leading-none">${H(f)}${d[0] && !f.includes(d[0]) ? " " + d[0] : ""}</div><div class="text-[11px] text-slate-400 mt-0.5">${d[1] || (HUB.info.formasi_bawaan.includes(f) ? "" : "Formasi buatan sendiri · " + (HUB.info.formasi_slot[f] || []).filter((x) => x !== "GK").join(" "))}</div></div>
      <span class="font-mono text-[10px] ${on ? "font-bold px-1.5 py-0.5 bg-gold-500 text-obsidian-950" : "text-slate-500"}">${on ? "AKTIF" : "PILIH"}</span></button>`;
  }).join("") + `<button onclick="openFormEditor()" class="w-full mt-2 px-3 py-2 border border-dashed border-gold-500/60 text-gold-400 hover:bg-obsidian-800 text-xs font-bold uppercase tracking-wider rounded-[2px]">+ Buat / ubah formasi sendiri</button>`;
}

function roleInfo(f, i) {
  const peranMap = ((HUB.info || {}).peran || {}).peran || {};
  const manual = (((HUB.info || {}).simpanan || {}).peran || {})[f];
  const mKey = manual && manual[String(i)];
  if (mKey && mKey !== "auto" && peranMap[mKey]) {
    return { key: mKey, nama: peranMap[mKey].nama, isAuto: false };
  }
  const aKey = HUB.sus && Array.isArray(HUB.sus.auto_peran) ? HUB.sus.auto_peran[i] : "";
  if (aKey && peranMap[aKey]) {
    return { key: aKey, nama: peranMap[aKey].nama, isAuto: true };
  }
  return { key: "", nama: "", isAuto: true };
}
function roleName(f, i) { return roleInfo(f, i).nama; }

window.openLineup = function (i) {
  const s = HUB.sus; if (!s) return;
  const slot = s.slots[i], cur = s.pilihan[i];
  let m = $h("lineup-modal");
  if (!m) { m = document.createElement("div"); m.id = "lineup-modal"; m.className = "fixed inset-0 z-50 hidden items-center justify-center bg-black/80 p-4";
    m.addEventListener("click", (e) => { if (e.target === m) { m.classList.add("hidden"); m.classList.remove("flex"); } }); document.body.appendChild(m); }
  const roles = Object.entries(HUB.info.peran.peran).filter(([k, v]) => (v.untuk || []).includes(slot));
  const curRole = (((HUB.info.simpanan || {}).peran || {})[HUB.formasi] || {})[String(i)] || "";
  const autoKey = Array.isArray(s.auto_peran) ? s.auto_peran[i] : "";
  const autoNama = (autoKey && HUB.info.peran.peran[autoKey] ? HUB.info.peran.peran[autoKey].nama : "Sesuai Stat");
  const fullCur = HUB.squad.find((q) => q.nama === cur) || {};
  const curInst = fullCur.instruksi || (((HUB.info.simpanan || {}).instruksi || {})[cur]) || {};
  const isTarget = !!curInst.target_utama || HUB.target_pemain === cur;
  const cands = s.pemain.filter((p) => (slot === "GK") === (p.pos === "GK") && p.cedera <= 0 && p.nama !== cur)
    .sort((a, b) => (b.rating[slot] || 0) - (a.rating[slot] || 0)).slice(0, 14);
  const row = (p) => `<div class="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-obsidian-950 border border-hairline rounded-[2px]">
      <div class="flex items-center gap-2 min-w-0">${faceSVG(p.nama, (HUB.squad.find((q) => q.nama === p.nama) || {}).negara || "ID", p.umur, { size: 30 })}<div class="min-w-0"><div class="text-xs font-bold text-white truncate">${H(p.nama)}</div><div class="text-[10px] text-slate-400 font-mono">${p.pos} • ${p.umur} th • bugar ${p.kondisi}%${s.pilihan.includes(p.nama) ? " • sedang main" : ""}</div></div></div>
      <div class="flex items-center gap-2"><span class="font-mono text-xs font-extrabold text-gold-400">${Math.round(p.rating[slot] || 0)}</span>
      <button data-pick="${H(p.nama)}" class="px-2 py-1 bg-pitch-600 hover:bg-pitch-500 text-white text-[11px] font-bold uppercase rounded-[2px]">Pasang</button></div></div>`;
  m.innerHTML = `<div class="fm-panel max-w-lg w-full max-h-[90vh] flex flex-col"><div class="fm-panel-header px-4 py-2.5 flex items-center justify-between"><span class="font-display text-sm font-bold uppercase tracking-wider text-white">Slot ${H(slot)} — ${H(cur)}</span>
    <button id="lu-x" class="text-slate-400 hover:text-white text-lg leading-none">×</button></div>
    <div class="p-4 space-y-3 overflow-y-auto"><div class="flex gap-2"><button id="lu-prof" class="px-3 py-1.5 bg-obsidian-800 border border-hairline text-slate-200 text-xs font-bold uppercase rounded-[2px]">Lihat profil &amp; skill</button></div>
    <div><div class="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1">Peran di slot ini</div>
    <select id="lu-role" class="w-full bg-obsidian-950 border border-hairline text-xs text-slate-200 px-2 py-1.5 rounded-[2px]"><option value="">Otomatis (${H(autoNama)})</option>${roles.map(([k, v]) => `<option value="${k}" ${k === curRole ? "selected" : ""}>${H(v.nama)}</option>`).join("")}</select></div>
    <div class="bg-obsidian-950 border border-hairline rounded-[2px] p-2.5 space-y-2">
      <div class="text-[10px] font-mono uppercase tracking-wider text-gold-400">Instruksi Individu (${H(sing(cur))})</div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div><label class="block text-[10px] text-slate-400 mb-0.5">Tembak / Oper</label>
          <select id="lu-tembak" class="w-full bg-obsidian-900 border border-hairline text-xs text-slate-200 px-2 py-1 rounded-[2px]">
            <option value="normal">Normal (sesuai peran)</option>
            <option value="tembak_kotak">Selalu Tembak di Kotak</option>
            <option value="tembak_bebas">Sering Tembak Jarak Jauh</option>
            <option value="umpan_dulu">Utamakan Umpan</option>
          </select></div>
        <div><label class="block text-[10px] text-slate-400 mb-0.5">Pergerakan</label>
          <select id="lu-gerak" class="w-full bg-obsidian-900 border border-hairline text-xs text-slate-200 px-2 py-1 rounded-[2px]">
            <option value="normal">Normal (sesuai peran)</option>
            <option value="tetap_belakang">Menetap di Pertahanan</option>
            <option value="ikut_serang">Ikut Maju Menyerang</option>
            <option value="tekan_ketat">Tekan Lawan Ketat</option>
          </select></div>
      </div>
      <div class="flex items-center justify-between gap-2 pt-0.5">
        <label class="inline-flex items-center gap-1.5 text-[11px] text-gold-300 cursor-pointer"><input type="checkbox" id="lu-target" ${isTarget ? "checked" : ""} class="accent-amber-400"> Target Utama Umpan Tim</label>
        <button id="lu-inst-save" type="button" class="px-2.5 py-1 bg-gold-500 hover:bg-gold-400 text-obsidian-950 font-display text-[11px] font-bold uppercase tracking-wider rounded-[2px]">Simpan</button>
      </div>
    </div>
    <div><div class="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1">Ganti pemain (urut kecocokan di ${H(slot)})</div><div class="space-y-1.5">${cands.map(row).join("")}</div></div></div></div>`;
  m.classList.remove("hidden"); m.classList.add("flex");
  $h("lu-tembak").value = curInst.tembak_mode || "normal";
  $h("lu-gerak").value = curInst.gerak_mode || "normal";
  const close = () => { m.classList.add("hidden"); m.classList.remove("flex"); };
  $h("lu-x").onclick = close;
  $h("lu-prof").onclick = () => { close(); window.openPlayerModal(cur); };
  $h("lu-role").onchange = async (e) => {
    try { await hubPost("/api/peran_simpan", { formasi: HUB.formasi, idx: i, peran: e.target.value || null }); HUB.info = await hubApi("/api/info"); window.showToast("Peran disimpan untuk formasi " + HUB.formasi + "."); window.renderPitchPlayers(HUB.formasi); }
    catch (er) { window.showToast(er.message); }
  };
  $h("lu-inst-save").onclick = async () => {
    try {
      const targetUtama = $h("lu-target").checked;
      await hubPost("/api/instruksi_simpan", {
        nama: cur,
        tembak_mode: $h("lu-tembak").value,
        gerak_mode: $h("lu-gerak").value,
        target_utama: targetUtama,
      });
      if (targetUtama) HUB.target_pemain = cur;
      else if (HUB.target_pemain === cur) HUB.target_pemain = "";
      HUB.info = await hubApi("/api/info");
      await muatSkuad();
      isiDropdownTarget();
      window.renderPitchPlayers(HUB.formasi);
      window.showToast(`Instruksi ${cur} disimpan.`);
    } catch (er) { window.showToast(er.message); }
  };
  m.querySelectorAll("[data-pick]").forEach((b) => (b.onclick = async () => {
    const nama = s.pilihan.slice(), n = b.dataset.pick, j = nama.indexOf(n);
    if (j >= 0) nama[j] = cur;
    nama[i] = n;
    try { await hubPost("/api/susunan", { formasi: HUB.formasi, nama }); window.showToast(`${n} dipasang di ${slot}.`); close(); window.renderPitchPlayers(HUB.formasi); }
    catch (er) { window.showToast(er.message); }
  }));
};

function layoutXY(slots) {
  const tot = {}, cnt = {};
  slots.forEach((x) => (tot[x] = (tot[x] || 0) + 1));
  return slots.map((slot) => {
    const n = tot[slot], k = (cnt[slot] = cnt[slot] || 0); cnt[slot]++;
    const tb = SLOT_XY[slot] || [[50, 50]], arr = tb[Math.min(n, tb.length) - 1];
    if (n <= tb.length) return [arr[k * 2] ?? arr[0], arr[k * 2 + 1] ?? arr[1]];
    const y = arr[1];
    if (arr[0] >= 30 && arr[0] <= 70) return [50 + (k - (n - 1) / 2) * Math.min(24, 64 / n), y];
    return [arr[0] < 50 ? arr[0] + k * 16 : arr[0] - k * 16, y];
  });
}

/* Kartu pemain di papan taktik tidak boleh saling menimpa: geser yang bertabrakan (dalam piksel), tetap di dalam lapangan. */
function pisahkan(xy, W, H) {
  const cw = 92, ch = 98, p = xy.map((q) => [q[0] / 100 * W, q[1] / 100 * H]);
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  for (let it = 0; it < 60; it++) {
    let moved = false;
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
      const dx = p[j][0] - p[i][0], dy = p[j][1] - p[i][1], ox = cw - Math.abs(dx), oy = ch - Math.abs(dy);
      if (ox <= 0 || oy <= 0) continue;
      moved = true;
      if (ox < oy) { const d = (ox / 2 + 1) * (dx >= 0 ? 1 : -1); p[i][0] -= d; p[j][0] += d; }
      else { const d = (oy / 2 + 1) * (dy >= 0 ? 1 : -1); p[i][1] -= d; p[j][1] += d; }
    }
    for (const q of p) { q[0] = cl(q[0], cw / 2, W - cw / 2); q[1] = cl(q[1], 30, H - ch + 30); }
    if (!moved) break;
  }
  return p.map((q) => [q[0] / W * 100, q[1] / H * 100]);
}

window.renderPitchPlayers = async function (f) {
  const layer = $h("pitch-players-layer"); if (!layer) return;
  let s;
  try { s = await hubApi("/api/susunan?formasi=" + encodeURIComponent(f)); } catch (e) { return; }
  if (!s.ada) return;
  HUB.sus = s;
  const by = Object.fromEntries(s.pemain.map((p) => [p.nama, p]));
  const cnt = {}, tot = {};
  s.slots.forEach((x) => (tot[x] = (tot[x] || 0) + 1));
  let sum = 0, best = null;
  const xy = pisahkan(layoutXY(s.slots), layer.clientWidth || 776, layer.clientHeight || 586);
  const chemSvg = $h("pitch-chem-layer");
  if (chemSvg) {
    const pairs = Array.isArray(s.kemistri_pairs) ? s.kemistri_pairs : [];
    chemSvg.innerHTML = pairs.map((pr) => {
      const ia = s.pilihan.indexOf(pr.a), ib = s.pilihan.indexOf(pr.b);
      if (ia < 0 || ib < 0 || pr.nilai < 35) return "";
      const col = pr.nilai >= 75 ? "#34d399" : pr.nilai >= 55 ? "#facc15" : "#94a3b8";
      const op = pr.nilai >= 75 ? 0.72 : pr.nilai >= 55 ? 0.5 : 0.3;
      const w = pr.nilai >= 75 ? 0.9 : 0.55;
      return `<line x1="${xy[ia][0]}" y1="${xy[ia][1]}" x2="${xy[ib][0]}" y2="${xy[ib][1]}" stroke="${col}" stroke-opacity="${op}" stroke-width="${w}" stroke-linecap="round"${pr.nilai < 55 ? ' stroke-dasharray="1.5,1.2"' : ""}/>`;
    }).join("");
  }
  layer.innerHTML = s.slots.map((slot, i) => {
    const nama = s.pilihan[i], p = by[nama] || { rating: {}, nama };
    const x = xy[i][0], y = xy[i][1];
    const r = Math.round(p.rating[slot] || 0); sum += r;
    const full = HUB.squad.find((q) => q.nama === nama);
    if (!best || r > best.r) best = { r, nama };
    const gk = slot === "GK";
    const ri = roleInfo(f, i);
    const inst = (full && full.instruksi) || (((HUB.info || {}).simpanan || {}).instruksi || {})[nama] || {};
    const isTarget = !!inst.target_utama || HUB.target_pemain === nama;
    const roleHtml = ri.nama ? `<div class="px-1 bg-obsidian-950 text-[8px] ${ri.isAuto ? "text-pitch-400" : "text-slate-300"} truncate">${H(ri.nama)}${ri.isAuto ? " (Auto)" : ""}</div>` : "";
    const tagTembak = inst.tembak_mode === "tembak_kotak" ? "🎯" : inst.tembak_mode === "umpan_dulu" ? "🎁" : "";
    const tagGerak = inst.gerak_mode === "tetap_belakang" ? "🛡" : inst.gerak_mode === "ikut_serang" ? "⚡" : "";
    return `<div class="tactical-token absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center cursor-pointer group" style="left:${x}%;top:${y}%" onclick="openLineup(${i})">
      <div class="relative flex items-center justify-center drop-shadow-md" style="width:46px"><div class="rounded-[6px] overflow-hidden border-2 ${isTarget ? "border-gold-400 ring-2 ring-gold-400/50" : gk ? "border-yellow-400" : "border-white/80"}">${faceSVG(nama, (full && full.negara) || "ID", (full && full.umur) || 25, { size: 42, kit: gk ? "#ca8a04" : "#b91c1c" })}</div>
      <span class="absolute -left-1 -top-1 px-1 rounded-[3px] bg-obsidian-950 border border-white/40 font-mono text-[9px] font-bold text-white">${full ? full.no : i + 1}</span>
      ${isTarget ? `<span class="absolute -right-1 -top-1 px-1 rounded-[3px] bg-gold-500 text-obsidian-950 font-mono text-[8px] font-extrabold" title="Target Utama Umpan">★</span>` : (tagTembak || tagGerak ? `<span class="absolute -right-1 -top-1 px-1 rounded-[3px] bg-obsidian-950 border border-gold-500/50 text-[8px]">${tagTembak}${tagGerak}</span>` : "")}</div>
      <div class="mt-0.5 bg-obsidian-950/95 border border-hairline rounded-[2px] overflow-hidden shadow-lg text-center min-w-[82px]"><div class="px-1.5 py-0.5 text-[10px] font-bold text-white truncate">${H(sing(nama))}</div>
      <div class="px-1.5 bg-obsidian-800 border-t border-hairline font-mono text-[9px] font-bold text-gold-400">${H(slot)} • ${r}</div>${roleHtml}</div></div>`;
  }).join("");
  const avg = sum / s.slots.length;
  if ($h("avg-ovr")) $h("avg-ovr").textContent = avg.toFixed(1);
  if ($h("chem-ovr")) {
    const cm = Math.round(s.kemistri_xi ?? 60);
    $h("chem-ovr").textContent = cm + "%";
    $h("chem-ovr").className = cm >= 75 ? "text-emerald-400" : cm >= 55 ? "text-sky-400" : "text-amber-400";
  }
  if ($h("cap-name") && best) $h("cap-name").textContent = sing(best.nama).toUpperCase();
  const fit = Math.min(100, Math.round(avg * 1.25));
  if ($h("familiarity-pct")) $h("familiarity-pct").textContent = `KUALITAS XI ${Math.round(avg)}`;
  if ($h("familiarity-bar")) $h("familiarity-bar").style.width = fit + "%";
  if ($h("familiarity-label-bottom")) $h("familiarity-label-bottom").textContent = avg >= 70 ? "SANGAT COCOK" : avg >= 60 ? "COCOK" : "KURANG COCOK";
};

window.setFormation = function (f) {
  HUB.formasi = f;
  if ($h("sidebar-formation-tag")) $h("sidebar-formation-tag").textContent = f;
  daftarFormasi();
  window.renderPitchPlayers(f);
  window.showToast(`Skema taktik diubah ke ${f}. Starting XI dipilih otomatis dari pemain paling cocok & bugar.`);
};

window.updateTacticLabel = function (type, val) {
  const t = $h(type + "-val"); if (!t) return;
  if (type === "mentality") { HUB.mental = +val; t.textContent = LBL.mentality[val - 1]; }
  else { HUB[type] = +val; t.textContent = LBL.other[val - 1]; }
};

/* ------------------------------------------------ pertandingan asli (jendela tersemat) */
window.triggerMatchModal = function () {
  const rata = HUB.info && HUB.info.skuad && HUB.info.skuad.rata ? HUB.info.skuad.rata : 65;
  const tak = (HUB.info && HUB.info.simpanan && HUB.info.simpanan.taktik) || {};
  const ek = Object.assign({ penalti: "", bebas: "", sudut: "" }, HUB.eksekutor || {}, tak.eksekutor || {});
  const q = new URLSearchParams({ auto: "1", f: HUB.formasi, m: MENT[HUB.mental - 1], home: HUB.klub, away: HUB.lawan.nama,
    fo: HUB.lawan.formasi, mo: HUB.lawan.mental, tp: String(HUB.tempo || 4), gl: String(HUB.defline || 4),
    fs: String(HUB.fokus_serang || tak.fokus_serang || "seimbang"), gu: String(HUB.gaya_umpan || tak.gaya_umpan || "campuran"), pr: String(HUB.pressing || tak.pressing || "sedang"), tg: String(HUB.target_pemain || tak.target_pemain || ""),
    ek_pen: ek.penalti || "", ek_fk: ek.bebas || "", ek_ck: ek.sudut || "",
    tpo: String(HUB.lawan.tempo || 3), glo: String(HUB.lawan.garis || 3), k0: (leagueTable.find((t) => t.isUser) || {}).code || "", k1: HUB.lawan.kode || "", rt: String(HUB.lawan.rt || Math.round(Math.min(85, rata + 2))) });
  HUB.selesai = false;
  $h("match-frame").src = "match.html?" + q.toString();
  const m = $h("match-modal"); m.classList.remove("hidden"); m.classList.add("flex");
};

const _tutup = window.closeModal;
window.closeModal = function (id) {
  if (id === "match-modal") {
    const f = $h("match-frame");
    if (!HUB.selesai && f.src && !f.src.startsWith("about:") && !confirm("Pertandingan belum selesai. Keluar sekarang? Hasil tidak akan disimpan.")) return;
    f.src = "about:blank";
  }
  _tutup(id);
};

var terapkanHasil = function (gh, ga) {
  if (gameState.matchPlayed) return;
  gameState.matchPlayed = true;
  const me = leagueTable.find((t) => t.isUser), op = leagueTable.find((t) => t.code === "PSB");
  const mk = (t, gf, gk) => { t.played++; t.gf += gf; t.ga += gk; const d = t.gf - t.ga; t.gd = (d > 0 ? "+" : "") + d;
    const r = gf > gk ? "M" : gf < gk ? "K" : "S"; if (r === "M") { t.w++; t.pts += 3; } else if (r === "S") { t.d++; t.pts += 1; } else t.l++;
    t.form.shift(); t.form.push(r); return r; };
  const r = mk(me, gh, ga); mk(op, ga, gh);
  // klub lain juga bermain pekan ini: dipasangkan acak, skor dari Poisson dengan kekuatan sesuai performa musim
  const lain = leagueTable.filter((t) => t !== me && t !== op).sort(() => Math.random() - 0.5);
  const pois = (l) => { let k = 0, p = Math.exp(-l), s = p, u = Math.random(); while (u > s && k < 9) { k++; p *= l / k; s += p; } return k; };
  const kuat = (t) => 1.25 + (t.played ? (t.pts / t.played - 1.3) * 0.28 : 0);
  for (let i = 0; i + 1 < lain.length; i += 2) { const a = lain[i], b = lain[i + 1], x = pois(kuat(a) * 1.08), y = pois(kuat(b)); mk(a, x, y); mk(b, y, x); }
  leagueTable.sort((a, b) => b.pts - a.pts || parseInt(b.gd) - parseInt(a.gd) || b.gf - a.gf);
  leagueTable.forEach((t, i) => (t.pos = i + 1));
  $h("sidebar-rank-tag").textContent = "POS #" + me.pos;
  $h("match-countdown-badge").textContent = `HASIL AKHIR: ${r === "M" ? "MENANG" : r === "K" ? "KALAH" : "SERI"} ${gh}-${ga}`;
  renderMiniStandings(); renderFullStandings();
  window.showToast(`Klasemen diperbarui — ${HUB.klub} ${r === "M" ? "menang" : r === "K" ? "kalah" : "bermain seri"} ${gh}-${ga}.`);
};

window.addEventListener("message", (e) => {
  const d = e.data || {};
  if (d.type === "fm-result") {
    HUB.selesai = true;
    terapkanHasil(d.skor[0], d.skor[1], d);
    muatSkuad();
    setTimeout(() => { muatSkuad(); muatTransfer(); muatInbox("baru"); }, 800);
  }
  else if (d.type === "fm-close") { HUB.selesai = true; window.closeModal("match-modal"); muatSkuad(); window.renderPitchPlayers(HUB.formasi); }
});

const _adv = window.advanceDay;
window.advanceDay = function () {
  if (gameState.dayIndex >= gameState.dates.length - 1) gameState.matchPlayed = false;   // siklus baru: laga berikutnya
  _adv();
};

window.runMatchSimulation = function () {};


function setKas(n) {
  HUB.kas = n; gameState.transferBudget = n;
  const f = EUR(n);
  [$h("transfer-budget-display"), $h("transfer-tab-budget")].forEach((e) => e && (e.textContent = f));
  document.querySelectorAll(".mobile-transfer-budget").forEach((e) => (e.textContent = f));
}

function setGaji() {
  const tot = HUB.squad.reduce((a, p) => a + (p.gaji || 0), 0);
  const el = $h("wage-budget-display"); if (el) el.innerHTML = `${EUR(tot)}<span class="text-[10px] font-normal text-slate-400">/mgg</span>`;
  const m = $h("wage-mobile"); if (m) m.textContent = EUR(tot) + "/mgg";
}

/* ------------------------------------------------ bursa transfer nyata */
window.cariPemain = async function () {
  const v = (i) => document.getElementById(i).value;
  try { const d = await (await fetch("/api/cari", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ liga: v("cari-liga"), pos: v("cari-pos"), min: v("cari-min"), q: v("cari-q") }) })).json(); HUB.pasar = d.pasar || []; setKas(d.kas); window.renderTransferTargets();
    if (!HUB.pasar.length) window.showToast("Tidak ada pemain yang cocok."); } catch (e) { window.showToast("Pencarian gagal."); }
};
async function muatTransfer(segar) {
  try { const d = await hubApi("/api/transfer"); HUB.pasar = d.pasar || []; HUB.maks = d.maks; setKas(d.kas); window.renderTransferTargets(); } catch (e) { /* server mati */ }
}

const kodeBadge = (k) => `<span class="px-1 py-px bg-obsidian-800 border border-hairline font-mono text-[9px] font-bold text-slate-300" title="${H((NEG[k] || {}).n || k)}">${k}</span>`;

window.renderTransferTargets = function () {
  const g = $h("transfer-targets-grid"); if (!g) return;
  if (!HUB.pasar.length) { g.innerHTML = '<div class="text-xs text-slate-400 font-mono p-2">Memuat daftar pemain…</div>'; return; }
  g.innerHTML = HUB.pasar.map((t) => `
    <div class="bg-obsidian-950 border border-hairline rounded-[2px] p-3.5 flex flex-col justify-between hover:border-gold-500/40 transition">
      <div>
        <div class="flex items-start justify-between gap-3 pb-2.5 border-b border-hairline">
          <div class="flex gap-2.5 min-w-0">${faceSVG(t.nama, t.negara, t.umur, { size: 52 })}
            <div class="min-w-0"><div class="flex items-center gap-1.5 flex-wrap"><span class="px-1.5 py-0.5 bg-obsidian-800 border border-hairline font-mono text-[10px] font-bold text-slate-200">${t.pos}</span>
              ${kodeBadge(t.negara)}<span class="font-mono text-[10px] text-slate-400">${t.umur} THN</span></div>
              <h3 class="font-display text-lg font-extrabold uppercase tracking-wide text-white mt-1 leading-tight">${H(t.nama)}</h3>
              <p class="text-xs text-slate-400">${H(t.klub)} • ${H(NEG[t.negara].n)}</p></div></div>
          <div class="text-right flex-shrink-0"><div class="px-2 py-1 bg-gold-500/15 border border-gold-500/40 font-mono text-xs font-extrabold text-gold-400">REC: ${t.grade}</div>
            <div class="font-mono text-[10px] text-slate-400 mt-1">OVR ${t.ovr}</div></div></div>
        <p class="text-xs text-slate-300 mt-2.5 leading-relaxed">${H(t.catatan)}${t.skill.length ? " Skill: " + t.skill.map((k) => H(k.nama) + " ★" + k.level).join(", ") + "." : ""}</p>
      </div>
      <div class="mt-3.5 pt-2.5 border-t border-hairline flex items-center justify-between">
        <div><div class="text-[10px] font-mono uppercase text-slate-500">Estimasi Biaya • Gaji/mgg</div>
          <div class="font-mono text-xs font-extrabold text-emerald-400">${EUR(t.nilai)} <span class="text-slate-400 font-normal">• ${EUR(t.gaji)}</span></div></div>
        <button onclick="openTransferModal(${t.id})" class="px-3 py-1.5 bg-gold-500 hover:bg-gold-400 text-obsidian-950 font-display uppercase tracking-wider text-xs font-extrabold rounded-[2px] transition cursor-pointer">Ajukan Tawaran</button>
      </div></div>`).join("");
};

window.openTransferModal = function (id) {
  const t = HUB.pasar.find((x) => x.id === id); if (!t) return;
  const biayaPinjam = Math.max(100_000, Math.round((t.nilai * 0.16) / 50_000) * 50_000);
  $h("transfer-modal-content").innerHTML = `
    <div class="bg-obsidian-950 border border-hairline p-3 rounded-[2px] flex items-center justify-between gap-3">
      <div class="flex items-center gap-3">${faceSVG(t.nama, t.negara, t.umur, { size: 56 })}
        <div><div class="font-display text-lg font-bold uppercase text-white">${H(t.nama)}</div><div class="text-xs text-slate-400">${t.pos} • ${H(NEG[t.negara].n)} • ${H(t.klub)} • OVR ${t.ovr}</div></div></div>
      <div class="text-right"><div class="text-[10px] font-mono text-slate-400">VALUASI KLUB</div><div class="font-mono text-xs font-bold text-emerald-400">${EUR(t.nilai)}</div></div></div>
    <div><label class="block font-mono text-[11px] uppercase text-slate-300 mb-1.5">Nominal Biaya Transfer (€)</label>
      <input id="offer-amount-input" type="number" step="50000" value="${t.nilai}" class="w-full px-3 py-2 bg-obsidian-950 border border-hairline rounded-[2px] text-white font-mono text-sm font-bold focus:outline-none focus:border-gold-500">
      <p class="font-mono text-[10px] text-slate-400 mt-1">Dana transfer: ${EUR(HUB.kas)} • Skuad: ${HUB.squad.length}/${HUB.maks || 28} pemain</p></div>
    <div id="offer-reply" class="text-xs text-amber-300 hidden"></div>
    <div class="flex flex-wrap gap-2 pt-2"><button id="offer-send" class="flex-1 py-2 bg-pitch-600 hover:bg-pitch-500 text-white font-display uppercase tracking-wider text-sm font-extrabold rounded-[2px] transition">Beli Permanen</button>
      <button id="offer-loan" type="button" class="px-3 py-2 bg-obsidian-800 hover:bg-obsidian-700 border border-sky-500/40 text-sky-300 font-display uppercase tracking-wider text-xs font-bold rounded-[2px] transition">Pinjam (${EUR(biayaPinjam)})</button>
      <button onclick="closeModal('transfer-modal')" class="px-4 py-2 bg-obsidian-800 hover:bg-obsidian-750 border border-hairline text-slate-300 font-display uppercase tracking-wider text-sm font-bold rounded-[2px] transition">Batal</button></div>`;
  $h("offer-send").onclick = () => kirimTawaran(t.id);
  $h("offer-loan").onclick = () => pinjamPemain(t.id);
  const m = $h("transfer-modal"); m.classList.remove("hidden"); m.classList.add("flex");
};

function currentWeekNum() {
  if (typeof KAR !== "undefined" && KAR.K) return KAR.K.minggu || 0;
  return null;
}

window.updateTransferBanner = function () {
  const el = $h("transfer-window-badge"); if (!el) return;
  let bebas = false;
  try { bebas = localStorage.getItem("fm-transfer-window") === "free"; } catch (_) {}
  const w = currentWeekNum();
  const buka = bebas || w === null || w <= 6 || (w >= 18 && w <= 23);
  if (buka) {
    el.textContent = bebas ? "JENDELA TRANSFER: BEBAS" : "JENDELA TRANSFER: BUKA";
    el.className = "px-2 py-0.5 text-[10px] font-bold bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 rounded-[2px]";
  } else {
    el.textContent = `JENDELA TRANSFER: TUTUP (Buka Pk 19-24)`;
    el.className = "px-2 py-0.5 text-[10px] font-bold bg-crimson-600/30 border border-crimson-500/50 text-red-300 rounded-[2px]";
  }
};

async function kirimTawaran(id) {
  const nominal = parseFloat($h("offer-amount-input").value), rep = $h("offer-reply");
  try {
    const r = await hubPost("/api/tawar", { id, nominal, minggu: currentWeekNum() });
    if (r.hasil === "diterima") { window.closeModal("transfer-modal"); window.showToast(`${r.nama} resmi bergabung!`); await muatSkuad(); await muatTransfer(); await muatInbox(); window.renderPitchPlayers(HUB.formasi); }
    else { rep.textContent = r.pesan; rep.classList.remove("hidden"); if (r.hasil === "balasan") $h("offer-amount-input").value = r.minta; }
  } catch (e) { rep.textContent = e.message; rep.classList.remove("hidden"); }
}

async function pinjamPemain(id) {
  const rep = $h("offer-reply");
  try {
    const r = await hubPost("/api/pinjam", { id, minggu: currentWeekNum() });
    window.closeModal("transfer-modal");
    window.showToast(`${r.nama} bergabung dengan status pinjaman 1 musim (biaya ${EUR(r.biaya)}).`);
    await muatSkuad(); await muatTransfer(); await muatInbox(); window.renderPitchPlayers(HUB.formasi);
  } catch (e) { rep.textContent = e.message; rep.classList.remove("hidden"); }
}

/* ------------------------------------------------ kotak masuk nyata */
async function muatInbox(aktif) {
  try {
    const d = await hubApi("/api/inbox");
    const baru = d.pesan.map((m) => ({ id: m.id, sender: m.pengirim, category: m.kategori, subject: m.judul, time: m.waktu, unread: !m.dibaca, body: m.isi }));
    inboxMessages.splice(0, inboxMessages.length, ...baru);
    if (baru.length) renderInbox(aktif === "baru" ? baru[0].id : aktif || (baru.some((m) => m.id === selectedMessageId) ? selectedMessageId : baru[0].id));
  } catch (e) { /* server mati */ }
}
window.openMessage = function (id) {
  const m = inboxMessages.find((x) => x.id === id);
  if (m && m.unread) { m.unread = false; hubPost("/api/inbox_baca", { id }).catch(() => {}); }
  renderInbox(id);
};
window.markAllRead = function () {
  inboxMessages.forEach((m) => (m.unread = false));
  hubPost("/api/inbox_baca", { semua: true }).catch(() => {});
  renderInbox(selectedMessageId); window.showToast("Semua pesan kotak masuk ditandai dibaca.");
};

function modalUmum(html) {
  let m = $h("info-modal");
  if (!m) { m = document.createElement("div"); m.id = "info-modal"; m.className = "fixed inset-0 z-50 hidden items-center justify-center bg-black/80 p-4";
    m.addEventListener("click", (e) => { if (e.target === m) { m.classList.add("hidden"); m.classList.remove("flex"); } }); document.body.appendChild(m); }
  m.innerHTML = `<div class="fm-panel max-w-lg w-full max-h-[90vh] flex flex-col"><div class="p-4 space-y-3 overflow-y-auto">${html}<button id="im-x" class="w-full py-2 bg-obsidian-800 border border-hairline text-slate-200 font-display text-sm font-bold uppercase rounded-[2px]">Tutup</button></div></div>`;
  m.classList.remove("hidden"); m.classList.add("flex");
  $h("im-x").onclick = () => { m.classList.add("hidden"); m.classList.remove("flex"); };
}

async function riwayatLaga() {
  try {
    const d = await hubApi("/api/riwayat");
    if (!d.ada) { modalUmum('<div class="text-sm text-slate-300">Belum ada pertandingan tercatat.</div>'); return; }
    const t = d.total;
    const rows = d.riwayat.slice(-12).reverse().map((r) => `<div class="flex items-center gap-2 text-xs"><span class="w-5 h-5 flex items-center justify-center font-mono font-bold text-white ${r.hasil === "M" ? "bg-pitch-600" : r.hasil === "K" ? "bg-crimson-600" : "bg-amber-600"}">${r.hasil}</span>
      <span class="text-slate-200">${r.skor[0]}-${r.skor[1]} vs ${H(r.lawan)}</span><span class="ml-auto text-slate-500 font-mono text-[10px]">${r.formasi}</span></div>`).join("");
    modalUmum(`<div class="font-display text-lg font-bold uppercase text-white">Riwayat laga</div><div class="text-[11px] font-mono text-slate-400">Main ${t.main} • Menang ${t.menang} • Seri ${t.seri} • Kalah ${t.kalah} • Gol ${t.gol}-${t.kebobolan}</div><div class="space-y-1.5">${rows}</div>`);
  } catch (e) { window.showToast("Gagal memuat riwayat."); }
}

function isiDropdownTarget() {
  const cand = HUB.squad.filter((p) => p.pos !== "GK").slice();
  const skorPri = { ST: 5, CF: 5, LW: 4, RW: 4, CAM: 3, LM: 2, RM: 2, CM: 1 };
  cand.sort((a, b) => ((skorPri[b.pos] || 0) - (skorPri[a.pos] || 0)) || (b.ovr - a.ovr));
  const sel = $h("tak-target");
  const tak = ((HUB.info || {}).simpanan || {}).taktik || {};
  if (sel && HUB.squad.length) {
    const cur = HUB.target_pemain || tak.target_pemain || "";
    sel.innerHTML = `<option value="">Otomatis / Semua Pemain</option>` +
      cand.map((p) => `<option value="${H(p.nama)}" ${p.nama === cur ? "selected" : ""}>${H(p.nama)} (${p.pos} • OVR ${p.ovr})</option>`).join("");
    if (cur && sel.value !== cur) sel.value = "";
  }
  const ek = Object.assign({ penalti: "", bebas: "", sudut: "" }, HUB.eksekutor || {}, tak.eksekutor || {});
  const fillEk = (id, label, curVal) => {
    const el = $h(id);
    if (!el || !cand.length) return;
    el.innerHTML = `<option value="">${label}: Otomatis</option>` +
      cand.map((p) => `<option value="${H(p.nama)}" ${p.nama === curVal ? "selected" : ""}>${H(p.nama)} (${p.pos} • Tmb ${(p.stat && p.stat.tendangan) || 70})</option>`).join("");
    if (curVal) el.value = curVal;
  };
  fillEk("tak-pen", "Penalti", ek.penalti);
  fillEk("tak-fk", "Tendangan Bebas", ek.bebas);
  fillEk("tak-ck", "Tendangan Sudut", ek.sudut);
}

async function simpanTaktikHub() {
  const body = {
    fokus_serang: HUB.fokus_serang || "seimbang",
    gaya_umpan: HUB.gaya_umpan || "campuran",
    pressing: HUB.pressing || "sedang",
    target_pemain: HUB.target_pemain || "",
    eksekutor: HUB.eksekutor || { penalti: "", bebas: "", sudut: "" },
    tempo: HUB.tempo || 4,
    garis: HUB.defline || 4,
    mental: MENT[(HUB.mental || 3) - 1] || "seimbang",
  };
  try {
    await hubPost("/api/taktik_simpan", body);
    HUB.info = await hubApi("/api/info");
    if (typeof simpanKarier === "function") simpanKarier(true);
  } catch (e) { window.showToast(e.message); }
}

function inisialisasiTaktikTambahan() {
  const tak = ((HUB.info || {}).simpanan || {}).taktik || {};
  HUB.fokus_serang = HUB.fokus_serang || tak.fokus_serang || "seimbang";
  HUB.gaya_umpan = HUB.gaya_umpan || tak.gaya_umpan || "campuran";
  HUB.pressing = HUB.pressing || tak.pressing || "sedang";
  HUB.target_pemain = HUB.target_pemain || tak.target_pemain || "";
  HUB.eksekutor = Object.assign({ penalti: "", bebas: "", sudut: "" }, tak.eksekutor || {}, HUB.eksekutor || {});
  const map = [["tak-fokus", "fokus_serang"], ["tak-umpan", "gaya_umpan"], ["tak-press", "pressing"]];
  map.forEach(([id, key]) => {
    const el = $h(id);
    if (!el) return;
    el.value = HUB[key];
    el.onchange = async () => {
      HUB[key] = el.value;
      await simpanTaktikHub();
      window.showToast("Taktik serangan/pressing diperbarui.");
    };
  });
  const tg = $h("tak-target");
  if (tg) {
    isiDropdownTarget();
    tg.onchange = async () => {
      HUB.target_pemain = tg.value;
      await simpanTaktikHub();
      await muatSkuad();
      window.renderPitchPlayers(HUB.formasi);
      window.showToast(tg.value ? `${tg.value} ditetapkan sebagai Target Utama umpan tim.` : "Target Utama dimatikan (otomatis).");
    };
  }
  [["tak-pen", "penalti"], ["tak-fk", "bebas"], ["tak-ck", "sudut"]].forEach(([id, key]) => {
    const el = $h(id);
    if (!el) return;
    el.onchange = async () => {
      HUB.eksekutor[key] = el.value;
      await simpanTaktikHub();
      window.showToast(`Eksekutor ${key} diperbarui.`);
    };
  });
  const ap = $h("btn-auto-peran");
  if (ap) ap.onclick = async () => {
    try {
      await hubPost("/api/auto_peran", { formasi: HUB.formasi });
      HUB.info = await hubApi("/api/info");
      window.renderPitchPlayers(HUB.formasi);
      window.showToast(`Peran ${HUB.formasi} disetel otomatis sesuai stat & skill terbaik pemain.`);
    } catch (e) { window.showToast(e.message); }
  };
}

async function runQuickTrainAll(opts) {
  const al = HUB.auto_latih || { fokus: "seimbang", simpanKasMin: 500000 };
  const payload = Object.assign({ fokus: al.fokus || "seimbang", simpanKasMin: al.simpanKasMin ?? 500000 }, opts || {});
  try {
    const r = await hubPost("/api/latih_semua", payload);
    if (!r.dilatih) {
      window.showToast(r.dilewatiDana ? "Dana tidak cukup (menjaga batas minimal kas)." : "Belum ada pemain yang siap dilatih (main 1 laga lagi).");
      return r;
    }
    window.showToast(`⚡ ${r.dilatih} pemain dilatih (${r.naik ? r.naik + " skill naik ★! " : ""}Biaya ${EUR(r.totalBiaya)}).`);
    await muatSkuad();
    await muatInbox();
    return r;
  } catch (e) { window.showToast(e.message); return null; }
}

function openBatchTrainingModal() {
  let m = $h("batch-train-modal");
  if (!m) {
    m = document.createElement("div");
    m.id = "batch-train-modal";
    m.className = "fixed inset-0 z-50 hidden items-center justify-center bg-black/80 p-4";
    m.addEventListener("click", (e) => { if (e.target === m) { m.classList.add("hidden"); m.classList.remove("flex"); } });
    document.body.appendChild(m);
  }
  const al = HUB.auto_latih || { aktif: false, fokus: "seimbang", simpanKasMin: 500000 };
  const ready = HUB.squad.filter((p) => p.bisa_latih && p.rekomendasi_latih);
  const est = ready.reduce((s, p) => s + ((p.rekomendasi_latih && p.rekomendasi_latih.biaya) || 100000), 0);
  const rows = ready.length ? ready.map((p) => {
    const rec = p.rekomendasi_latih;
    return `<label class="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-obsidian-950 border border-hairline rounded-[2px] text-xs cursor-pointer hover:border-pitch-500/50">
      <span class="flex items-center gap-2 min-w-0">
        <input type="checkbox" class="bt-pick accent-emerald-500" data-nama="${H(p.nama)}" data-skill="${H(rec.id)}" checked>
        <span class="px-1 py-0.5 bg-obsidian-800 border border-hairline font-mono text-[10px] text-slate-300">${H(p.pos)}</span>
        <span class="font-bold text-white truncate">${H(p.nama)}</span>
      </span>
      <span class="flex items-center gap-2 flex-shrink-0 font-mono text-[11px]">
        <span class="text-pitch-400">${H(rec.nama)} (★${rec.level_dasar}→★${rec.level_dasar + 1})</span>
        <span class="text-gold-400">${EUR(rec.biaya)}</span>
      </span>
    </label>`;
  }).join("") : `<div class="p-4 text-center text-xs text-slate-400 font-mono">Semua pemain sudah menyelesaikan sesi latihan pekan ini. Mainkan 1 pertandingan untuk membuka sesi berikutnya!</div>`;

  m.innerHTML = `<div class="fm-panel max-w-2xl w-full max-h-[90vh] flex flex-col">
    <div class="fm-panel-header px-4 py-2.5 flex items-center justify-between">
      <span class="font-display text-sm font-bold uppercase tracking-wider text-white">Pusat Latihan Tim &amp; Auto-Upgrade Skill</span>
      <button id="bt-x" class="text-slate-400 hover:text-white text-lg leading-none">×</button>
    </div>
    <div class="p-4 space-y-3 overflow-y-auto">
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
        <div class="bg-obsidian-950 border border-hairline p-2.5 rounded-[2px]"><div class="text-[10px] font-mono text-slate-400 uppercase">Siap Latihan</div><div class="font-mono text-base font-bold text-pitch-400">${ready.length} pemain</div></div>
        <div class="bg-obsidian-950 border border-hairline p-2.5 rounded-[2px]"><div class="text-[10px] font-mono text-slate-400 uppercase">Estimasi Biaya</div><div class="font-mono text-base font-bold text-gold-400">${EUR(est)}</div></div>
        <div class="bg-obsidian-950 border border-hairline p-2.5 rounded-[2px]"><div class="text-[10px] font-mono text-slate-400 uppercase">Kas Klub</div><div class="font-mono text-base font-bold text-emerald-400">${EUR(HUB.kas)}</div></div>
      </div>

      <div class="bg-obsidian-950 border border-gold-500/40 p-3 rounded-[2px] space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <label class="inline-flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
            <input type="checkbox" id="bt-auto-aktif" ${al.aktif ? "checked" : ""} class="accent-amber-400 w-4 h-4">
            <span>Auto-Latih Otomatis Setelah Setiap Pertandingan</span>
          </label>
          <span class="text-[10px] font-mono text-slate-400">Anti ribet upgrade 1 per 1</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <div><label class="block text-[10px] text-slate-400 mb-1">Prioritas Skill Tim</label>
            <select id="bt-fokus" class="w-full bg-obsidian-900 border border-hairline px-2 py-1.5 rounded-[2px] text-slate-200">
              <option value="seimbang">Seimbang (Terbaik Tiap Posisi)</option>
              <option value="serang">Fokus Serangan &amp; Penyelesaian</option>
              <option value="umpan">Fokus Umpan &amp; Visi</option>
              <option value="bertahan">Fokus Bertahan &amp; Fisik</option>
            </select></div>
          <div><label class="block text-[10px] text-slate-400 mb-1">Cadangan Kas Minimal Aman</label>
            <select id="bt-minkas" class="w-full bg-obsidian-900 border border-hairline px-2 py-1.5 rounded-[2px] text-slate-200">
              <option value="0">€0 (Gunakan kas bila cukup)</option>
              <option value="500000">€500,000</option>
              <option value="2000000">€2,000,000</option>
              <option value="5000000">€5,000,000</option>
            </select></div>
        </div>
        <div class="flex justify-end">
          <button id="bt-save-cfg" type="button" class="px-3 py-1 bg-obsidian-800 hover:bg-obsidian-700 border border-gold-500/40 text-gold-400 text-[11px] font-bold uppercase rounded-[2px]">Simpan Pengaturan Auto-Latih</button>
        </div>
      </div>

      <div>
        <div class="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1.5">Rekomendasi Latihan Pekan Ini</div>
        <div class="space-y-1 max-h-60 overflow-y-auto">${rows}</div>
      </div>

      <div class="flex justify-end gap-2 pt-2 border-t border-hairline">
        <button id="bt-cancel" type="button" class="px-3 py-1.5 bg-obsidian-800 border border-hairline text-slate-300 text-xs font-bold uppercase rounded-[2px]">Tutup</button>
        <button id="bt-run" type="button" ${ready.length ? "" : "disabled"} class="px-4 py-1.5 bg-pitch-600 hover:bg-pitch-500 disabled:opacity-40 text-obsidian-950 font-display text-sm font-bold uppercase tracking-wider rounded-[2px]">⚡ Latih Semua Terpilih</button>
      </div>
    </div>
  </div>`;
  $h("bt-fokus").value = al.fokus || "seimbang";
  $h("bt-minkas").value = String(al.simpanKasMin ?? 500000);
  m.classList.remove("hidden"); m.classList.add("flex");
  const close = () => { m.classList.add("hidden"); m.classList.remove("flex"); };
  $h("bt-x").onclick = $h("bt-cancel").onclick = close;
  $h("bt-save-cfg").onclick = async () => {
    try {
      const r = await hubPost("/api/auto_latih_set", {
        aktif: $h("bt-auto-aktif").checked,
        fokus: $h("bt-fokus").value,
        simpanKasMin: +$h("bt-minkas").value,
      });
      HUB.auto_latih = r.auto_latih;
      window.showToast(r.auto_latih.aktif ? "Auto-latih pascalaga DIAKTIFKAN." : "Auto-latih pascalaga dimatikan.");
    } catch (er) { window.showToast(er.message); }
  };
  $h("bt-run").onclick = async () => {
    const daftar = [...m.querySelectorAll(".bt-pick:checked")].map((el) => ({ nama: el.dataset.nama, skill: el.dataset.skill }));
    await runQuickTrainAll({ fokus: $h("bt-fokus").value, simpanKasMin: +$h("bt-minkas").value, daftar });
    close();
  };
}

window.openFinanceModal = async function () {
  try {
    const d = await hubApi("/api/keuangan");
    const rows = (d.log || []).length ? d.log.map((x) => `
      <div class="flex items-center justify-between text-xs py-1.5 border-b border-hairline/50">
        <div><div class="text-white font-semibold">${H(x.judul)}</div><div class="text-[10px] font-mono text-slate-400">${H(x.waktu)} • Saldo ${EUR(x.saldo)}</div></div>
        <span class="font-mono font-bold ${x.jumlah >= 0 ? "text-emerald-400" : "text-red-400"}">${x.jumlah >= 0 ? "+" : ""}${EUR(x.jumlah)}</span>
      </div>`).join("") : `<div class="text-xs text-slate-400 py-3 text-center">Belum ada transaksi tercatat.</div>`;
    modalUmum(`<div class="font-display text-lg font-bold uppercase text-white">Buku Keuangan Klub</div>
      <div class="grid grid-cols-2 gap-2 text-xs">
        <div class="bg-obsidian-950 border border-hairline p-2.5"><div class="text-[10px] text-slate-400 font-mono">SALDO KAS</div><div class="font-mono text-base font-bold text-emerald-400">${EUR(d.kas || 0)}</div></div>
        <div class="bg-obsidian-950 border border-hairline p-2.5"><div class="text-[10px] text-slate-400 font-mono">GAJI / MINGGU</div><div class="font-mono text-base font-bold text-amber-300">${EUR(d.total_gaji || 0)}</div></div>
      </div>
      <div class="text-[10px] font-mono uppercase text-slate-400">Riwayat Pemasukan &amp; Pengeluaran</div>
      <div class="max-h-72 overflow-y-auto">${rows}</div>`);
  } catch (e) { window.showToast("Gagal memuat keuangan."); }
};

window.openAkademiModal = async function () {
  try {
    const d = await hubApi("/api/akademi");
    const list = d.prospek || [];
    const body = list.length ? list.map((p) => `
      <div class="bg-obsidian-950 border border-hairline p-2.5 rounded-[2px] flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0">${faceSVG(p.nama, p.negara, p.umur, { size: 36 })}
          <div class="min-w-0"><div class="font-bold text-white text-xs truncate">${H(p.nama)}</div>
          <div class="font-mono text-[10px] text-slate-400">${p.pos} • ${p.umur} th • OVR ${p.ovr} • Potensi <b class="text-gold-400">${p.bakat}</b></div>
          ${p.skill.length ? `<div class="text-[10px] text-emerald-400">${p.skill.map((s) => H(s.nama) + " ★" + s.level).join(", ")}</div>` : ""}</div></div>
        <button data-prom="${p.idx}" class="px-3 py-1.5 bg-pitch-600 hover:bg-pitch-500 text-white font-display text-xs font-bold uppercase rounded-[2px]">Promosikan</button>
      </div>`).join("") : `<div class="text-xs text-slate-400 py-4 text-center">Semua lulusan akademi musim ini sudah dipromosikan. Lulusan baru datang di awal musim baru.</div>`;
    modalUmum(`<div class="font-display text-lg font-bold uppercase text-white">🎓 Akademi Muda Klub (${d.jumlah}/${d.maks})</div>
      <p class="text-xs text-slate-400">Pemain U-18 berbakat tinggi bisa dipromosikan ke tim utama secara gratis dengan kontrak 4 musim.</p>
      <div class="space-y-2 max-h-80 overflow-y-auto">${body}</div>`);
    document.querySelectorAll("[data-prom]").forEach((b) => (b.onclick = async () => {
      try {
        const r = await hubPost("/api/akademi_promosi", { idx: +b.dataset.prom });
        window.showToast(`${r.nama} dipromosikan ke tim utama!`);
        await muatSkuad(); await muatInbox(); openAkademiModal();
      } catch (er) { window.showToast(er.message); }
    }));
  } catch (e) { window.showToast("Gagal memuat akademi."); }
};

window.openBackupModal = function () {
  const n = slotAktif();
  modalUmum(`<div class="font-display text-lg font-bold uppercase text-white">Backup &amp; Transfer Save (Slot ${n})</div>
    <p class="text-xs text-slate-300 leading-relaxed">Simpan karier kamu ke berkas <b>.json</b> supaya aman jika berpindah HP Android atau memperbarui APK.</p>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <button id="bk-exp" class="py-2.5 px-3 bg-pitch-600 hover:bg-pitch-500 text-white font-display text-sm font-bold uppercase rounded-[2px]">📤 Ekspor Save (.json)</button>
      <button id="bk-imp" class="py-2.5 px-3 bg-obsidian-800 hover:bg-obsidian-700 border border-gold-500/40 text-gold-400 font-display text-sm font-bold uppercase rounded-[2px]">📥 Impor Save (.json)</button>
    </div>
    <input id="bk-file" type="file" accept=".json,application/json" class="hidden">`);
  $h("bk-exp").onclick = async () => {
    try {
      const d = await hubApi(`/api/save_export?slot=${n}`);
      const blob = new Blob([JSON.stringify(d, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `ppm-save-slot${n}-${(HUB.klub || "klub").replace(/[^a-z0-9]/gi, "_")}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      window.showToast("Berkas save (.json) berhasil diunduh.");
    } catch (er) { window.showToast(er.message); }
  };
  $h("bk-imp").onclick = () => $h("bk-file").click();
  $h("bk-file").onchange = async (e) => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      await hubPost("/api/save_import", { slot: n, data });
      window.showToast("Save berhasil dipulihkan! Memuat ulang…");
      setTimeout(() => location.reload(), 600);
    } catch (er) { window.showToast("Gagal impor: " + er.message); }
  };
};

window.renderCupBracket = function (tipe) {
  const el = $h(tipe === "eropa" ? "cup-eropa-panel" : "cup-domestik-panel");
  if (!el) return;
  if (typeof KAR === "undefined" || !KAR.K) {
    el.innerHTML = `<div class="text-xs text-slate-400 font-mono py-4 text-center">Buka dari mode Karier untuk memainkan turnamen Piala.</div>`;
    return;
  }
  KAR.pastikanTurnamen();
  const tr = tipe === "eropa" ? KAR.K.eropa : KAR.K.piala;
  if (!tr) {
    el.innerHTML = `<div class="text-xs text-slate-400 bg-obsidian-950 border border-hairline p-4 rounded-[2px] text-center">${tipe === "eropa" ? "Klub belum lolos ke Liga Champions Eropa maupun Liga Europa musim ini. Finis di 7 besar liga atau menjuarai Piala Domestik untuk lolos musim depan!" : "Turnamen belum tersedia."}</div>`;
    return;
  }
  const cname = (id) => { const c = KAR.klubDari(KAR.K, id); return c ? c.nama : id; };
  const myId = KAR.K.klub;
  const championBanner = tr.selesai && tr.juara
    ? `<div class="mb-3 p-3 bg-gold-500/15 border border-gold-500/40 rounded-[2px] flex items-center justify-between"><span class="font-display text-base font-bold text-gold-400">🏆 JUARA: ${H(cname(tr.juara))}</span><span class="font-mono text-xs text-emerald-400">Hadiah ${EUR(tr.hadiah)}</span></div>`
    : `<div class="mb-3 p-2.5 bg-obsidian-950 border border-hairline rounded-[2px] flex flex-wrap justify-between gap-2 text-xs font-mono"><span class="text-white font-bold">${H(tr.nama)}</span><span class="text-gold-400">Babak Aktif: ${(tr.ronde[tr.babak] || {}).nama || "-"} (Pekan ${tr.mingguJadwal[tr.babak] + 1}) • Hadiah Juara ${EUR(tr.hadiah)}</span></div>`;
  const roundsHtml = tr.ronde.map((r) => `
    <div class="mb-4">
      <div class="text-[11px] font-mono uppercase tracking-wider text-gold-400 mb-1.5">${H(r.nama)}</div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-2">${r.partai.map((p) => {
        const isMe = p.home === myId || p.away === myId;
        const done = p.pemenang != null;
        const penTxt = p.pen ? (Array.isArray(p.penScore) ? ` (${p.penScore[0]}-${p.penScore[1]} P)` : " (P)") : "";
        return `<div class="px-3 py-2 bg-obsidian-950 border ${isMe ? "border-gold-500/60" : "border-hairline"} rounded-[2px] flex items-center justify-between gap-2 text-xs">
          <span class="truncate ${p.pemenang === p.home ? "font-bold text-emerald-400" : p.home === myId ? "text-gold-300 font-bold" : "text-slate-300"}">${H(cname(p.home))}</span>
          <span class="font-mono px-2 py-0.5 bg-obsidian-900 border border-hairline text-white flex-shrink-0">${done ? `${p.sh} - ${p.sa}${penTxt}` : "vs"}</span>
          <span class="truncate text-right ${p.pemenang === p.away ? "font-bold text-emerald-400" : p.away === myId ? "text-gold-300 font-bold" : "text-slate-300"}">${H(cname(p.away))}</span>
        </div>`;
      }).join("")}</div>
    </div>`).join("");
  el.innerHTML = championBanner + roundsHtml;
};

window.renderHallOfFame = function () {
  const el = $h("hof-panel");
  if (!el) return;
  const hist = (typeof KAR !== "undefined" && typeof KAR.riwayatMusim === "function") ? KAR.riwayatMusim() : [];
  const trofi = (typeof KAR !== "undefined" && KAR.K && KAR.K.manajer && Array.isArray(KAR.K.manajer.trofi)) ? KAR.K.manajer.trofi : [];
  const karirSkuad = (HUB.squad || []).slice().sort((a, b) => (b.karir_gol || b.gol || 0) - (a.karir_gol || a.gol || 0) || (b.karir_assist || b.assist || 0) - (a.karir_assist || a.assist || 0)).slice(0, 8);
  const histHtml = hist.length ? `
    <div class="overflow-x-auto mb-5">
      <table class="w-full text-left border-collapse text-xs">
        <thead><tr class="text-[10px] font-mono uppercase tracking-wider text-slate-400 bg-obsidian-950 border-b border-hairline">
          <th class="py-2 px-3">Musim</th><th class="py-2 px-3">Klub Saya</th><th class="py-2 px-3 text-center">Pos</th>
          <th class="py-2 px-3">Juara Liga</th><th class="py-2 px-3">Piala Domestik</th><th class="py-2 px-3">Kompetisi Eropa</th><th class="py-2 px-3">Top Skor Liga</th>
        </tr></thead>
        <tbody class="divide-y divide-hairline/70">${hist.map((h) => `
          <tr class="hover:bg-obsidian-800/60">
            <td class="py-2 px-3 font-mono font-bold text-gold-400">${h.musim}/${String(h.musim + 1).slice(2)}</td>
            <td class="py-2 px-3 font-bold text-white">${H(h.klubSaya)}</td>
            <td class="py-2 px-3 text-center font-mono ${h.posSaya === 1 ? "text-gold-400 font-bold" : "text-slate-300"}">#${h.posSaya} (${h.poinSaya}p)</td>
            <td class="py-2 px-3 text-emerald-300">${H(h.juaraLiga)}</td>
            <td class="py-2 px-3 text-slate-300">${H(h.juaraPiala)}</td>
            <td class="py-2 px-3 text-sky-300">${H(h.juaraEropa)}</td>
            <td class="py-2 px-3 text-slate-300">${h.topSkor ? `${H(h.topSkor.nama)} (${h.topSkor.gol} gol)` : "–"}</td>
          </tr>`).join("")}</tbody>
      </table>
    </div>` : `<div class="p-4 mb-4 bg-obsidian-950 border border-hairline rounded-[2px] text-xs text-slate-400 text-center">Belum ada musim yang selesai. Selesaikan satu musim penuh untuk mencatat juara liga &amp; pencetak gol terbanyak dalam Hall of Fame.</div>`;
  const legHtml = karirSkuad.length ? `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">${karirSkuad.map((p, idx) => `
    <div class="px-3 py-2 bg-obsidian-950 border border-hairline rounded-[2px] text-xs">
      <div class="flex items-center justify-between"><span class="font-bold text-white truncate">${idx + 1}. ${H(p.nama)}</span><span class="font-mono text-[10px] text-gold-400">${H(p.pos)}</span></div>
      <div class="font-mono text-[11px] text-slate-400 mt-1">${p.karir_laga ?? p.laga} laga · <b class="text-gold-300">${p.karir_gol ?? p.gol} gol</b> · <b class="text-pitch-400">${p.karir_assist ?? p.assist} ast</b></div>
    </div>`).join("")}</div>` : "";
  const trofiHtml = trofi.length ? trofi.map((t) => `<span class="px-2.5 py-1 bg-gold-500/15 border border-gold-500/40 rounded-[2px] text-xs text-gold-300 font-mono">🏆 ${H(t.namaKompetisi || (DUNIA[t.liga] ? DUNIA[t.liga].nama : t.liga))} ${t.musim}/${String(t.musim + 1).slice(2)} (${H(t.klub)})</span>`).join("") : `<span class="text-xs text-slate-500 font-mono">Belum ada trofi dalam karier ini.</span>`;
  el.innerHTML = `<div class="mb-4"><div class="text-[11px] font-mono uppercase tracking-wider text-gold-400 mb-2">Lemari Trofi Manajer (${trofi.length})</div><div class="flex flex-wrap gap-2">${trofiHtml}</div></div>
    <div class="mb-2 text-[11px] font-mono uppercase tracking-wider text-slate-300">Arsip Juara Musim ke Musim</div>${histHtml}
    <div class="mb-2 text-[11px] font-mono uppercase tracking-wider text-emerald-400">Legenda &amp; Rekor Karir Skuad Aktif</div>${legHtml}`;
};

window.switchKlasemenTab = function (tab) {
  const panels = {
    klasemen: "standings-panel",
    topskor: "top-scorers-panel",
    topassist: "top-assists-panel",
    piala: "cup-domestik-panel",
    eropa: "cup-eropa-panel",
    hof: "hof-panel",
  };
  Object.entries(panels).forEach(([k, id]) => {
    const el = $h(id);
    if (el) el.classList.toggle("hidden", k !== tab);
    const btn = $h("subtab-" + k);
    if (btn) {
      btn.className = k === tab
        ? "klasemen-subtab px-2.5 py-1 text-[11px] font-display font-bold uppercase tracking-wider bg-pitch-600 text-obsidian-950 rounded-[2px]"
        : "klasemen-subtab px-2.5 py-1 text-[11px] font-display font-bold uppercase tracking-wider text-slate-300 hover:text-white rounded-[2px]";
    }
  });
  const lg = $h("klasemen-legend");
  if (lg) lg.classList.toggle("hidden", tab !== "klasemen");
  if ((tab === "topskor" || tab === "topassist") && typeof window.renderTopStats === "function") window.renderTopStats();
  if (tab === "piala" || tab === "eropa") window.renderCupBracket(tab);
  if (tab === "hof") window.renderHallOfFame();
};

window.renderTopStats = function () {
  const sb = $h("top-scorers-body"), ab = $h("top-assists-body");
  if (!sb && !ab) return;
  let data;
  if (typeof KAR !== "undefined" && typeof KAR.topStatistik === "function" && KAR.K) {
    const c = KAR.klubSaya();
    const clubName = c ? c.nama : (HUB.klub && HUB.klub !== "Klub Anda" ? HUB.klub : "Klub Saya");
    data = KAR.topStatistik(HUB.squad, clubName, c ? c.kode : "USR");
  } else {
    const mapped = (HUB.squad || []).map((p) => ({ nama: p.nama, pos: p.pos, klub: HUB.klub, kode: "USR", isUser: true, laga: p.laga || 0, gol: p.gol || 0, assist: p.assist || 0 }));
    data = {
      scorers: mapped.filter((x) => x.gol > 0).sort((a, b) => b.gol - a.gol || b.assist - a.assist || a.laga - b.laga).slice(0, 30),
      assists: mapped.filter((x) => x.assist > 0).sort((a, b) => b.assist - a.assist || b.gol - a.gol || a.laga - b.laga).slice(0, 30),
    };
  }
  const renderRows = (list, primaryKey) => list.length ? list.map((p, idx) => `
    <tr class="${p.isUser ? "bg-gold-500/10 font-semibold" : "hover:bg-obsidian-800/70"} transition">
      <td class="py-2 px-3 text-center font-mono font-bold ${idx < 3 ? "text-gold-400" : "text-slate-400"}">${idx + 1}</td>
      <td class="py-2 px-3 font-bold ${p.isUser ? "text-gold-400" : "text-white"}"><span class="inline-flex items-center gap-1.5 flex-wrap"><span>${H(p.nama)}</span>${p.isUser ? `<span class="px-1 py-0.5 bg-gold-500 text-obsidian-950 font-mono text-[9px] font-extrabold rounded-[2px]">ANDA</span>` : ""}</span></td>
      <td class="py-2 px-3"><span class="px-1.5 py-0.5 bg-obsidian-950 border border-hairline font-mono text-[10px] text-slate-300">${H(p.pos)}</span></td>
      <td class="py-2 px-3 text-slate-300 text-xs">${p.kode ? `<span class="inline-flex items-center gap-1.5"><span class="font-mono text-[10px] text-slate-400">[${H(p.kode)}]</span><span>${H(p.klub)}</span></span>` : H(p.klub)}</td>
      <td class="py-2 px-3 text-center font-mono text-slate-300">${p.laga}</td>
      <td class="py-2 px-3 text-center font-mono text-slate-400">${primaryKey === "gol" ? p.assist : p.gol}</td>
      <td class="py-2 px-3 text-right font-mono font-extrabold ${primaryKey === "gol" ? "text-gold-400" : "text-emerald-400"}">${p[primaryKey]}</td>
    </tr>`).join("") : `<tr><td colspan="7" class="py-6 text-center text-xs text-slate-400 font-mono">${primaryKey === "gol" ? "Belum ada pencetak gol di liga musim ini." : "Belum ada pembuat assist di liga musim ini."}</td></tr>`;
  if (sb) sb.innerHTML = renderRows(data.scorers, "gol");
  if (ab) ab.innerHTML = renderRows(data.assists, "assist");
};

function tombolSkuad() {
  const hdr = document.querySelector("#tab-skuad .fm-panel-header"); if (!hdr || $h("btn-riwayat-hub")) return;
  const bAll = $h("btn-train-all");
  if (bAll) bAll.onclick = () => runQuickTrainAll();
  const bBatch = $h("btn-train-batch");
  if (bBatch) bBatch.onclick = () => openBatchTrainingModal();
  const bAk = $h("btn-akademi");
  if (bAk) bAk.onclick = () => openAkademiModal();
  const bFas = $h("btn-fasilitas");
  if (bFas) bFas.onclick = () => openFasilitasModal();
  const mk = (id, txt, fn) => { const b = document.createElement("button"); b.id = id; b.textContent = txt;
    b.className = "px-2.5 py-1 bg-obsidian-800 hover:bg-obsidian-750 border border-hairline text-slate-200 font-semibold text-[11px] rounded-[2px] transition ml-2"; b.onclick = fn; hdr.appendChild(b); };
  mk("btn-riwayat-hub", "Riwayat laga", riwayatLaga);
  mk("btn-baru-hub", "Skuad baru", async () => {
    if (!confirm("Buat skuad baru? Skuad lama, statistik, dan riwayat akan dihapus.")) return;
    try { await hubPost("/api/skuad_baru", {}); HUB.info = await hubApi("/api/info"); await muatSkuad(); window.renderPitchPlayers(HUB.formasi); window.showToast("Skuad baru dibuat."); } catch (e) { window.showToast(e.message); }
  });
}

window.openFasilitasModal = async function () {
  let data;
  try { data = await hubApi("/api/fasilitas"); } catch (er) { window.showToast(er.message); return; }
  let m = $h("fasilitas-modal");
  if (!m) {
    m = document.createElement("div");
    m.id = "fasilitas-modal";
    m.className = "fixed inset-0 z-50 hidden items-center justify-center bg-black/80 p-4";
    m.addEventListener("click", (e) => { if (e.target === m) { m.classList.add("hidden"); m.classList.remove("flex"); } });
    document.body.appendChild(m);
  }
  const render = (d) => {
    const cards = (d.daftar || []).map((f) => `
      <div class="p-3 bg-obsidian-950 border border-hairline rounded-[2px] flex flex-col justify-between gap-2.5">
        <div>
          <div class="flex items-center justify-between gap-2">
            <span class="font-display text-sm font-bold uppercase tracking-wider text-white">${H(f.nama)}</span>
            <span class="px-2 py-0.5 bg-sky-500/20 border border-sky-500/40 font-mono text-[10px] font-bold text-sky-300 rounded-[2px]">LEVEL ${f.level} / ${f.maks}</span>
          </div>
          <p class="text-xs text-slate-300 mt-1">${H(f.efek)}</p>
          <p class="text-[11px] font-mono text-emerald-400 mt-1">Status Aktif: ${H(f.bonus_teks)}</p>
        </div>
        <div class="pt-2 border-t border-hairline flex items-center justify-between gap-2">
          <span class="font-mono text-xs ${f.biaya_naik ? "text-gold-400" : "text-slate-400"}">${f.biaya_naik ? `Biaya Lv.${f.level + 1}: ${EUR(f.biaya_naik)}` : "Level Maksimal"}</span>
          <button type="button" data-fas="${H(f.jenis)}" ${!f.biaya_naik || d.kas < f.biaya_naik ? "disabled" : ""} class="px-3 py-1 bg-pitch-600 hover:bg-pitch-500 disabled:opacity-40 text-obsidian-950 font-display text-xs font-bold uppercase tracking-wider rounded-[2px]">${f.biaya_naik ? "Upgrade" : "Maksimal"}</button>
        </div>
      </div>`).join("");
    m.innerHTML = `<div class="fm-panel max-w-3xl w-full max-h-[90vh] flex flex-col">
      <div class="fm-panel-header px-4 py-2.5 flex items-center justify-between">
        <span class="font-display text-sm font-bold uppercase tracking-wider text-white">🏛️ Manajemen Fasilitas Klub</span>
        <button id="fas-x" class="text-slate-400 hover:text-white text-lg leading-none">×</button>
      </div>
      <div class="p-4 space-y-3 overflow-y-auto">
        <div class="flex items-center justify-between bg-obsidian-950 border border-hairline px-3 py-2 rounded-[2px] text-xs font-mono">
          <span class="text-slate-400">KAS KLUB TERSEDIA</span>
          <strong class="text-emerald-400 text-sm">${EUR(d.kas)}</strong>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">${cards}</div>
      </div>
    </div>`;
    $h("fas-x").onclick = () => { m.classList.add("hidden"); m.classList.remove("flex"); };
    m.querySelectorAll("[data-fas]").forEach((btn) => {
      btn.onclick = async () => {
        try {
          const r = await hubPost("/api/fasilitas_upgrade", { jenis: btn.dataset.fas });
          window.showToast(`${r.pesan} Sisa kas: ${EUR(r.kas)}.`);
          await muatSkuad();
          await muatInbox("baru");
          render(await hubApi("/api/fasilitas"));
        } catch (er) { window.showToast(er.message); }
      };
    });
  };
  render(data);
  m.classList.remove("hidden"); m.classList.add("flex");
};

function tombolOtomatis() {
  const hdr = [...document.querySelectorAll("#tab-taktik .fm-panel-header")].pop();
  if (!hdr || $h("btn-auto-xi")) return;
  const b = document.createElement("button");
  b.id = "btn-auto-xi"; b.textContent = "Susunan otomatis";
  b.className = "px-2.5 py-1 bg-obsidian-800 hover:bg-obsidian-750 border border-hairline text-slate-200 font-semibold text-[11px] rounded-[2px] transition";
  b.onclick = async () => { try { await hubPost("/api/susunan", { formasi: HUB.formasi, nama: null }); window.showToast("Kembali ke susunan otomatis."); window.renderPitchPlayers(HUB.formasi); } catch (e) { window.showToast(e.message); } };
  hdr.appendChild(b);
}

(async function init() {
  if (window.GameAPI && window.GameAPI.ensureReady) await window.GameAPI.ensureReady();
  const duniaProm = (window.GameAPI && window.GameAPI.ensureDunia)
    ? window.GameAPI.ensureDunia().then((ok) => {
      if (ok && typeof window.renderTopStats === "function") window.renderTopStats();
      return ok;
    }).catch(() => false)
    : Promise.resolve(false);
  try { HUB.info = await hubApi("/api/info"); } catch (e) { window.showToast("Gagal memuat data mesin permainan."); }
  daftarFormasi(); tombolOtomatis(); tombolSkuad(); inisialisasiTaktikTambahan();
  await muatSkuad();
  muatTransfer(); muatInbox();
  if (typeof window.updateTransferBanner === "function") window.updateTransferBanner();
  window.renderPitchPlayers(HUB.formasi);
  window.updateTacticLabel("mentality", HUB.mental);
  if (typeof window.switchTab === "function") {
    const _swTab = window.switchTab;
    window.switchTab = function (tab) {
      _swTab(tab);
      document.querySelectorAll(".dock-btn").forEach((b) => b.classList.toggle("active", b.dataset.dock === tab));
      if (tab === "transfer" && typeof window.updateTransferBanner === "function") window.updateTransferBanner();
      if (tab === "klasemen" && typeof window.renderTopStats === "function") window.renderTopStats();
    };
  }
  await duniaProm;
  if (typeof window.renderTopStats === "function") window.renderTopStats();
})();

/* ================================================ karier: kalender nyata, lawan bergilir, form, direksi, simpan/muat */
const NAMA_HARI = ["MINGGU", "SENIN", "SELASA", "RABU", "KAMIS", "JUMAT", "SABTU"], HARI3 = ["MIN", "SEN", "SEL", "RAB", "KAM", "JUM", "SAB"];
const NAMA_BULAN = ["JANUARI", "FEBRUARI", "MARET", "APRIL", "MEI", "JUNI", "JULI", "AGUSTUS", "SEPTEMBER", "OKTOBER", "NOVEMBER", "DESEMBER"];
const FORMASI_LAWAN = ["4-4-2", "4-3-3", "4-2-3-1", "3-5-2", "4-4-1-1", "4-3-3 Bertahan", "4-3-3 Menyerang"], MENTAL_LAWAN = ["bertahan", "seimbang", "seimbang", "menyerang"];
HUB.hari = 0; HUB.rot = null; HUB.rotI = 0;
const tglKe = (i) => { const y = typeof KAR !== "undefined" && KAR.K ? KAR.K.musim : 2026, d0 = new Date(y, 7, 15); d0.setDate(15 + ((6 - d0.getDay() + 7) % 7) + i); return d0; };
const hariLaga = (i) => tglKe(i).getDay() === 0;
const klip = (v, a, b) => Math.max(a, Math.min(b, v));

function pilihLawan() {
  const rival = leagueTable.filter((t) => !t.isUser);
  if (!HUB.rot) HUB.rot = rival.map((t) => t.code).sort(() => Math.random() - 0.5);
  const kode = HUB.rot[HUB.rotI % HUB.rot.length], t = rival.find((x) => x.code === kode) || rival[0];
  const rata = HUB.info && HUB.info.skuad && HUB.info.skuad.rata ? HUB.info.skuad.rata : 65;
  HUB.lawan = { nama: t.club, kode: t.code, formasi: FORMASI_LAWAN[Math.floor(Math.random() * FORMASI_LAWAN.length)], mental: MENTAL_LAWAN[Math.floor(Math.random() * MENTAL_LAWAN.length)],
    tempo: 2 + Math.floor(Math.random() * 3), garis: 2 + Math.floor(Math.random() * 3), rt: Math.round(klip(rata + 4 - (t.pos - 1) * -0.0 - (t.pos - 1) * 1.6 + (Math.random() * 4 - 2), 55, 82)) };
}
const KOTAK = { M: "bg-pitch-600", S: "bg-amber-600", K: "bg-crimson-600" };
const formHtml = (f) => f.map((x) => `<span class="w-4 h-4 text-[10px] font-mono font-bold ${KOTAK[x]} text-white flex items-center justify-center">${x}</span>`).join("");

function segarkanBeranda() {
  const me = leagueTable.find((t) => t.isUser); if (!me) return;
  if (!HUB.lawan || !HUB.lawan.kode) pilihLawan();
  const op = leagueTable.find((t) => t.code === HUB.lawan.kode) || leagueTable.find((t) => !t.isUser);
  const sel = me.played >= 34;
  const set = (id, v) => { const e = $h(id); if (e) e.textContent = v; };
  const oppNama = (HUB.lawan && HUB.lawan.isCup && HUB.lawan.nama) ? HUB.lawan.nama : op.club;
  const oppKode = (HUB.lawan && HUB.lawan.isCup && HUB.lawan.kode) ? HUB.lawan.kode : op.code;
  set("next-opponent-name", oppNama); set("opp-code", oppKode);
  if ($h("form-me")) $h("form-me").innerHTML = formHtml(me.form);
  if ($h("form-opp")) {
    const opInLg = leagueTable.find((t) => t.code === oppKode);
    $h("form-opp").innerHTML = opInLg ? formHtml(opInLg.form) : `<span class="px-1.5 py-0.5 text-[9px] font-mono bg-obsidian-800 border border-hairline text-slate-300">LAGA PIALA</span>`;
  }
  set("comp-info", `LIGA 1 • PK ${Math.min(me.played + 1, 34)}`); set("vs-info", `POS #${me.pos} vs #${op.pos}`);
  set("sidebar-rank-tag", "POS #" + me.pos);
  const d = tglKe(HUB.hari);
  set("current-date-display", `${NAMA_HARI[d.getDay()]}, ${d.getDate()} ${NAMA_BULAN[d.getMonth()]} ${d.getFullYear()}`);
  set("current-week-display", sel ? "MUSIM SELESAI" : `PEKAN ${me.played + 1} / 34`);
  set("continue-sublabel", sel ? "Musim selesai" : hariLaga(HUB.hari) ? (gameState.matchPlayed ? "Laporan Evaluasi Laga" : "HARI PERTANDINGAN!") : hariLaga(HUB.hari + 1) ? "Menuju Hari Pertandingan" : d.getDay() === 1 ? "Laporan Evaluasi Laga" : "Sesi Latihan Taktik");
  set("match-countdown-badge", hariLaga(HUB.hari) && !gameState.matchPlayed ? `${HARI3[0]}, ${d.getDate()} ${NAMA_BULAN[d.getMonth()].slice(0, 3)} • 19:30 WIB` : (hariLaga(HUB.hari) ? $h("match-countdown-badge").textContent : (() => { let k = 1; while (!hariLaga(HUB.hari + k)) k++; const n = tglKe(HUB.hari + k); return `MIN, ${n.getDate()} ${NAMA_BULAN[n.getMonth()].slice(0, 3)} • 19:30 WIB`; })()));
  const tk = $h("day-ticker-blocks"); if (tk) tk.innerHTML = [0, 1, 2, 3].map((k) => { const dd = tglKe(HUB.hari + k), lbl = HARI3[dd.getDay()];
    return k === 0 ? `<span class="px-1.5 py-1 text-[10px] font-mono font-bold bg-gold-500 text-obsidian-950 rounded-[1px]">${lbl}</span>`
      : dd.getDay() === 0 ? `<span class="px-1.5 py-1 text-[10px] font-mono font-bold bg-crimson-600/30 border border-crimson-500/50 text-red-300 rounded-[1px]" title="Hari Pertandingan">${lbl}</span>`
      : `<span class="px-1.5 py-1 text-[10px] font-mono text-slate-500 bg-obsidian-850 rounded-[1px]">${lbl}</span>`; }).join("");
  // kepercayaan direksi
  const ppg = me.played ? me.pts / me.played : 1.6;
  const dir = Math.round(klip(45 + (ppg - 1.3) * 32 + (5 - me.pos) * 3, 5, 99));
  const grade = dir >= 90 ? "A+" : dir >= 83 ? "A" : dir >= 76 ? "A-" : dir >= 68 ? "B+" : dir >= 60 ? "B" : dir >= 52 ? "B-" : dir >= 42 ? "C" : dir >= 30 ? "D" : "E";
  const dv = $h("dir-val"); if (dv) { dv.textContent = `${grade} (${dir}%)`; dv.className = "font-mono font-bold " + (dir >= 68 ? "text-emerald-400" : dir >= 45 ? "text-gold-400" : "text-crimson-500"); }
  if ($h("dir-bar")) $h("dir-bar").style.width = dir + "%";
  set("dir-target", me.pos <= 2 ? "Target: Juara Liga 1 musim ini." : me.pos <= 4 ? "Target: Lolos ke kompetisi antarklub Asia." : "Target: Bertahan di 5 besar klasemen.");
  // atmosfer ruang ganti
  const lima = me.form.slice(-5), rataBugar = HUB.squad.length ? HUB.squad.reduce((a, p) => a + (p.kondisi || 70), 0) / HUB.squad.length : 75;
  const atm = Math.round(klip(55 + lima.filter((x) => x === "M").length * 7 - lima.filter((x) => x === "K").length * 8 + (rataBugar - 70) * 0.3, 5, 99));
  set("atm-val", atm + "%"); if ($h("atm-bar")) $h("atm-bar").style.width = atm + "%";
  set("atm-kohesi", `KOHESI TIM: ${atm >= 80 ? "TINGGI" : atm >= 55 ? "SEDANG" : "RENDAH"}`);
  const st = $h("atm-state"); if (st) { st.textContent = atm >= 80 ? "SOLID" : atm >= 55 ? "STABIL" : "GOYAH"; st.className = atm >= 80 ? "text-emerald-400" : atm >= 55 ? "text-gold-400" : "text-crimson-500"; }
}

window.advanceDay = function () {
  const me = leagueTable.find((t) => t.isUser);
  if (me.played >= 34) { window.showToast("Musim selesai. Peringkat akhir: #" + me.pos + "."); return; }
  HUB.hari++;
  if (hariLaga(HUB.hari)) gameState.matchPlayed = false;
  segarkanBeranda(); simpanKarier(true);
  if (!hariLaga(HUB.hari)) hubPost("/api/hari", {}).then(() => muatSkuad()).catch(() => {});
  if (hariLaga(HUB.hari)) window.triggerMatchModal(); else window.showToast(`Kalender berlanjut: ${$h("current-date-display").textContent}`);
};

const _terapkan = terapkanHasil;
terapkanHasil = function (gh, ga, meta) {            // setelah laga: lawan berikutnya dipilih, beranda disegarkan, kemajuan tersimpan
  if (gameState.matchPlayed) return;
  _terapkan(gh, ga, meta);
  HUB.rotI++; pilihLawan(); segarkanBeranda(); simpanKarier(true);
};

function slotAktif() {
  try {
    const ls = parseInt(localStorage.getItem("fm-active-slot") || "0", 10);
    if (ls >= 1 && ls <= 3) return ls;
  } catch (_) {}
  const m = document.cookie.match(/(?:^|;\s*)slot=(\d)/);
  const n = m ? +m[1] : 1;
  return n >= 1 && n <= 3 ? n : 1;
}
function karKey() { const n = slotAktif(); return n === 1 ? "fm-karier-v1" : `fm-karier-s${n}`; }
function simpanMeta() {
  try {
    const n = slotAktif(), k = `fm-slot-meta-${n}`, lama = JSON.parse(localStorage.getItem(k) || "null") || {};
    const me = leagueTable.find((t) => t.isUser);
    const kNama = (HUB.klub && HUB.klub !== "Klub Anda") ? HUB.klub : (lama.klub || "Klub");
    localStorage.setItem(k, JSON.stringify({ manajer: lama.manajer || "Manajer", klub: kNama, baru: false, diperbarui: Date.now(), tanggal: $h("current-date-display").textContent.trim().replace(/\s+/g, " "), pos: me ? me.pos : null, main: me ? me.p || me.played || 0 : 0, poin: me ? me.pts : 0 }));
  } catch (e) { /* abaikan */ }
}
function simpanKarier(diam) {
  try {
    simpanMeta();
    localStorage.setItem(karKey(), JSON.stringify({ tabel: leagueTable, main: gameState.matchPlayed, hub: { hari: HUB.hari, rot: HUB.rot, rotI: HUB.rotI, lawan: HUB.lawan, formasi: HUB.formasi, mental: HUB.mental, tempo: HUB.tempo, defline: HUB.defline } }));
    if (!diam) window.showToast("Karier tersimpan (klasemen, kalender, taktik dan skuad).");
  } catch (e) { if (!diam) window.showToast("Penyimpanan di peramban dimatikan; skuad tetap tersimpan di server."); }
}
function muatKarier() {
  try {
    const s = JSON.parse(localStorage.getItem(karKey()) || "null"); if (!s || !Array.isArray(s.tabel) || s.tabel.length !== leagueTable.length) return false;
    leagueTable.splice(0, leagueTable.length, ...s.tabel); gameState.matchPlayed = !!s.main; Object.assign(HUB, s.hub || {});
    return true;
  } catch (e) { return false; }
}
window.openSettingsToast = function () { simpanKarier(false); };

document.addEventListener("DOMContentLoaded", () => {
  const ada = muatKarier();
  const nm = (() => { try { return (JSON.parse(localStorage.getItem(`fm-slot-meta-${slotAktif()}`) || "null") || {}).manajer; } catch (e) { return null; } })();
  const bl = document.getElementById("slot-badge"); if (bl) bl.textContent = `Slot ${slotAktif()}${nm ? " · " + nm : ""}`;
  if (ada) {
    const set = (sel, v) => { const e = document.querySelector(sel); if (e && v != null) { e.value = v; } };
    set('input[oninput*="\'mentality\'"]', HUB.mental); set('input[oninput*="\'tempo\'"]', HUB.tempo); set('input[oninput*="\'defline\'"]', HUB.defline);
    window.updateTacticLabel("mentality", HUB.mental); if (HUB.tempo) window.updateTacticLabel("tempo", HUB.tempo); if (HUB.defline) window.updateTacticLabel("defline", HUB.defline);
    leagueTable.sort((a, b) => b.pts - a.pts || parseInt(b.gd) - parseInt(a.gd) || b.gf - a.gf); leagueTable.forEach((t, i) => (t.pos = i + 1));
    renderMiniStandings(); renderFullStandings();
  } else pilihLawan();
  segarkanBeranda();
});
window.segarkanBeranda = segarkanBeranda;


/* ------------------------------------------------ editor formasi buatan sendiri */
const ED_GRUP = [["Belakang", ["CB", "LB", "RB", "LWB", "RWB"]], ["Tengah", ["CDM", "CM", "CAM", "LM", "RM"]], ["Depan", ["LW", "RW", "CF", "ST", "False Nine"]]];
const ED_NAMA = { CB: "Bek Tengah", LB: "Bek Kiri", RB: "Bek Kanan", LWB: "Wing-Back Kiri", RWB: "Wing-Back Kanan", CDM: "Gel. Bertahan", CM: "Gel. Tengah", CAM: "Gel. Serang", LM: "Gel. Kiri", RM: "Gel. Kanan",
  LW: "Sayap Kiri", RW: "Sayap Kanan", CF: "Penyerang Tengah", ST: "Striker", "False Nine": "False Nine" };
let ED = null;
window.openFormEditor = function (awal) {
  const base = awal || HUB.formasi;
  const slots = (HUB.info.formasi_slot[base] || HUB.info.formasi_slot["4-4-2"]).filter((x) => x !== "GK");
  const custom = !HUB.info.formasi_bawaan.includes(base);
  ED = { nama: custom ? base : "", asli: custom ? base : null, n: {} };
  slots.forEach((x) => (ED.n[x] = (ED.n[x] || 0) + 1));
  let m = $h("form-modal");
  if (!m) { m = document.createElement("div"); m.id = "form-modal"; m.className = "fixed inset-0 z-50 hidden items-center justify-center bg-black/80 p-4";
    m.addEventListener("click", (e) => { if (e.target === m) { m.classList.add("hidden"); m.classList.remove("flex"); } }); document.body.appendChild(m); }
  m.classList.remove("hidden"); m.classList.add("flex");
  drawEditor();
};
function edSlots() { const a = ["GK"]; ED_GRUP.forEach(([, l]) => l.forEach((s) => { for (let i = 0; i < (ED.n[s] || 0); i++) a.push(s); })); return a; }
function edErr(sl) {
  if (sl.length !== 11) return `Pilih tepat 11 pemain (sekarang ${sl.length}).`;
  const g = (l) => sl.filter((s) => (HUB.info.posisi[s] || "") === l).length;
  if (g("def") < 2) return "Minimal 2 pemain belakang.";
  if (g("att") < 1) return "Minimal 1 penyerang.";
  if (!ED.nama.trim()) return "Beri nama formasi.";
  if (HUB.info.formasi_bawaan.includes(ED.nama.trim())) return "Nama itu dipakai formasi bawaan.";
  return "";
}
function drawEditor() {
  const m = $h("form-modal"), sl = edSlots(), err = edErr(sl), xy = layoutXY(sl);
  const dots = sl.map((s, i) => `<div class="absolute -translate-x-1/2 -translate-y-1/2 text-center" style="left:${xy[i][0]}%;top:${xy[i][1]}%"><div class="w-7 h-7 rounded-full ${s === "GK" ? "bg-yellow-500 text-obsidian-950" : "bg-red-700 text-white"} border border-white text-[9px] font-bold flex items-center justify-center">${H(s === "False Nine" ? "F9" : s)}</div></div>`).join("");
  const baris = ED_GRUP.map(([g, l]) => `<div class="mb-2"><div class="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1">${g}</div><div class="space-y-1">${l.map((s) => `<div class="flex items-center justify-between bg-obsidian-950 border border-hairline px-2 py-1 rounded-[2px]"><span class="text-xs text-slate-200">${ED_NAMA[s]} <span class="font-mono text-[10px] text-slate-500">${s}</span></span>
      <span class="flex items-center gap-2"><button data-ed="${s}" data-d="-1" class="w-6 h-6 bg-obsidian-800 border border-hairline text-white rounded-[2px] font-bold">−</button><b class="w-4 text-center text-white font-mono">${ED.n[s] || 0}</b><button data-ed="${s}" data-d="1" class="w-6 h-6 bg-pitch-600 text-white rounded-[2px] font-bold">+</button></span></div>`).join("")}</div></div>`).join("");
  const opsi = HUB.info.formasi.map((f) => `<option value="${H(f)}">${H(f)}</option>`).join("");
  const kustom = HUB.info.formasi.filter((f) => !HUB.info.formasi_bawaan.includes(f));
  m.innerHTML = `<div class="fm-panel max-w-3xl w-full max-h-[92vh] flex flex-col"><div class="fm-panel-header px-4 py-2.5 flex items-center justify-between"><span class="font-display text-sm font-bold uppercase tracking-wider text-white">Editor Formasi</span><button id="fe-x" class="text-slate-400 hover:text-white text-lg leading-none">×</button></div>
    <div class="p-4 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4">
      <div><div class="flex gap-2 mb-3"><input id="fe-nama" value="${H(ED.nama)}" placeholder="Nama formasi, mis. 3-4-3 Press" maxlength="24" class="flex-1 bg-obsidian-950 border border-hairline text-sm text-white px-2 py-1.5 rounded-[2px]"></div>
        <div class="mb-3"><div class="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1">Mulai dari formasi lain</div><select id="fe-salin" class="w-full bg-obsidian-950 border border-hairline text-xs text-slate-200 px-2 py-1.5 rounded-[2px]"><option value="">–</option>${opsi}</select></div>
        <div class="flex items-center justify-between bg-obsidian-950 border border-hairline px-2 py-1 rounded-[2px] mb-2"><span class="text-xs text-slate-200">Kiper <span class="font-mono text-[10px] text-slate-500">GK</span></span><b class="text-white font-mono">1</b></div>${baris}</div>
      <div><div class="relative w-full aspect-[3/4] fm-pitch-grass border-2 border-white/60 overflow-hidden"><svg class="absolute inset-0 w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none"><rect x="2.5" y="2.5" width="95" height="95" fill="none" stroke="rgba(255,255,255,.7)" stroke-width=".5"/><line x1="2.5" y1="50" x2="97.5" y2="50" stroke="rgba(255,255,255,.7)" stroke-width=".5"/><circle cx="50" cy="50" r="10" fill="none" stroke="rgba(255,255,255,.7)" stroke-width=".5"/></svg>${dots}</div>
        <div class="mt-2 text-xs ${err ? "text-crimson-500" : "text-emerald-400"} font-mono">${err || "Formasi valid: " + sl.length + " pemain"}</div>
        <div class="flex gap-2 mt-3"><button id="fe-simpan" ${err ? "disabled" : ""} class="flex-1 px-3 py-2 bg-pitch-600 hover:bg-pitch-500 disabled:opacity-40 text-white font-display text-sm font-bold uppercase tracking-wider rounded-[2px]">Simpan &amp; pakai</button>
          ${ED.asli ? `<button id="fe-hapus" class="px-3 py-2 bg-crimson-600 hover:bg-crimson-500 text-white font-display text-sm font-bold uppercase tracking-wider rounded-[2px]">Hapus</button>` : ""}</div>
        ${kustom.length ? `<div class="mt-3 text-[10px] font-mono uppercase tracking-wider text-slate-400">Formasi buatanmu</div><div class="flex flex-wrap gap-1 mt-1">${kustom.map((f) => `<button data-buka="${H(f)}" class="px-2 py-1 bg-obsidian-800 border border-hairline text-xs text-white rounded-[2px]">${H(f)}</button>`).join("")}</div>` : ""}</div></div></div>`;
  const close = () => { m.classList.add("hidden"); m.classList.remove("flex"); };
  $h("fe-x").onclick = close;
  $h("fe-nama").oninput = (e) => { ED.nama = e.target.value; const sv = $h("fe-simpan"); const er = edErr(edSlots()); sv.disabled = !!er; };
  $h("fe-salin").onchange = (e) => { if (!e.target.value) return; const nm = ED.nama; ED.n = {}; HUB.info.formasi_slot[e.target.value].filter((x) => x !== "GK").forEach((x) => (ED.n[x] = (ED.n[x] || 0) + 1)); ED.nama = nm; drawEditor(); };
  m.querySelectorAll("[data-ed]").forEach((b) => (b.onclick = () => { const s = b.dataset.ed, v = (ED.n[s] || 0) + +b.dataset.d; if (v < 0 || v > 5) return; if (+b.dataset.d > 0 && edSlots().length >= 11) return; ED.n[s] = v; drawEditor(); }));
  m.querySelectorAll("[data-buka]").forEach((b) => (b.onclick = () => window.openFormEditor(b.dataset.buka)));
  $h("fe-simpan").onclick = async () => {
    try {
      const nama = ED.nama.trim();
      await hubPost("/api/formasi_kustom", { nama, slots: edSlots() });
      HUB.info = await hubApi("/api/info"); close(); window.setFormation(nama); window.showToast(`Formasi "${nama}" disimpan.`);
    } catch (e) { window.showToast(e.message); }
  };
  if ($h("fe-hapus")) $h("fe-hapus").onclick = async () => {
    if (!confirm(`Hapus formasi "${ED.asli}"?`)) return;
    try { await hubPost("/api/formasi_hapus", { nama: ED.asli }); HUB.info = await hubApi("/api/info"); if (HUB.formasi === ED.asli) HUB.formasi = "4-3-3"; close(); window.setFormation(HUB.formasi); }
    catch (e) { window.showToast(e.message); }
  };
}
