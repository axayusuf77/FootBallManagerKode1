"use strict";
/* Football Manager - tampilan web.
   Hasil pertandingan dihitung backend (match_sim.py). Gerakan pemain dan bola dibuat choreo.js,
   yang memutar ulang hasil itu sebagai permainan yang bergerak realistis. File ini mengurus layar. */

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const { Choreo, L: PL, W: PW } = ChoreoLib;

let INFO = null;      // daftar formasi, mentalitas, peran dari backend
let S = null;         // state pertandingan terakhir dari backend
let CH = null;        // mesin gerakan
let LOG = [];         // kejadian yang sudah ditampilkan
let SHOWN = { skor: [0, 0] };
let pendShots = [];             // tembakan yang sudah dihitung mesin tapi belum terlihat di lapangan   // skor yang sudah terlihat di layar (menunggu bola masuk)
let pendingReveals = 0;
let playing = false, busy = false, speed = 2, timer = null, squadTeam = 0, finished = false;
let shootoutActive = false, shootoutDone = false, shootoutResult = null;

/* ====================================================== API */
async function api(path, body) {
  const r = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Terjadi kesalahan di server.");
  return j;
}

let toastT = null;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove("show"), 3200);
}

/* ====================================================== SETUP */
function fillSelect(el, items, val) {
  el.innerHTML = items.map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join("");
  if (val) el.value = val;
}

async function initSetup() {
  if (window.GameAPI && window.GameAPI.ensureReady) await window.GameAPI.ensureReady();
  try {
    INFO = await api("/api/info");
  } catch (e) {
    $("#setup-err").textContent = "Tidak bisa memuat mesin pertandingan.";
    return;
  }
  fillSelect($("#f-tuan"), INFO.formasi, "4-3-3");
  fillSelect($("#f-tamu"), INFO.formasi, "4-4-2");
  fillSelect($("#m-tuan"), INFO.mentalitas, "seimbang");
  fillSelect($("#m-tamu"), INFO.mentalitas, "seimbang");
  fillSelect($("#m-live"), INFO.mentalitas, "seimbang");
  for (const k of ["tuan", "tamu"]) {
    $("#r-" + k).addEventListener("input", (e) => ($("#o-" + k).textContent = e.target.value));
  }
  try {                                                          // ingat pilihan terakhir di layar setup
    const sv = JSON.parse(localStorage.getItem("fm-setup") || "{}");
    for (const [id, v] of Object.entries(sv)) {
      const el = $("#" + id);
      if (el && v != null) { el.value = v; if (id.startsWith("r-")) $("#o-" + id.slice(2)).textContent = v; }
    }
  } catch (e) { /* tanpa penyimpanan lokal tetap jalan */ }
}
const SETUP_IDS = ["f-tuan", "f-tamu", "m-tuan", "m-tamu", "r-tuan", "r-tamu", "seed"];

$("#btn-mulai").addEventListener("click", async () => {
  $("#setup-err").textContent = "";
  const seed = $("#seed").value.trim();
  const body = {
    formasi_tuan: $("#f-tuan").value, formasi_tamu: $("#f-tamu").value,
    mentalitas_tuan: $("#m-tuan").value, mentalitas_tamu: $("#m-tamu").value,
    rata_tuan: +$("#r-tuan").value, rata_tamu: +$("#r-tamu").value,
  };
  if (EMBED) {
    body.tempo_tuan = +(QP.get("tp") || 3); body.garis_tuan = +(QP.get("gl") || 3);
    body.tempo_tamu = +(QP.get("tpo") || 3); body.garis_tamu = +(QP.get("glo") || 3);
    if (QP.get("fs")) body.fokus_serang = QP.get("fs");
    if (QP.get("gu")) body.gaya_umpan = QP.get("gu");
    if (QP.get("pr")) body.pressing = QP.get("pr");
    if (QP.get("tg")) body.target_pemain = QP.get("tg");
    if (QP.get("ek_pen") || QP.get("ek_fk") || QP.get("ek_ck")) {
      body.eksekutor = { penalti: QP.get("ek_pen") || "", bebas: QP.get("ek_fk") || "", sudut: QP.get("ek_ck") || "" };
    }
    if (QP.get("home")) body.nama_tuan = QP.get("home");
    if (QP.get("away")) body.nama_tamu = QP.get("away");
    if (QP.get("pl")) body.pool_tamu = QP.get("pl");
    if (QP.get("ct")) body.klub_tamu = QP.get("ct");
    if (QP.get("td") === "1") { body.tandang = true; ST.baseYaw = Math.PI; }
    if (QP.get("cup") === "1") body.is_cup = true;
  }
  if (seed !== "") body.seed = parseInt(seed, 10);
  try { localStorage.setItem("fm-setup", JSON.stringify(Object.fromEntries(SETUP_IDS.map((id) => [id, $("#" + id).value])))); } catch (e) { /* abaikan */ }
  try {
    S = await api("/api/mulai", body);
  } catch (e) {
    $("#setup-err").textContent = e.message;
    if (EMBED) {                                   // di dalam hub layar setup disembunyikan: tampilkan galatnya supaya tidak kosong
      const d = document.createElement("div");
      d.style.cssText = "padding:32px;color:#fca5a5;font:600 14px system-ui;text-align:center";
      d.innerHTML = "Pertandingan gagal dimulai:<br><br>" + String(e.message).replace(/</g, "&lt;") + "<br><br><button class='primary' style='padding:10px 18px'>Coba lagi</button>";
      d.querySelector("button").onclick = () => location.reload();
      document.body.prepend(d);
    }
    return;
  }
  clearTimeout(timer);
  LOG = []; finished = false; playing = false; busy = false; htShown = false;
  shootoutActive = false; shootoutDone = false; shootoutResult = null;
  if ($("#pen-hud")) $("#pen-hud").classList.add("hidden");
  SHOWN = { skor: [0, 0] }; pendingReveals = 0; pendShots = []; ST.trail.length = 0; glow = { name: "", until: 0 };
  CH = new Choreo(INFO.peran, seed !== "" ? parseInt(seed, 10) : null);
  CH.onReveal = onReveal;
  CH.onVar = startVar;
  CH.onSfx = (n, v) => SFX.play(n, v);
  CH.onFoul = (ev) => addLog({ ...ev, menit: ev.menit != null ? ev.menit : (S ? S.menit : 0) }, skipping);
  CH.onSkill = (ev, fx) => { fxOn = !!fx && !skipping; addLog(ev, skipping); fxOn = false; };
  CH.onCaption = (txt, team) => { const c = $("#cap"); if (!c) return; c.textContent = ST.replay ? "" : txt; c.className = "cap t" + team; };
  CH.setTeams(S);
  $("#log").innerHTML = "";
  $("#fulltime").classList.add("hidden");
  $("#setup").classList.add("hidden");
  $("#match").classList.remove("hidden");
  $("#m-live").value = S.tim[0].mentalitas; $("#t-live").value = S.tim[0].tempo; $("#g-live").value = S.tim[0].garis;
  if ($("#fs-live")) $("#fs-live").value = S.tim[0].fokus_serang || "seimbang";
  if ($("#gu-live")) $("#gu-live").value = S.tim[0].gaya_umpan || "campuran";
  if ($("#pr-live")) $("#pr-live").value = S.tim[0].pressing || "sedang";
  if ($("#tg-live")) {
    const out = S.tim[0].main.filter((p) => p.slot !== "GK");
    $("#tg-live").innerHTML = `<option value="">Otomatis</option>` + out.map((p) => `<option value="${esc(p.nama)}">${esc(pendek(p.nama))} (${esc(p.slot)})</option>`).join("");
    $("#tg-live").value = S.tim[0].target_pemain || "";
  }
  resizeCanvas();
  addLog({ menit: 0, jenis: "sistem", ti: 0, teks: `Peluit awal! ${S.tim[0].nama} (${S.tim[0].formasi}) vs ${S.tim[1].nama} (${S.tim[1].formasi}).` });
  renderAll();
  setPlayUi();
});

/* ====================================================== KONTROL */
function setPlayUi() {
  const b = $("#btn-play");
  b.textContent = finished ? "Selesai" : playing ? "⏸ Jeda" : "▶ Main";
  b.disabled = finished;
  $("#btn-skip").disabled = finished;
}
function play() {
  if (typeof boardOn !== "undefined" && boardOn) openTab("log");
  if (finished || playing) return;
  playing = true;
  setPlayUi();
  tick();
}
function pause() {
  playing = false;
  clearTimeout(timer);
  setPlayUi();
}
$("#btn-play").addEventListener("click", () => (playing ? pause() : play()));
document.addEventListener("keydown", (e) => {
  if (e.code === "Space" && !$("#match").classList.contains("hidden") && !["SELECT", "INPUT", "BUTTON"].includes(document.activeElement.tagName)) {
    e.preventDefault();
    playing ? pause() : play();
  }
});
$("#speed").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  speed = +b.dataset.s;
  $$("#speed button").forEach((x) => x.classList.toggle("on", x === b));
});

let htShown = false;
function openHalfTimeModal() {
  const card = $("#modal-card");
  if (!card || !S) { play(); return; }
  const [a0, b0] = S.stat;
  const tot = Math.max(1, a0.kuasa + b0.kuasa);
  card.innerHTML = `<h3>⏸ Jeda Babak Pertama (45')</h3>
    <p class="sub">${esc(S.tim[0].nama)} <b>${S.skor[0]} - ${S.skor[1]}</b> ${esc(S.tim[1].nama)} · Penguasaan ${Math.round((a0.kuasa / tot) * 100)}%-${Math.round((b0.kuasa / tot) * 100)}% · Tembakan ${a0.tembakan}-${b0.tembakan}</p>
    <p style="font-size:12.5px;color:var(--mut)">Berikan instruksi ruang ganti untuk membangkitkan performa babak ke-2:</p>
    <div class="ht-grid">
      <button type="button" class="ht-btn" data-ht="semangati"><b>🔥 Semangati &amp; Bakar Spirit</b><small>Pulihkan +6 stamina &amp; tambah daya gedor serangan.</small></button>
      <button type="button" class="ht-btn" data-ht="tegur"><b>📢 Tegur Keras &amp; Minta Fokus</b><small>Pulihkan +3 stamina, perketat pertahanan &amp; pressing.</small></button>
      <button type="button" class="ht-btn" data-ht="tenang"><b>🧊 Pertahankan Disiplin &amp; Kontrol</b><small>Pulihkan +7 stamina &amp; jaga kestabilan tempo tim.</small></button>
    </div>`;
  $("#modal").classList.remove("hidden");
  card.querySelectorAll("[data-ht]").forEach((btn) => {
    btn.onclick = async () => {
      try {
        const r = await api("/api/teamtalk", { mode: btn.dataset.ht });
        r.events.forEach(addLog);
        S = r.state;
        CH.setTeams(S);
        renderAll();
        toast(r.events[0] ? r.events[0].teks : "Instruksi babak kedua diberikan!");
      } catch (e) { toast(e.message); }
      closeModal();
      play();
    };
  });
}

/* Satu menit game = 2 detik (dibagi kecepatan). Bila ada tembakan, jam menunggu sampai hasilnya terlihat
   di lapangan (maksimal 5,5 detik tambahan), supaya skor dan log tidak mendahului gambar. */
async function tick() {
  if (!playing || busy) return;
  busy = true;
  let ok = true;
  try {
    applyStep(await api("/api/langkah", { n: 1 }), true);
  } catch (e) {
    toast(e.message);
    playing = false;
    ok = false;
  }
  busy = false;
  if (!ok) { setPlayUi(); return; }
  if (S.selesai) { waitEnd(); return; }
  if (S.menit === 45 && !htShown && !skipping) {
    htShown = true;
    pause();
    openHalfTimeModal();
    return;
  }
  const t0 = performance.now();
  const next = () => {
    if (!playing) return;
    const waited = performance.now() - t0, base = 2000 / speed;
    if (!varActive && !ST.replay && waited >= base && (!CH.busy() || waited >= base + 8000 / speed)) tick();
    else timer = setTimeout(next, 30);
  };
  timer = setTimeout(next, 30);
}

function waitEnd() {
  const t0 = performance.now();
  const chk = () => {
    if (finished || shootoutActive) return;
    if (!ST.replay && ((!CH.busy() && pendingReveals === 0) || (!varActive && performance.now() - t0 > 14000 / speed + 800))) {
      if (QP.get("cup") === "1" && S.skor[0] === S.skor[1] && !shootoutDone) startPenaltyShootout();
      else finish();
    } else setTimeout(chk, 80);
  };
  setTimeout(chk, 700 / speed);
}

$("#btn-fs").addEventListener("click", () => {
  if (window.parent !== window) { try { window.parent.postMessage({ type: "fm-fs" }, "*"); } catch (e) { /* abaikan */ } return; }
  try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); } catch (e) { /* abaikan */ }
});
$("#btn-skip").addEventListener("click", async () => {
  if (finished || busy) return;
  ST.skipReplay(); ST.replayQ = null;
  pause();
  busy = true;
  try {
    applyStep(await api("/api/langkah", { n: 90 - S.menit }), false);
  } catch (e) {
    toast(e.message);
  }
  busy = false;
});

for (const id of ["#t-live", "#g-live", "#fs-live", "#gu-live", "#pr-live", "#tg-live"]) {
  const el = $(id);
  if (el) el.addEventListener("change", async () => {
    try {
      const r = await api("/api/taktik", {
        tempo: +$("#t-live").value,
        garis: +$("#g-live").value,
        fokus_serang: $("#fs-live") ? $("#fs-live").value : undefined,
        gaya_umpan: $("#gu-live") ? $("#gu-live").value : undefined,
        pressing: $("#pr-live") ? $("#pr-live").value : undefined,
        target_pemain: $("#tg-live") ? $("#tg-live").value : undefined,
      });
      r.events.forEach(addLog);
      S = r.state;
      CH.setTaktik(S);
      renderAll();
    } catch (err) {
      toast(err.message);
      $("#t-live").value = S.tim[0].tempo;
      $("#g-live").value = S.tim[0].garis;
      if ($("#fs-live")) $("#fs-live").value = S.tim[0].fokus_serang || "seimbang";
      if ($("#gu-live")) $("#gu-live").value = S.tim[0].gaya_umpan || "campuran";
      if ($("#pr-live")) $("#pr-live").value = S.tim[0].pressing || "sedang";
      if ($("#tg-live")) $("#tg-live").value = S.tim[0].target_pemain || "";
    }
  });
}
$("#m-live").addEventListener("change", async (e) => {
  try {
    const r = await api("/api/mentalitas", { mentalitas: e.target.value });
    r.events.forEach(addLog);
    S = r.state;
    CH.setTaktik(S);
    renderAll();
  } catch (err) {
    toast(err.message);
    e.target.value = S.tim[0].mentalitas;
  }
});

/* ---------------------------------------------------------------- hasil satu menit dari backend */
function applyStep(r, animate) {
  S = r.state;
  if (animate) {
    CH.setTeams(S);
    const shot = r.events.find((e) => e.tipe) || null;
    const rst = r.events.find((e) => e.restart);
    const foulEv = shot && (shot.tipe === "penalti" || shot.tipe === "tbebas") ? r.events.find((e) => e.jenis === "pelanggaran") || null : null;   // dicatat saat pelanggarannya terlihat di lapangan
    const SKSHOT = ["finesse_shot", "power_shot", "low_driven_shot", "chip_shot", "acrobatic", "precision_header", "long_shoot", "free_kick", "penalti_taker", "dead_ball", "far_reach", "deflector", "cross_claimer", "rush_out", "long_throw"];
    // skill tembakan/kiper: baru menyala saat tendangan dilepas. skill lain: baru menyala saat pemainnya benar-benar melakukan aksinya (menggiring, mengumpan, menekel...)
    const skEvs = shot ? r.events.filter((e) => e !== shot && e.jenis === "skill" && e.sid && e.pemain && SKSHOT.includes(e.sid)) : [];
    const ske = r.events.find((e) => e.sid && e !== shot && !SKSHOT.includes(e.sid) && e.pemain) || null;
    const tahan = new Set([foulEv, ske, ...skEvs]);
    fxOn = true;
    r.events.filter((e) => e !== shot && !tahan.has(e)).forEach(addLog);
    fxOn = false;
    if (shot) { pendingReveals++; pendShots.push(shot); }                                   // tembakan: tampil saat bolanya sampai
    CH.beginMinute({ foul: foulEv, skEvs, kuasa: r.kuasa, zona: r.zona, npas: r.npas || 3, shot, restart: rst ? rst.restart : null, skor: S.skor.slice(), skill: ske ? { sid: ske.sid, name: ske.pemain, ti: ske.ti, ev: ske } : null });
  } else {                                                       // "lewati ke akhir": tampilkan semuanya sekarang
    CH.setTeams(S);
    skipping = true;
    try { CH.hardReset(r.kuasa == null ? 0 : r.kuasa); } finally { skipping = false; }
    r.events.forEach((e) => addLog(e, true));
    const gl = r.events.filter((e) => e.jenis === "gol");
    if (gl.length) {                                                // satu ringkasan saja, bukan notifikasi gol bertubi-tubi
      const f = $("#flash");
      f.innerHTML = "⏭ Dilewati — gol: " + gl.map((e) => `${e.menit}' ${esc(e.pemain || "")} (${esc(S.tim[e.ti].nama)})`).join(" · ");
      f.classList.add("show"); clearTimeout(flashT); flashT = setTimeout(() => f.classList.remove("show"), 6000);
    }
    SHOWN.skor = S.skor.slice();
    pendingReveals = 0; pendShots = [];
  }
  renderAll();
  if (S.selesai && !animate) {
    if (QP.get("cup") === "1" && S.skor[0] === S.skor[1] && !shootoutDone) startPenaltyShootout();
    else finish();
  }
}

/* Dipanggil mesin gerakan saat hasil tembakan sudah terlihat di lapangan. */
let skipping = false;
function onReveal(info) {
  pendingReveals = Math.max(0, pendingReveals - 1);
  pendShots = pendShots.filter((s) => s !== info.shot && !(s.menit === info.shot.menit && s.pemain === info.shot.pemain));
  if (skipping) { addLog(info.shot, true); SHOWN.skor = info.skor; renderScore(); renderStats(); return; }
  addLog(info.shot);
  if (info.shot.jenis === "gol") {
    SHOWN.skor = info.skor;
    flash(info.shot);
    if (speed <= 2 && !EMBED_NO_REPLAY()) ST.queueReplay(2400);
  }
  else if (info.shot.hasil === "anulir") {
    const f = $("#flash"); f.textContent = `🚫 Gol ${info.shot.pemain} dianulir VAR`; f.classList.add("show");
    clearTimeout(flashT); flashT = setTimeout(() => f.classList.remove("show"), 3200);
  }
  renderScore();
  renderStats();
}

async function startPenaltyShootout() {
  if (shootoutActive || shootoutDone || finished || !S || !CH) return;
  shootoutActive = true;
  playing = false;
  clearTimeout(timer);
  setPlayUi();
  const hud = $("#pen-hud");
  if (hud) hud.classList.remove("hidden");

  const orderTakers = (ti) => {
    const t = S.tim[ti];
    const pref = t.eksekutor && t.eksekutor.penalti;
    const out = (t.main || []).filter((p) => p.slot !== "GK").slice().sort((a, b) => {
      if (pref && a.nama === pref) return -1;
      if (pref && b.nama === pref) return 1;
      return (b.rating || 70) - (a.rating || 70);
    });
    const gk = (t.main || []).find((p) => p.slot === "GK");
    if (gk) out.push(gk);
    return out;
  };
  const takers = [orderTakers(0), orderTakers(1)];
  const gks = [
    S.tim[0].main.find((p) => p.slot === "GK") || S.tim[0].main[0],
    S.tim[1].main.find((p) => p.slot === "GK") || S.tim[1].main[0],
  ];
  const marks = [[], []];
  const pts = [0, 0];
  let idx = [0, 0];
  let skipPen = false;
  let infoTxt = "Adu penalti dimulai! Pemenang lolos ke babak berikutnya.";

  const renderHud = () => {
    if (!hud) return;
    const rowHtml = (ti) => {
      const m = marks[ti];
      const dots = Array.from({ length: Math.max(5, m.length) }, (_, k) =>
        `<span class="pen-dot ${m[k] === true ? "hit" : m[k] === false ? "miss" : ""}"></span>`).join("");
      return `<div class="pen-hud-row"><b>${esc(S.tim[ti].nama)}</b><div class="pen-dots">${dots}</div><span class="pen-hud-sc">${pts[ti]}</span></div>`;
    };
    hud.innerHTML = `<div class="pen-hud-title">⚽ Adu Penalti Knockout</div>
      <div class="pen-hud-rows">${rowHtml(0)}${rowHtml(1)}</div>
      <div style="font-size:11px;color:#cbd5e1;margin-bottom:5px">${esc(infoTxt)}</div>
      <button type="button" id="pen-skip-btn" class="ghost" style="padding:3px 10px;font-size:11px">⏭ Lewati Penalti</button>`;
    const skBtn = $("#pen-skip-btn");
    if (skBtn) skBtn.onclick = () => { skipPen = true; };
  };

  const kickProb = (sh, gk) => {
    const skNames = new Set((sh.skill || []).map((k) => k.id));
    const gkNames = new Set((gk.skill || []).map((k) => k.id));
    let p = 0.77 + ((sh.rating || 70) - (gk.rating || 70)) * 0.004;
    if (skNames.has("penalti_taker") || skNames.has("dead_ball")) p += 0.08;
    if (gkNames.has("far_reach") || gkNames.has("deflector")) p -= 0.05;
    return Math.max(0.55, Math.min(0.92, p));
  };

  const playOneKick = (ti) => {
    const arr = takers[ti];
    const sh = arr[idx[ti] % arr.length];
    idx[ti]++;
    const gk = gks[1 - ti];
    const scored = Math.random() < kickProb(sh, gk);
    infoTxt = `${pendek(sh.nama)} (${S.tim[ti].nama}) menendang...`;
    renderHud();
    if (skipPen) {
      marks[ti].push(scored);
      if (scored) pts[ti]++;
      addLog({ menit: 90, jenis: scored ? "gol" : "sistem", ti, teks: `Penalti: ${sh.nama} — ${scored ? "GOL!" : "GAGAL!"}` });
      renderHud();
      return Promise.resolve(scored);
    }
    return new Promise((resolve) => {
      let settled = false;
      const done = (res) => {
        if (settled) return;
        settled = true;
        marks[ti].push(res);
        if (res) pts[ti]++;
        infoTxt = res ? `⚽ GOL! ${pendek(sh.nama)} sukses mengeksekusi penalti.` : `❌ GAGAL! Tembakan ${pendek(sh.nama)} gagal.`;
        addLog({ menit: 90, jenis: res ? "gol" : "sistem", ti, teks: `Penalti: ${sh.nama} (${S.tim[ti].nama}) — ${res ? "GOL!" : "GAGAL!"}` });
        renderHud();
        resolve(res);
      };
      CH.startShootoutKick({ a: ti, shooter: sh.nama, gk: gk.nama, scored, onDone: done });
      setTimeout(() => done(scored), 5200);
    });
  };

  renderHud();
  addLog({ menit: 90, jenis: "sistem", ti: 0, teks: "Skor imbang di waktu normal! Pertandingan dilanjutkan ke Adu Penalti." });

  for (let round = 0; round < 5; round++) {
    await playOneKick(0);
    const rem0a = 4 - round, rem1a = 5 - round;
    if (pts[0] > pts[1] + rem1a || pts[1] > pts[0] + rem0a) break;
    await playOneKick(1);
    const rem0b = 4 - round, rem1b = 4 - round;
    if (pts[0] > pts[1] + rem1b || pts[1] > pts[0] + rem0b) break;
  }
  while (pts[0] === pts[1]) {
    await playOneKick(0);
    await playOneKick(1);
  }

  shootoutActive = false;
  shootoutDone = true;
  shootoutResult = { penalti: [pts[0], pts[1]], penWinner: pts[0] > pts[1] ? 0 : 1 };
  infoTxt = `Pemenang Adu Penalti: ${S.tim[shootoutResult.penWinner].nama} (${pts[0]}-${pts[1]})!`;
  renderHud();
  setTimeout(() => { if (hud) hud.classList.add("hidden"); finish(); }, skipPen ? 250 : 1100);
}

function finish() {
  if (finished) return;
  finished = true;
  shootoutActive = false;
  if ($("#pen-hud")) $("#pen-hud").classList.add("hidden");
  if (typeof endVar === "function") endVar();
  playing = false;
  clearTimeout(timer);
  SHOWN.skor = S.skor.slice(); pendShots = [];
  renderScore();
  setPlayUi();
  const [a, b] = S.skor;
  const pen = shootoutResult ? shootoutResult.penalti : null;
  const penWin = shootoutResult ? shootoutResult.penWinner : null;
  $("#ft-score").textContent = pen
    ? `${S.tim[0].nama} ${a} - ${b} ${S.tim[1].nama} (Pen ${pen[0]} - ${pen[1]})`
    : `${S.tim[0].nama} ${a} - ${b} ${S.tim[1].nama}`;
  $("#ft-text").textContent = pen
    ? (penWin === 0 ? "Menang lewat adu penalti!" : "Kalah di adu penalti.")
    : (a > b ? "Kamu menang!" : a < b ? "Kamu kalah." : "Pertandingan berakhir imbang.");
  addLog({ menit: 90, jenis: "sistem", ti: 0, teks: `Peluit akhir: ${S.tim[0].nama} ${a}-${b} ${S.tim[1].nama}${pen ? ` (Pen ${pen[0]}-${pen[1]})` : ""}.` });
  $("#ft-detail").innerHTML = "";
  setTimeout(() => $("#fulltime").classList.remove("hidden"), 900);
  const oppPlayers = S && S.tim && S.tim[1]
    ? [S.tim[1].main || [], S.tim[1].diganti || [], S.tim[1].keluar || []]
        .flat()
        .map((p) => ({ nama: p.nama, pos: p.pos || p.slot || "CM", gol: p.gol || 0, assist: p.assist || 0 }))
    : [];
  laporSelesai().finally(() => {
    if (EMBED) {
      try {
        parent.postMessage({
          type: "fm-result",
          skor: S.skor.slice(),
          penalti: pen,
          penWinner: penWin,
          home: S.tim[0].nama,
          away: S.tim[1].nama,
          oppPlayers,
        }, "*");
      } catch (e) { /* abaikan */ }
    }
  });
}

/* ====================================================== SETELAH PELUIT AKHIR: SIMPAN & KEMBANGKAN SKUAD */
async function laporSelesai() {
  const st = CH.getStats(0), pemain = {};
  for (const [nama, s] of Object.entries(st)) pemain[nama] = { sen: s.sen, pas: s.pas, ok: s.ok, rebut: s.rebut, jarak: s.jarak };
  // pemain terbaik dari kedua tim: memakai rating yang sama dengan tab Pemain
  let best = null;
  S.tim.forEach((t, ti) => {
    [[t.main, "main"], [t.diganti || [], "keluar"], [t.keluar || [], "merah"]].forEach(([arr, tipe]) => arr.forEach((p) => {
      const r = buildRow(p, tipe, ti);
      if (!best || r.rat > best.rat) best = { nama: p.nama, slot: p.slot, tim: t.nama, rat: r.rat };
    }));
  });
  let html = best ? `<div class="ft-best">⭐ Pemain terbaik: <b>${esc(best.nama)}</b> (${esc(best.slot)}, ${esc(best.tim)}) · rating ${best.rat.toFixed(1)}</div>` : "";
  try {
    const r = await api("/api/selesai", { pemain, is_cup: QP.get("cup") === "1" });
    if (!r.sudah) {
      const fmt = (x) => `${esc(pendek(x.nama))} <b>${x.delta > 0 ? "▲" : "▼"}${Math.abs(x.delta).toFixed(1)}</b>`;
      if (r.naik && r.naik.length) html += `<div class="ft-row up">Berkembang: ${r.naik.map(fmt).join(", ")}</div>`;
      if (r.turun && r.turun.length) html += `<div class="ft-row down">Menurun: ${r.turun.map(fmt).join(", ")}</div>`;
      if (r.cedera && r.cedera.length) html += `<div class="ft-row down">🚑 Cedera: ${r.cedera.map((x) => `${esc(pendek(x.nama))} (absen ${x.sisa} laga)`).join(", ")}</div>`;
      if (r.sembuh && r.sembuh.length) html += `<div class="ft-row up">Sudah sembuh: ${r.sembuh.map((n) => esc(pendek(n))).join(", ")}</div>`;
      if (r.auto_latih && r.auto_latih.dilatih) html += `<div class="ft-row up">⚡ Auto-latih: ${r.auto_latih.dilatih} pemain dilatih (${r.auto_latih.naik || 0} skill naik ★)</div>`;
      html += `<div class="ft-row mut">Hasil, kebugaran, dan perkembangan skuad sudah tersimpan.</div>`;
    }
  } catch (e) { html += `<div class="ft-row mut">Gagal menyimpan: ${esc(e.message)}</div>`; }
  $("#ft-detail").innerHTML = html;
}

/* ====================================================== SKUAD & RIWAYAT */
async function openRiwayat() {
  let d;
  try { d = await (await fetch("/api/riwayat")).json(); } catch (e) { toast("Gagal memuat riwayat."); return; }
  const card = $("#modal-card");
  if (!d.ada) {
    card.innerHTML = `<h3>Skuad &amp; riwayat</h3><p class="mut">Belum ada skuad tersimpan. Skuad dibuat otomatis saat kamu memulai pertandingan pertama, lalu dipakai terus dan berkembang tiap laga.</p><button class="ghost" id="modal-x" style="width:100%">Tutup</button>`;
  } else {
    const t = d.total;
    const chips = d.riwayat.map((r) => `<span class="rs ${r.hasil}" title="${esc(r.lawan)} ${r.skor[0]}-${r.skor[1]}">${r.hasil}</span>`).join("");
    const rows = d.pemain.map((p) => `<tr><td class="nm"><b>${esc(pendek(p.nama))}</b><small>${esc(p.pos)} · ${p.umur} th</small></td>
      <td>${p.cedera > 0 ? "🚑" + p.cedera : p.kondisi + "%"}</td><td>${p.rating.toFixed(1)} <small class="${p.delta > 0 ? "up" : p.delta < 0 ? "down" : ""}">${p.delta > 0 ? "▲" : p.delta < 0 ? "▼" : "·"}${p.delta ? Math.abs(p.delta).toFixed(1) : ""}</small></td>
      <td>${p.laga}</td><td>${p.gol}</td><td>${p.assist}</td><td>${p.laga ? p.rata_kon.toFixed(1) : "·"}</td></tr>`).join("");
    const last = d.riwayat.slice(-5).reverse().map((r) => `<li><span class="rs ${r.hasil}">${r.hasil}</span> ${esc(S && S.tim ? "" : "")}Garuda ${r.skor[0]}-${r.skor[1]} ${esc(r.lawan)}${r.terbaik ? ` <small class="mut">★ ${esc(pendek(r.terbaik.nama))}</small>` : ""}</li>`).join("");
    card.innerHTML = `<h3>${esc(d.nama)}</h3>
      <p class="mut">Main ${t.main} · Menang ${t.menang} · Seri ${t.seri} · Kalah ${t.kalah} · Gol ${t.gol}-${t.kebobolan}</p>
      <div class="rs-row">${chips || '<span class="mut">Belum ada pertandingan.</span>'}</div>
      ${last ? `<ul class="rs-list">${last}</ul>` : ""}
      <div class="tblwrap" style="max-height:42vh;overflow:auto"><table class="pl"><thead><tr><th class="nm">Pemain</th><th>Bugar</th><th>Rating</th><th>Laga</th><th>Gol</th><th>Ast</th><th>Skor/laga</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="mut small-note">Rating naik atau turun dibanding saat skuad dibuat. Pemain muda berkembang lebih cepat, pemain tua menurun pelan, dan penampilan bagus menambah perkembangan.</p>
      <div style="display:flex;gap:8px"><button class="ghost" id="modal-x" style="flex:1">Tutup</button><button class="ghost" id="skuad-baru" style="flex:1">Skuad baru</button></div>`;
  }
  $("#modal").classList.remove("hidden");
  $("#modal-x").onclick = closeModal;
  const nb = $("#skuad-baru");
  if (nb) nb.onclick = async () => {
    if (!confirm("Hapus skuad dan riwayat, lalu mulai dari nol?")) return;
    await api("/api/skuad_baru", {});
    closeModal(); toast("Skuad dihapus. Skuad baru dibuat saat pertandingan berikutnya."); muatInfoSkuad();
  };
}
$("#btn-riwayat").addEventListener("click", openRiwayat);

/* ====================================================== ATUR SUSUNAN */
async function openSusunan() {
  const f = $("#f-tuan").value;
  let d;
  try { d = await (await fetch("/api/susunan?formasi=" + encodeURIComponent(f))).json(); } catch (e) { toast("Gagal memuat skuad."); return; }
  const card = $("#modal-card");
  if (!d.ada) {
    card.innerHTML = `<h3>Atur susunan</h3><p class="mut">Skuad dibuat saat pertandingan pertama dimulai. Mulai satu laga dulu, lalu kembali ke sini untuk mengatur siapa yang bermain.</p><button class="ghost" id="modal-x" style="width:100%">Tutup</button>`;
    $("#modal").classList.remove("hidden"); $("#modal-x").onclick = closeModal; return;
  }
  const pil = d.pilihan.slice();
  const info = Object.fromEntries(d.pemain.map((p) => [p.nama, p]));
  const draw = () => {
    const rata = pil.reduce((s, n, i) => s + info[n].rating[d.slots[i]], 0) / pil.length;
    const bangku = d.pemain.filter((p) => !pil.includes(p.nama)).sort((x, y) => Math.max(...Object.values(y.rating)) - Math.max(...Object.values(x.rating)));
    const rows = d.slots.map((slot, i) => {
      const gk = slot === "GK";
      const opts = d.pemain.filter((p) => (p.pos === "GK") === gk).map((p) =>
        `<option value="${esc(p.nama)}" ${p.nama === pil[i] ? "selected" : ""} ${p.cedera > 0 ? "disabled" : ""}>${p.cedera > 0 ? "🚑 " : ""}${esc(pendek(p.nama))} (${esc(p.pos)}, ${p.umur}) · ${p.rating[slot]} · bugar ${p.kondisi}%${p.cedera > 0 ? " · absen " + p.cedera : ""}${pil.includes(p.nama) && p.nama !== pil[i] ? " ⇄" : ""}</option>`).join("");
      const cur = info[pil[i]], off = cur.pos !== slot;
      return `<div class="sus-row"><span class="slot">${esc(slot)}</span><select data-i="${i}">${opts}</select><span class="sus-r ${off ? "off" : ""}" title="${off ? "Bermain di luar posisi utama" : ""}">${cur.rating[slot]}</span></div>`;
    }).join("");
    card.innerHTML = `<h3>Susunan ${esc(f)}</h3>
      <p class="mut">Rata-rata pemain utama: <b>${rata.toFixed(1)}</b> · ${d.manual ? "susunan pilihanmu" : "dipilih otomatis"}</p>
      <div class="sus-list">${rows}</div>
      <p class="mut small-note"><b>Cadangan:</b> ${bangku.filter((p) => !p.cedera).map((p) => esc(pendek(p.nama)) + " (" + esc(p.pos) + ")").join(", ") || "-"}${bangku.some((p) => p.cedera > 0) ? `<br><b>🚑 Cedera:</b> ${bangku.filter((p) => p.cedera > 0).map((p) => esc(pendek(p.nama)) + " (" + p.cedera + " laga)").join(", ")}` : ""}<br>Angka oranye = bermain di luar posisi utama. Memilih pemain yang sudah ada di slot lain akan menukar keduanya.</p>
      <div style="display:flex;gap:8px"><button class="ghost" id="modal-x" style="flex:1">Batal</button><button class="ghost" id="sus-auto" style="flex:1">Otomatis</button><button class="primary" id="sus-ok" style="flex:1">Simpan</button></div>`;
    card.querySelectorAll("select[data-i]").forEach((sel) => sel.onchange = () => {
      const i = +sel.dataset.i, baru = sel.value, j = pil.indexOf(baru);
      if (j >= 0 && j !== i) pil[j] = pil[i];
      pil[i] = baru;
      draw();
    });
    $("#modal-x").onclick = closeModal;
    $("#sus-ok").onclick = async () => {
      try { await api("/api/susunan", { formasi: f, nama: pil }); closeModal(); toast("Susunan disimpan."); } catch (e) { toast(e.message); }
    };
    $("#sus-auto").onclick = async () => {
      try { await api("/api/susunan", { formasi: f, nama: null }); closeModal(); toast("Susunan kembali otomatis."); } catch (e) { toast(e.message); }
    };
  };
  draw();
  $("#modal").classList.remove("hidden");
}
$("#btn-susunan").addEventListener("click", openSusunan);
$("#ft-skuad").addEventListener("click", openRiwayat);
async function muatInfoSkuad() {
  try {
    const i = await (await fetch("/api/info")).json();
    const sl = $("#r-tuan");
    if (i.skuad && i.skuad.ada) { sl.disabled = true; sl.value = Math.round(i.skuad.rata); $("#o-tuan").textContent = i.skuad.rata + " (skuadmu)"; }
    else { sl.disabled = false; $("#o-tuan").textContent = sl.value; }
  } catch (e) { /* abaikan */ }
}
muatInfoSkuad();
$("#ft-again").addEventListener("click", () => {
  if (EMBED) { try { parent.postMessage({ type: "fm-close" }, "*"); } catch (e) { /* abaikan */ } return; }
  pause();
  $("#match").classList.add("hidden");
  $("#setup").classList.remove("hidden");
});
$("#ft-stat").addEventListener("click", () => {
  $("#fulltime").classList.add("hidden");
  openTab("stat");
});

/* ====================================================== RENDER PANEL */
function renderAll() {
  renderScore();
  renderTacticRoles();
  if (typeof boardOn !== "undefined" && boardOn) renderBoard();
  renderSquad();
  renderStats();
}

function renderScore() {
  const [a, b] = S.tim;
  $("#sb-n0").textContent = a.nama; $("#sb-f0").textContent = `${a.formasi} · ${a.mentalitas}`;
  $("#sb-n1").textContent = b.nama; $("#sb-f1").textContent = `${b.formasi} · ${b.mentalitas}`;
  $("#sb-s0").textContent = SHOWN.skor[0]; $("#sb-s1").textContent = SHOWN.skor[1];
  for (const [i, t] of [[0, a], [1, b]]) { const c = $("#sb-c" + i); c.textContent = t.nama.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase(); }
  $("#sb-min").textContent = S.menit + "'";
  $("#sb-prog").style.width = (S.menit / 90) * 100 + "%";
}

const ICON = { cedera: "🚑", lemparan: "↥", kuning: "🟨", merah: "🟥", gol: "⚽", tembakan: "◎", pelanggaran: "✋", sudut: "⚑", skill: "✦", ganti: "⇄", taktik: "☰", sistem: "•" };
let fxOn = false;
function skillNamaDari(e) {
  for (const t of S.tim) for (const p of t.main.concat(t.bangku || [])) if (p.nama === e.pemain) { const k = (p.skill || []).find((x) => x.id === e.sid); if (k) return k.nama; }
  return e.sid;
}
function addLog(e, quiet) {
  LOG.push(e);
  if (quiet) {                                                       // dilewati/diringkas: hanya catat, tanpa suara & efek
    const li = document.createElement("li");
    li.className = `${e.jenis} t${e.ti}`;
    const ic = e.kartu ? ICON[e.kartu] : ICON[e.jenis] || "•";
    li.innerHTML = `<span class="mn">${e.menit}'</span><span>${ic}</span><span class="tx">${esc(e.teks)}</span>`;
    $("#log").prepend(li);
    const ql = $("#qa-last"); if (ql && e.jenis !== "taktik") ql.textContent = `${e.menit}' — ${e.teks}`;
    return;
  }
  if (e.sid && fxOn && e.pemain) { const nm = skillNamaDari(e); ST.fxSkill(e.pemain, e.sid, e.ti, nm); SFX.play("pass", 1.2); }
  if (/peluit akhir/i.test(e.teks)) SFX.play("whistle3"); else if (/peluit|pelanggaran|offside|kartu/i.test(e.teks) || e.jenis === "kartu") SFX.play("whistle");
  if (e.jenis === "gol") { SFX.play("goal"); ST.crowdCheer(1); }
  else if (e.tipe && e.hasil !== "melenceng") { ST.crowdCheer(0.4); SFX.play("chance"); }
  else if (e.tipe) ST.crowdCheer(0.22);
  const li = document.createElement("li");
  li.className = `${e.jenis} t${e.ti}`;
  const ic = e.kartu ? ICON[e.kartu] : ICON[e.jenis] || "•";
  li.innerHTML = `<span class="mn">${e.menit}'</span><span>${ic}</span><span class="tx">${esc(e.teks)}</span>`;
  $("#log").prepend(li);
  const ql = $("#qa-last"); if (ql && e.jenis !== "taktik") ql.textContent = `${e.menit}' — ${e.teks}`;
}

function stColor(s) { return `hsl(${Math.round(s * 1.15)}, 70%, 48%)`; }

function peranNama(slot) {
  try { return INFO.peran.peran[INFO.peran.posisi[slot].peran].nama; } catch (e) { return ""; }
}

function roleSelect(p, i) {
  const ef = p.peran_efektif || p.peran || (INFO.peran.posisi[p.slot] || {}).peran;
  const opts = Object.entries(INFO.peran.peran).filter(([k, r]) => (r.untuk || []).includes(p.slot));
  if (!opts.length) return `<span class="chip role">${esc(peranNama(p.slot))}</span>`;
  const autoKey = p.peran_auto || ef;
  const autoNm = (INFO.peran.peran[autoKey] || {}).nama || peranNama(p.slot);
  const tip = esc(((INFO.peran.peran[p.peran || autoKey] || {}).ket) || "");
  const inst = p.instruksi || {};
  const tMode = inst.tembak_mode || "normal";
  const gMode = inst.gerak_mode || "normal";
  const instHtml = p.slot !== "GK" ? ` <select class="role-sel" data-inst-t="${i}" title="Instruksi Tembakan/Umpan">` +
    `<option value="normal" ${tMode === "normal" ? "selected" : ""}>Tembak: Normal</option>` +
    `<option value="tembak_kotak" ${tMode === "tembak_kotak" ? "selected" : ""}>🎯 Selalu Tembak di Kotak</option>` +
    `<option value="tembak_bebas" ${tMode === "tembak_bebas" ? "selected" : ""}>🚀 Sering Tembak Jauh</option>` +
    `<option value="umpan_dulu" ${tMode === "umpan_dulu" ? "selected" : ""}>🎁 Utamakan Umpan</option>` +
    `</select> <select class="role-sel" data-inst-g="${i}" title="Instruksi Posisi & Target">` +
    `<option value="normal" ${gMode === "normal" ? "selected" : ""}>Posisi: Normal</option>` +
    `<option value="tetap_belakang" ${gMode === "tetap_belakang" ? "selected" : ""}>🛡 Menetap Bertahan</option>` +
    `<option value="ikut_serang" ${gMode === "ikut_serang" ? "selected" : ""}>⚡ Ikut Menyerang</option>` +
    `<option value="tekan_ketat" ${gMode === "tekan_ketat" ? "selected" : ""}>🔥 Tekan Ketat</option>` +
    `</select>` : "";
  return `<select class="role-sel" data-role="${i}" title="${tip}">` +
    `<option value="">${esc(autoNm)} (Auto)</option>` +
    opts.map(([k, r]) => `<option value="${k}" ${p.peran === k ? "selected" : ""}>${esc(r.nama)}</option>`).join("") + `</select>` + instHtml;
}
$("#squad").addEventListener("change", async (e) => {
  const sel = e.target.closest("select[data-role]");
  if (sel) {
    try {
      const r = await api("/api/peran", { idx: +sel.dataset.role, peran: sel.value });
      r.events.forEach(addLog);
      S = r.state;
      CH.setTeams(S);
      renderAll();
      toast(r.events[0].teks);
    } catch (err) { toast(err.message); renderSquad(); }
    return;
  }
  const iSel = e.target.closest("select[data-inst-t], select[data-inst-g]");
  if (iSel) {
    const idx = +(iSel.dataset.instT ?? iSel.dataset.instG);
    const p = S && S.tim && S.tim[0] && S.tim[0].main[idx];
    const cur = (p && p.instruksi) || {};
    const payload = {
      idx,
      tembak_mode: iSel.dataset.instT != null ? iSel.value : (cur.tembak_mode || "normal"),
      gerak_mode: iSel.dataset.instG != null ? iSel.value : (cur.gerak_mode || "normal"),
      target_utama: !!cur.target_utama,
    };
    try {
      const r = await api("/api/instruksi", payload);
      r.events.forEach(addLog);
      S = r.state;
      CH.setTeams(S);
      renderAll();
      toast(r.events[0] ? r.events[0].teks : "Instruksi diperbarui.");
    } catch (err) { toast(err.message); renderSquad(); }
  }
});

function roleMeta(p) {
  const autoKey = p.peran_auto || (INFO && INFO.peran && INFO.peran.posisi && INFO.peran.posisi[p.slot] ? INFO.peran.posisi[p.slot].peran : "");
  const effKey = p.peran || p.peran_efektif || autoKey;
  const rObj = (INFO && INFO.peran && INFO.peran.peran && INFO.peran.peran[effKey]) || {};
  return {
    autoKey,
    effKey,
    isAuto: !p.peran,
    nama: rObj.nama || peranNama(p.slot) || p.slot,
    ket: rObj.ket || "",
  };
}

function renderTacticRoles() {
  const wrap = $("#tak-roles-wrap");
  if (!wrap || !S || !S.tim || !S.tim[0]) return;
  const chips = S.tim[0].main.map((p, i) => {
    const rm = roleMeta(p);
    const tgt = (p.instruksi && p.instruksi.target_utama) ? "★ " : "";
    return `<button type="button" class="tak-role-chip" data-tak-p="${i}" title="Klik untuk buka profil & atur peran ${esc(p.nama)}">
      <span class="trc-l"><b>${tgt}${esc(lastName(p.nama))}</b><small>${esc(rm.nama)}${rm.isAuto ? " (Auto)" : ""}</small></span>
      <span class="trc-s">${esc(p.slot)}</span>
    </button>`;
  }).join("");
  wrap.innerHTML = `<div class="tak-roles-h"><span>Peran &amp; Profil XI</span><span>Ketuk pemain ✎</span></div>
    <div class="tak-roles-grid">${chips}</div>`;
}
if ($("#tak-roles-wrap")) {
  $("#tak-roles-wrap").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tak-p]");
    if (b) openLivePlayerModal(0, +b.dataset.takP, false);
  });
}

function renderSquad() {
  const t = S.tim[squadTeam];
  const mine = squadTeam === 0;
  const canSub = mine && !finished && t.ganti < t.ganti_maks;
  const row = (p, i, isBench) => {
    const sk = p.skill.map((k) => `<span class="chip">${esc(k.nama)} ★${k.level}</span>`).join("");
    const goal = (p.gol ? `<span class="gl">⚽${p.gol}</span>` : "") + (p.kuning ? `<span class="gl" title="Kartu kuning">🟨</span>` : "") + ((p.instruksi && p.instruksi.target_utama) ? `<span class="gl" title="Target Utama Umpan">★</span>` : "");
    const effRoleKey = p.peran || p.peran_efektif || p.peran_auto;
    const peran = !isBench ? (mine && !finished ? roleSelect(p, i) : `<span class="chip role">${esc(effRoleKey && INFO.peran.peran[effRoleKey] ? INFO.peran.peran[effRoleKey].nama : peranNama(p.slot))}</span>`) : "";
    const profBtn = `<button type="button" class="prof-btn" data-prof="${i}" data-bench="${isBench ? 1 : 0}" title="Buka profil, atribut & peran ${esc(p.nama)}">👤 Profil</button>`;
    const subBtn = !isBench && mine ? `<button data-out="${i}" ${canSub ? "" : "disabled"}>Ganti</button>` : "";
    return `<div class="prow">
      <span class="slot face click" data-prof="${i}" data-bench="${isBench ? 1 : 0}" title="Lihat profil ${esc(p.nama)}">${faceSVG(p.nama, p.negara || "ID", p.umur, { size: 38, kit: kitOf(squadTeam) })}<b>${esc(isBench ? p.pos : p.slot)}</b></span>
      <span class="nm click" data-prof="${i}" data-bench="${isBench ? 1 : 0}" title="Klik untuk profil & edit peran">${esc(p.nama)}<small>${p.umur} th</small></span>
      <span class="rt" title="Rating dasar ${p.rating_dasar}">${p.rating}</span>
      <span class="meta"><span class="stbar" title="Stamina ${p.stamina}%"><i style="width:${p.stamina}%;background:${stColor(p.stamina)}"></i></span>${goal}${peran}${sk}</span>
      <span class="act">${profBtn}${subBtn}</span></div>`;
  };
  $("#squad").innerHTML =
    `<div class="sq-h"><span>${esc(t.nama)} · ${esc(t.formasi)}</span><span>Ganti ${t.ganti}/${t.ganti_maks}</span></div>` +
    t.main.map((p, i) => row(p, i, false)).join("") +
    `<div class="sq-h" style="margin-top:14px"><span>Bangku cadangan</span></div>` +
    t.bangku.map((p, i) => row(p, i, true)).join("") +
    (t.keluar && t.keluar.length ? `<div class="sq-h" style="margin-top:14px"><span>Keluar lapangan (kartu merah / cedera)</span></div>` +
      t.keluar.map((p) => `<div class="prow" style="opacity:.55"><span class="slot">${esc(p.slot)}</span><span class="nm">${esc(p.nama)}<small>${p.cedera ? "🚑" : "🟥"}</small></span></div>`).join("") : "");
}
$("#squad-team").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  squadTeam = +b.dataset.i;
  $$("#squad-team button").forEach((x) => x.classList.toggle("on", x === b));
  renderSquad();
});
$("#squad").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-out]");
  if (b && !b.disabled) { openSub(+b.dataset.out); return; }
  const pr = e.target.closest("[data-prof]");
  if (pr) openLivePlayerModal(squadTeam, +pr.dataset.prof, pr.dataset.bench === "1");
});

function renderStats() {
  if (!$("#tab-map").classList.contains("hidden")) renderMap();
  const [a0, b0] = S.stat;
  // umpan: pakai yang benar-benar dimainkan di animasi (sama dengan tab Pemain); bila belum ada (mis. "lewati"), pakai hitungan mesin
  const pas = (t) => Object.values(CH.getStats(t)).reduce((o, p) => ({ n: o.n + p.pas, ok: o.ok + p.ok }), { n: 0, ok: 0 });
  const pa0 = pas(0), pb0 = pas(1), anim = pa0.n + pb0.n > 0;
  const a = anim ? { ...a0, umpan: pa0.n, umpan_ok: pa0.ok } : a0, b = anim ? { ...b0, umpan: pb0.n, umpan_ok: pb0.ok } : b0;
  const tot = a.kuasa + b.kuasa;
  const pa = tot ? Math.round((a.kuasa / tot) * 100) : 50;
  const cmp = (lbl, x, y, fmt = (v) => v) => {
    const s = x + y;
    const w = s ? (x / s) * 100 : 50;
    return `<div class="st-row"><div class="lbl"><span>${fmt(x)}</span><span>${lbl}</span><span>${fmt(y)}</span></div>
      <div class="cmp"><i style="width:${w}%"></i><i style="width:${100 - w}%"></i></div></div>`;
  };
  const kek = (k, l) => cmp(l, S.tim[0].kekuatan[k], S.tim[1].kekuatan[k]);
  const gol = LOG.filter((e) => e.jenis === "gol");
  const sc = gol.length
    ? gol.map((e) => `<div class="scorer"><span class="m">${e.menit}'</span><span>${e.ti === 0 ? "🔵" : "🟠"} ${esc(e.pemain)}</span></div>`).join("")
    : `<div class="empty">Belum ada gol.</div>`;
  $("#mini-stats").innerHTML = cmp("Penguasaan bola", pa, 100 - pa, (v) => v + "%") + cmp("Tembakan", a.tembakan, b.tembakan) + cmp("Tembakan tepat", a.tepat, b.tepat) + cmp("Tendangan sudut", a.sudut || 0, b.sudut || 0) + cmp("Pelanggaran", a.pelanggaran || 0, b.pelanggaran || 0);
  $("#stats").innerHTML =
    `<div class="lbl" style="display:flex;justify-content:space-between"><b>${esc(S.tim[0].nama)}</b><b>${esc(S.tim[1].nama)}</b></div>` +
    cmp("Penguasaan bola", pa, 100 - pa, (v) => v + "%") +
    cmp("Umpan", a.umpan || 0, b.umpan || 0) +
    cmp("Akurasi umpan", a.umpan ? Math.round((100 * a.umpan_ok) / a.umpan) : 0, b.umpan ? Math.round((100 * b.umpan_ok) / b.umpan) : 0, (v) => v + "%") +
    cmp("Tembakan", a.tembakan, b.tembakan) +
    cmp("Tembakan tepat", a.tepat, b.tepat) +
    cmp("Tendangan sudut", a.sudut || 0, b.sudut || 0) +
    cmp("Lemparan ke dalam", a.lemparan || 0, b.lemparan || 0) +
    cmp("Pelanggaran", a.pelanggaran || 0, b.pelanggaran || 0) +
    cmp("Offside", CH && CH.stat && CH.stat.offsideTeam ? CH.stat.offsideTeam[0] : 0, CH && CH.stat && CH.stat.offsideTeam ? CH.stat.offsideTeam[1] : 0) +
    cmp("Kartu kuning", a.kuning || 0, b.kuning || 0) +
    cmp("Kartu merah", a.merah || 0, b.merah || 0) +
    `<div class="st-h">Kekuatan lini saat ini (sudah termasuk stamina)</div>` +
    kek("att", "Serang") + kek("mid", "Tengah") + kek("def", "Bertahan") +
    `<div class="st-h">Pencetak gol</div>` + sc;
}

/* ====================================================== STATISTIK PEMAIN */
function pendek(n) { const w = n.split(" "); return w.length > 1 ? w[0][0] + ". " + w.slice(1).join(" ") : n; }
function kontribusi(r) {
  return r.gol * 5 + r.assist * 3 + r.tepat * 0.8 + (r.tembak - r.tepat) * 0.2 + r.ok * 0.08 - (r.pas - r.ok) * 0.03 + r.rebut * 0.7;
}
const LINI = { GK: "gk", CB: "def", LB: "def", RB: "def", LWB: "def", RWB: "def", SW: "def", CDM: "mid", CM: "mid", CAM: "mid", LM: "mid", RM: "mid", LW: "att", RW: "att", CF: "att", ST: "att", "False Nine": "att" };
/* Baris statistik satu pemain; tembakan yang belum terlihat di lapangan belum dihitung (supaya sama dengan papan skor). */
function buildRow(p, tipe, ti) {
  const st = CH.getStats(ti)[p.nama] || { sen: 0, pas: 0, ok: 0, rebut: 0, jarak: 0, lost: 0 };
  const r = { p, tipe, gol: p.gol, assist: p.assist, tembak: p.tembak || 0, tepat: p.tepat || 0, blok: p.blok || 0, save: p.save || 0,
    sen: st.sen, pas: st.pas, ok: st.ok, rebut: st.rebut, lost: st.lost || 0, jarak: st.jarak / 1000, ti };
  for (const e of pendShots) {
    if (e.ti === ti && e.pemain === p.nama) {
      r.tembak--; if (e.hasil === "gol" || e.hasil === "selamat" || e.hasil === "anulir") r.tepat--;
      if (e.hasil === "gol") r.gol--;
    }
    if (e.ti === ti && e.hasil === "gol" && e.assist === p.nama) r.assist--;
    if (e.ti !== ti && e.hasil === "blok" && e.pemblok === p.nama) r.blok--;
    if (e.ti !== ti && e.hasil === "selamat" && e.kiper === p.nama) r.save--;
  }
  r.gol = Math.max(0, r.gol); r.assist = Math.max(0, r.assist); r.tembak = Math.max(0, r.tembak); r.tepat = Math.max(0, r.tepat);
  r.kon = kontribusi(r); r.rat = ratingOf(r);
  return r;
}
/* Rating 3.0–10: mulai 6.0, tiap posisi punya penambah & pengurang berbeda (mirip FotMob/SofaScore). */
function ratingOf(r) {
  const lini = LINI[r.p.slot] || "mid";
  const gagal = Math.max(0, r.pas - r.ok), meleset = Math.max(0, r.tembak - r.tepat), tepatBukanGol = Math.max(0, r.tepat - r.gol);
  const kebobolan = r.ti == null ? 0 : SHOWN.skor[1 - r.ti], cs = kebobolan === 0 ? Math.min(0.5, (S ? S.menit : 0) / 90 * 0.5) : 0;
  let v = 6.0 + r.assist * 0.7;
  if (lini === "gk") v += r.gol * 1.0 + r.save * 0.40 + r.ok * 0.012 - gagal * 0.04 - kebobolan * 0.30 + cs + r.rebut * 0.1;
  else if (lini === "def") v += r.gol * 1.0 + r.rebut * 0.30 + r.blok * 0.28 + r.ok * 0.012 - gagal * 0.07 - r.lost * 0.10 + tepatBukanGol * 0.12 - meleset * 0.02 - kebobolan * 0.15 + cs;
  else if (lini === "mid") v += r.gol * 0.9 + r.ok * 0.025 - gagal * 0.08 + r.rebut * 0.18 + r.blok * 0.10 - r.lost * 0.09 + tepatBukanGol * 0.18 - meleset * 0.06 - kebobolan * 0.04;
  else v += r.gol * 0.9 + tepatBukanGol * 0.30 - meleset * 0.12 + r.ok * 0.012 - gagal * 0.04 + r.rebut * 0.12 - r.lost * 0.06;
  if (r.p.kuning) v -= 0.15 * r.p.kuning;
  if (r.tipe === "merah") v -= 1.2;
  return Math.max(3, Math.min(10, v));
}
const ratHist = {};                                   // riwayat rating untuk panah naik/turun
function ratTrend(nama, menit, rat) {
  const h = ratHist[nama] || (ratHist[nama] = []);
  if (!h.length || h[h.length - 1][0] !== menit) h.push([menit, rat]);
  if (h.length > 60) h.shift();
  const old = h.find((x) => x[0] >= menit - 8) || h[0];
  const d = rat - old[1];
  return d > 0.15 ? "▲" : d < -0.15 ? "▼" : "";
}
const ratClass = (v) => (v >= 7.5 ? "r-hi" : v >= 6.5 ? "r-ok" : v >= 5.5 ? "r-mid" : "r-lo");
let plTeam = 0, plSort = "rtg", lastPl = 0;
const KOLOM = [
  ["gol", "Gol", (r) => r.gol], ["ast", "Ast", (r) => r.assist], ["tbk", "Tbk", (r) => r.tepat * 100 + r.tembak],
  ["sen", "Sntuh", (r) => r.sen], ["ump", "Umpan", (r) => r.ok], ["rbt", "Rebut", (r) => r.rebut], ["hlg", "Hilang", (r) => r.lost], ["blk", "Blok/Sv", (r) => r.blok + r.save],
  ["jrk", "Km", (r) => r.jarak], ["kon", "Skor", (r) => r.kon],
];
const RTG = ["rtg", "Rtg", (r) => r.rat];
function renderPlayers() {
  if (!CH || !S) return;
  const t = S.tim[plTeam], st = CH.getStats(plTeam);
  const rows = [...t.main.map((p) => [p, "main"]), ...(t.diganti || []).map((p) => [p, "keluar"]), ...(t.keluar || []).map((p) => [p, "merah"]),
    ...t.bangku.filter((p) => st[p.nama]).map((p) => [p, "bangku"])].map(([p, tipe]) => {
    const r = buildRow(p, tipe, plTeam);
    r.arah = ratTrend(p.nama, S.menit, r.rat);
    return r;
  });
  const get = [RTG, ...KOLOM].find((k) => k[0] === plSort)[2];
  rows.sort((x, y) => get(y) - get(x));
  const best = rows.filter((r) => r.tipe === "main").sort((x, y) => y.rat - x.rat)[0];
  const top = new Set(rows.slice().sort((x, y) => y.kon - x.kon).slice(0, 3).filter((r) => r.kon > 0.5).map((r) => r.p.nama));
  const maxK = Math.max(1, ...rows.map((r) => r.kon));
  const head = [RTG, ...KOLOM].map(([k, n]) => `<th data-k="${k}" class="${k === plSort ? "on" : ""}">${n}</th>`).join("");
  const body = rows.map((r) => {
    const tag = r.tipe === "keluar" ? (r.p.cedera ? " 🚑" : " ↩") : r.tipe === "merah" ? (r.p.cedera ? " 🚑" : " 🟥") : r.tipe === "bangku" ? " ↪" : "";
    const pct = r.pas ? Math.round((r.ok / r.pas) * 100) : 0;
    const isBench = r.tipe === "bangku";
    const plIdx = r.tipe === "main" ? t.main.indexOf(r.p) : isBench ? t.bangku.indexOf(r.p) : -1;
    return `<tr class="${r.tipe !== "main" ? "dim" : ""} ${plIdx >= 0 ? "click" : ""}" ${plIdx >= 0 ? `data-pl-idx="${plIdx}" data-pl-bench="${isBench ? 1 : 0}"` : ""}><td class="nm"><span class="pf">${faceSVG(r.p.nama, r.p.negara || "ID", r.p.umur, { size: 26, kit: kitOf(plTeam) })}</span><span class="pn"><b>${top.has(r.p.nama) ? "★ " : ""}${esc(pendek(r.p.nama))}</b><small>${esc(r.p.slot)}${tag}</small></span></td>
      <td><span class="rt ${ratClass(r.rat)}">${r.rat.toFixed(1)}</span><small class="ar ${r.arah === "▲" ? "up" : "dn"}">${r.arah}</small></td>
      <td>${r.gol || "·"}</td><td>${r.assist || "·"}</td><td>${r.tepat}/${r.tembak}</td><td>${r.sen}</td>
      <td>${r.ok}/${r.pas}${r.pas ? `<small> ${pct}%</small>` : ""}</td><td>${r.rebut}</td><td>${r.lost || "·"}</td><td>${r.blok + r.save || "·"}</td><td>${r.jarak.toFixed(1)}</td>
      <td class="kon"><i style="width:${(Math.max(r.kon, 0) / maxK) * 100}%"></i><span>${r.kon.toFixed(1)}</span></td></tr>`;
  }).join("");
  const oldWrap = $("#players .tblwrap"), keepX = oldWrap ? oldWrap.scrollLeft : 0, keepY = oldWrap ? oldWrap.scrollTop : 0;
  $("#players").innerHTML = `${best ? `<div class="mvp">Terbaik sekarang: <b>${esc(pendek(best.p.nama))}</b> <span class="rt ${ratClass(best.rat)}">${best.rat.toFixed(1)}</span></div>` : ""}<div class="tblwrap"><table class="pl"><thead><tr><th class="nm">Pemain</th>${head}</tr></thead><tbody>${body}</tbody></table></div>
    <p class="mut small-note">Klik judul kolom untuk mengurutkan. Klik baris pemain untuk membuka profil, atribut, dan atur perannya. ★ = tiga pemain paling berkontribusi. Klik pemain di lapangan untuk melihat kartunya.</p>`;
  const nw = $("#players .tblwrap"); if (nw) { nw.scrollLeft = keepX; nw.scrollTop = keepY; }
}
$("#players").addEventListener("click", (e) => {
  const th = e.target.closest("th[data-k]");
  if (th) { plSort = th.dataset.k; renderPlayers(); return; }
  const tr = e.target.closest("tr[data-pl-idx]");
  if (tr) openLivePlayerModal(plTeam, +tr.dataset.plIdx, tr.dataset.plBench === "1");
});
$("#pl-team").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  plTeam = +b.dataset.i;
  $$("#pl-team button").forEach((x) => x.classList.toggle("on", x === b));
  renderPlayers();
});

function openTab(name) {
  $("#detail").classList.remove("hidden");
  $$("#tabs button").forEach((x) => x.classList.toggle("on", x.dataset.t === name));
  for (const t of ["log", "squad", "stat", "pl", "map"]) $("#tab-" + t).classList.toggle("hidden", t !== name);
  if (name === "pl") renderPlayers();
  if (name === "map") renderMap();
  if (name === "squad") openBoard(); else closeBoard();
}
$("#tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (b) openTab(b.dataset.t);
});

/* ====================================================== GANTI PEMAIN */
function openSub(idx) {
  pause();
  const t = S.tim[0];
  const p = t.main[idx];
  const items = t.bangku.map((b, i) => {
    const r = b.ratings[p.slot];
    const diff = Math.round((r - p.rating) * 10) / 10;
    const bad = (p.slot === "GK") !== (b.pos === "GK");
    const sk = b.skill.map((k) => `${esc(k.nama)} ★${k.level}`).join(", ") || "tanpa skill";
    return `<button class="bench" data-in="${i}" ${bad ? "disabled" : ""}>
      <b>${esc(b.pos)}</b><span>${esc(b.nama)} <small class="mut">${b.umur} th</small></span>
      <span>${r} <small class="${diff >= 0 ? "up" : "dn"}">(${diff >= 0 ? "+" : ""}${diff})</small></span>
      <span class="d">Rating di posisi ${esc(p.slot)} · stamina ${b.stamina}% · ${sk}</span></button>`;
  }).join("");
  $("#modal-card").innerHTML =
    `<h3>Ganti ${esc(p.nama)}</h3>
     <p class="sub">${esc(p.slot)} · rating sekarang ${p.rating} · stamina ${p.stamina}% · pergantian ${t.ganti}/${t.ganti_maks}</p>
     ${items}<button class="ghost" id="modal-x" style="width:100%">Batal</button>`;
  $("#modal").classList.remove("hidden");
  $("#modal-x").onclick = closeModal;
  $("#modal-card").onclick = async (e) => {
    const b = e.target.closest("button[data-in]");
    if (!b || b.disabled) return;
    try {
      const r = await api("/api/ganti", { keluar: idx, masuk: +b.dataset.in });
      r.events.forEach(addLog);
      S = r.state;
      CH.setTeams(S);
      renderAll();
      closeModal();
    } catch (err) {
      toast(err.message);
    }
  };
}
function closeModal() {
  $("#modal").classList.add("hidden");
  if ($("#modal-card")) $("#modal-card").className = "modal-card";
}
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") closeModal(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

/* ====================================================== LAPANGAN 2D (Canvas) */
const cv = $("#pitch");
const ctx = cv.getContext("2d");
let glow = { name: "", until: 0 };
let vert = false;                                       // lapangan selalu mendatar (kamera miring)

function resizeCanvas() { ST.resize(cv); }
window.addEventListener("resize", resizeCanvas);

let lastT = 0;
function frame(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000 || 0);
  lastT = t;
  if (CH && ST.cw) {
    if ((playing || shootoutActive) && !finished && !varActive && !ST.replay) CH.advance(dt * (shootoutActive ? Math.min(2, speed) : speed));     // 1 menit game = 2 detik, jadi kecepatan 1x = waktu nyata
    if (t - lastPl > 1000 && !$("#tab-pl").classList.contains("hidden")) { lastPl = t; renderPlayers(); }
    ST.frame(t, dt, CH);
    if (varActive) drawVar(t);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

let flashT = null;
function flash(e) {
  const f = $("#flash");
  f.textContent = `⚽ GOL! ${e.pemain} (${e.menit}')`;
  f.classList.add("show");
  glow = { name: e.pemain, until: performance.now() + 2400 };
  clearTimeout(flashT);
  flashT = setTimeout(() => f.classList.remove("show"), 2400);
}

const QP = new URLSearchParams(location.search);
const EMBED = QP.get("auto") === "1";        // dibuka di dalam hub (iframe): langsung mulai, tanpa layar setup
if (EMBED) { document.documentElement.classList.add("embed"); $("#ft-again").textContent = "Kembali ke hub"; }
initSetup().then(() => {
  if (!EMBED || !INFO) return;
  const set = (id, v) => { const el = $("#" + id); if (el && v != null) el.value = v; };
  if (INFO.formasi.includes(QP.get("f"))) set("f-tuan", QP.get("f"));
  if (INFO.mentalitas.includes(QP.get("m"))) set("m-tuan", QP.get("m"));
  set("f-tamu", QP.get("fo")); set("m-tamu", QP.get("mo"));
  if (QP.get("rt")) { set("r-tamu", QP.get("rt")); }
  if (QP.get("seed")) set("seed", QP.get("seed"));
  $("#btn-mulai").click();
});


/* Kartu pemain: klik titik di lapangan untuk melihat rating, profil & atur perannya. */
(function () {
  const card = document.createElement("div");
  card.id = "pcard"; card.className = "pcard hidden"; cv.parentElement.appendChild(card);
  cv.addEventListener("click", (e) => {
    if (!CH || !S) return;
    if (ST.skipReplay()) return;
    const r = cv.getBoundingClientRect(), best = ST.pick(e.clientX - r.left, e.clientY - r.top);
    if (!best) { card.classList.add("hidden"); return; }
    const tm = S.tim[best.t], mainIdx = tm.main.findIndex((q) => q.nama === best.name), benchIdx = mainIdx < 0 ? tm.bangku.findIndex((q) => q.nama === best.name) : -1;
    const pl = mainIdx >= 0 ? tm.main[mainIdx] : benchIdx >= 0 ? tm.bangku[benchIdx] : null;
    const row = buildRow(pl || { nama: best.name, slot: best.slot, kuning: 0 }, "main", best.t);
    const rat = row.rat;
    const rm = pl ? roleMeta(pl) : { nama: "" };
    const badges = [best.isTarget ? "★ Target Utama" : "", best.aura ? "⚡ Stamina Super Aktif" : ""].filter(Boolean).join(" · ");
    card.innerHTML = `<b>${esc(best.name)}</b> <small>${esc(best.slot)}${rm.nama ? " (" + esc(rm.nama) + ")" : ""} · ${esc(tm.nama)}</small>
      <div><span class="rt ${ratClass(rat)}">${rat.toFixed(1)}</span> <small>stamina ${Math.round(best.stamina)}%</small>${badges ? `<br><small style="color:#facc15">${esc(badges)}</small>` : ""}</div>
      <small>Gol ${row.gol} · Ast ${row.assist} · Tembakan ${row.tepat}/${row.tembak}<br>Umpan ${row.ok}/${row.pas} · Rebut ${row.rebut} · Hilang ${row.lost} · ${row.jarak.toFixed(1)} km</small>` +
      (pl ? `<button type="button" class="pcard-btn" data-pc-t="${best.t}" data-pc-i="${mainIdx >= 0 ? mainIdx : benchIdx}" data-pc-b="${mainIdx < 0 ? 1 : 0}">${best.t === 0 && mainIdx >= 0 ? "⚙ Profil &amp; Edit Peran" : "👤 Buka Profil Pemain"}</button>` : "");
    card.classList.remove("hidden");
  });
  card.addEventListener("click", (e) => {
    const b = e.target.closest(".pcard-btn");
    if (!b) return;
    e.stopPropagation();
    card.classList.add("hidden");
    openLivePlayerModal(+b.dataset.pcT, +b.dataset.pcI, b.dataset.pcB === "1");
  });
})();

const STAT_LABEL = {
  kecepatan: "Kecepatan", stamina: "Stamina", kekuatan: "Kekuatan", lompatan: "Lompatan",
  dribel: "Dribel", umpan: "Umpan", tendangan: "Tendangan", kontrol_bola: "Kontrol Bola",
  sundulan: "Sundulan", bertahan: "Bertahan", visi: "Visi", penempatan: "Penempatan",
  ketenangan: "Ketenangan", refleks: "Refleks", penjaga_gawang: "Penjaga Gawang",
};

function openLivePlayerModal(ti, idx, isBench) {
  if (!S || !S.tim || !S.tim[ti]) return;
  if (playing) pause();
  const t = S.tim[ti];
  const p = isBench ? t.bangku[idx] : t.main[idx];
  if (!p) return;
  const mine = ti === 0;
  const editable = mine && !isBench && !finished;
  const canSub = mine && !isBench && !finished && t.ganti < t.ganti_maks;
  const row = buildRow(p, isBench ? "bangku" : "main", ti);
  const slot = isBench ? p.pos : p.slot;
  const rm = roleMeta(p);
  const opts = INFO && INFO.peran && INFO.peran.peran
    ? Object.entries(INFO.peran.peran).filter(([, r]) => (r.untuk || []).includes(slot))
    : [];
  const inst = p.instruksi || {};
  const tMode = inst.tembak_mode || "normal";
  const gMode = inst.gerak_mode || "normal";
  const statEntries = Object.entries(p.stat || {}).sort((a, b) => b[1] - a[1]);
  const pct = row.pas ? Math.round((row.ok / row.pas) * 100) : 0;

  const badgeHtml = [
    `<span class="chip role">${esc(slot)} · ${esc(t.nama)}</span>`,
    p.stamina_super_aktif ? `<span class="chip">⚡ Stamina Super Aktif</span>` : "",
    p.relentless_aktif ? `<span class="chip">🔄 Relentless</span>` : "",
    inst.target_utama ? `<span class="chip">★ Target Utama</span>` : "",
    p.kuning ? `<span class="chip">🟨 Kartu Kuning</span>` : "",
  ].filter(Boolean).join("");

  const roleSection = editable ? `
    <div class="lp-section">
      <div class="lp-sec-h">⚙ Pengaturan Peran &amp; Instruksi Pemain</div>
      <label style="margin-top:0">Peran di Posisi ${esc(slot)}
        <select id="lp-role">
          <option value="">Otomatis (${esc((INFO.peran.peran[rm.autoKey] || {}).nama || rm.nama)})</option>
          ${opts.map(([k, r]) => `<option value="${esc(k)}" ${p.peran === k ? "selected" : ""}>${esc(r.nama)}</option>`).join("")}
        </select>
      </label>
      <div id="lp-role-desc" class="lp-role-desc">${esc(rm.ket || "Mengikuti peran otomatis berdasarkan atribut terbaik pemain.")}</div>
      ${slot !== "GK" ? `
      <div class="lp-inst-grid">
        <label>Tembak / Oper
          <select id="lp-tembak">
            <option value="normal" ${tMode === "normal" ? "selected" : ""}>Normal</option>
            <option value="tembak_kotak" ${tMode === "tembak_kotak" ? "selected" : ""}>🎯 Selalu Tembak di Kotak</option>
            <option value="tembak_bebas" ${tMode === "tembak_bebas" ? "selected" : ""}>🚀 Sering Tembak Jauh</option>
            <option value="umpan_dulu" ${tMode === "umpan_dulu" ? "selected" : ""}>🎁 Utamakan Umpan</option>
          </select>
        </label>
        <label>Pergerakan
          <select id="lp-gerak">
            <option value="normal" ${gMode === "normal" ? "selected" : ""}>Normal</option>
            <option value="tetap_belakang" ${gMode === "tetap_belakang" ? "selected" : ""}>🛡 Menetap Bertahan</option>
            <option value="ikut_serang" ${gMode === "ikut_serang" ? "selected" : ""}>⚡ Ikut Menyerang</option>
            <option value="tekan_ketat" ${gMode === "tekan_ketat" ? "selected" : ""}>🔥 Tekan Ketat</option>
          </select>
        </label>
      </div>
      <label class="lp-chk"><input type="checkbox" id="lp-target" ${inst.target_utama ? "checked" : ""}> ★ Jadikan Target Utama Umpan Tim</label>` : ""}
    </div>` : `
    <div class="lp-section">
      <div class="lp-sec-h">Peran Saat Ini</div>
      <div style="font-size:13px;font-weight:700">${esc(rm.nama)}${rm.isAuto ? " (Otomatis)" : ""}</div>
      ${rm.ket ? `<div class="lp-role-desc">${esc(rm.ket)}</div>` : ""}
    </div>`;

  const skillsHtml = (p.skill && p.skill.length)
    ? p.skill.map((k) => `<div class="lp-skill-item"><div><b>${esc(k.nama)}</b><span>${"★".repeat(k.level)}</span></div>${k.desk ? `<small>${esc(k.desk)}</small>` : ""}</div>`).join("")
    : `<div class="mut" style="font-size:12px">Tidak ada skill khusus aktif.</div>`;

  const attrsHtml = statEntries.length
    ? `<div class="lp-attr-grid">${statEntries.map(([k, val]) => {
        const v20 = Math.max(1, Math.round(val / 5));
        const cls = v20 >= 17 ? "hi" : v20 >= 14 ? "ok" : "";
        return `<div class="lp-attr"><span>${esc(STAT_LABEL[k] || k)}</span><b class="${cls}">${v20}</b></div>`;
      }).join("")}</div>`
    : `<div class="mut" style="font-size:12px">Statistik atribut detail hanya tersedia dari data skuad lengkap.</div>`;

  const card = $("#modal-card");
  card.className = "modal-card wide";
  card.innerHTML = `
    <div class="lp-head">
      ${faceSVG(p.nama, p.negara || "ID", p.umur, { size: 62, kit: kitOf(ti) })}
      <div class="lp-title">
        <h3>${esc(p.nama)}</h3>
        <div class="lp-sub">${p.umur} th · Pos Asli ${esc(p.pos)} · ${isBench ? "Cadangan" : "Slot " + esc(p.slot)} · Rtg Dasar ${p.rating_dasar}</div>
        <div class="lp-badges">${badgeHtml}</div>
      </div>
      <div class="lp-rtbox">
        <span class="rt ${ratClass(row.rat)}">${row.rat.toFixed(1)}</span>
        <div class="lp-stam">Stamina <b style="color:${stColor(p.stamina)}">${p.stamina}%</b></div>
      </div>
    </div>
    <div class="lp-match-stats">
      <div class="lp-ms"><span>Gol / Ast</span><b>${row.gol} / ${row.assist}</b></div>
      <div class="lp-ms"><span>Tembakan</span><b>${row.tepat}/${row.tembak}</b></div>
      <div class="lp-ms"><span>Umpan</span><b>${row.ok}/${row.pas}${row.pas ? ` (${pct}%)` : ""}</b></div>
      <div class="lp-ms"><span>Rebut / ${slot === "GK" ? "Save" : "Blok"}</span><b>${row.rebut} / ${slot === "GK" ? row.save : row.blok}</b></div>
    </div>
    ${roleSection}
    <div class="lp-section">
      <div class="lp-sec-h">✦ Skill Khusus</div>
      <div class="lp-skill-list">${skillsHtml}</div>
    </div>
    <div class="lp-section">
      <div class="lp-sec-h">📊 Atribut Pemain (1–20)</div>
      ${attrsHtml}
    </div>
    <div class="lp-btns">
      ${canSub ? `<button type="button" id="lp-sub" class="primary" style="flex:1">⇄ Ganti Pemain</button>` : ""}
      <button type="button" id="modal-x" class="ghost" style="flex:1">Tutup</button>
    </div>`;

  $("#modal").classList.remove("hidden");
  $("#modal-x").onclick = closeModal;
  if ($("#lp-sub")) {
    $("#lp-sub").onclick = () => { closeModal(); openSub(idx); };
  }
  if (editable) {
    const syncDesc = (key) => {
      const k = key || rm.autoKey;
      const rObj = INFO && INFO.peran && INFO.peran.peran && INFO.peran.peran[k];
      if ($("#lp-role-desc")) $("#lp-role-desc").textContent = (rObj && rObj.ket) || "Mengikuti peran otomatis berdasarkan atribut terbaik pemain.";
    };
    $("#lp-role").onchange = async (e) => {
      const val = e.target.value;
      syncDesc(val);
      try {
        const r = await api("/api/peran", { idx, peran: val });
        r.events.forEach(addLog);
        S = r.state; CH.setTeams(S); renderAll();
        toast(r.events[0] ? r.events[0].teks : "Peran pemain diperbarui.");
      } catch (err) { toast(err.message); }
    };
    const saveInst = async () => {
      const payload = {
        idx,
        tembak_mode: $("#lp-tembak") ? $("#lp-tembak").value : "normal",
        gerak_mode: $("#lp-gerak") ? $("#lp-gerak").value : "normal",
        target_utama: $("#lp-target") ? $("#lp-target").checked : false,
      };
      try {
        const r = await api("/api/instruksi", payload);
        r.events.forEach(addLog);
        S = r.state; CH.setTeams(S);
        if ($("#tg-live")) $("#tg-live").value = S.tim[0].target_pemain || "";
        renderAll();
        toast(r.events[0] ? r.events[0].teks : "Instruksi pemain diperbarui.");
      } catch (err) { toast(err.message); }
    };
    if ($("#lp-tembak")) $("#lp-tembak").onchange = saveInst;
    if ($("#lp-gerak")) $("#lp-gerak").onchange = saveInst;
    if ($("#lp-target")) $("#lp-target").onchange = saveInst;
  }
}


/* ===== VAR: zoom ke dua pemain asli dengan kamera samping siaran <-> sorot atas + garis offside ===== */
let varActive = false, varData = null, varT0 = 0, varCamMode = "auto";
const VAR_DUR = 5400;
const VAR_CAM_CYCLE = ["auto", "side", "top"];
const VAR_CAM_LBL = { auto: "🎥 Samping → Atas", side: "🎥 Kamera Samping", top: "🎥 Zoom Atas" };
function updateVarCamBtn() {
  const b = $("#var-cam-btn");
  if (b) b.textContent = VAR_CAM_LBL[varCamMode] || VAR_CAM_LBL.auto;
}
if ($("#var-cam-btn")) {
  $("#var-cam-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    const nextIdx = (VAR_CAM_CYCLE.indexOf(varCamMode) + 1) % VAR_CAM_CYCLE.length;
    varCamMode = VAR_CAM_CYCLE[nextIdx];
    updateVarCamBtn();
    if (varActive) drawVar(performance.now());
  });
}
function startVar(v) {
  const el = $("#var");
  if (!el) return;
  varData = v; varT0 = performance.now(); varActive = true;
  $("#var-title").textContent = v.kind === "goal" ? "VAR · Memeriksa garis offside" : "VAR · Pemeriksaan offside";
  $("#var-res").textContent = ""; $("#var-res").className = "var-res";
  updateVarCamBtn();
  el.classList.remove("hidden");
}
function endVar() { varActive = false; if (CH) CH.varEnded = true; const el = $("#var"); if (el) el.classList.add("hidden"); }
document.addEventListener("click", (e) => {
  if (varActive && e.target.closest && e.target.closest("#var") && !e.target.closest("#var-cam-btn")) endVar();
});

function drawVar(now) {
  const v = varData, c = $("#var-cv"), g = c.getContext("2d"), el = now - varT0;
  if (el > VAR_DUR) { endVar(); return; }
  if (v.verdict === "foul") {                                     // dianulir karena pelanggaran sebelum gol: tanpa garis offside
    g.fillStyle = "#12263f"; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#cfe0ff"; g.font = "600 20px system-ui"; g.textAlign = "center";
    g.fillText("Meninjau ulang proses terjadinya gol...", c.width / 2, c.height / 2 + 4);
    const r = $("#var-res");
    if (el > 2600 && !r.textContent) { r.textContent = "GOL DIANULIR"; r.className = "var-res bad"; }
    return;
  }
  if (typeof ST !== "undefined" && typeof ST.drawVarScene === "function") {
    ST.drawVarScene(c, g, v, el, varCamMode);
  }
  const res = $("#var-res");
  if (el > 2550 && !res.textContent) {
    const isOff = v.verdict === "offside";
    res.textContent = isOff ? "OFFSIDE · GOL DIANULIR" : (v.kind === "goal" ? "ONSIDE · GOL SAH" : "TIDAK OFFSIDE");
    res.className = "var-res " + (isOff ? "bad" : "good");
  }
}


/* ====================================================== PAPAN SUSUNAN + BANGKU (geser untuk ganti) */
var boardOn = false;
let dragState = null, selBench = -1;
const lastName = (n) => { const w = String(n).trim().split(/\s+/); return w.length > 1 ? w[w.length - 1] : w[0]; };
function kitOf(ti) { return ti === 0 ? "#2563eb" : "#ea580c"; }
function openBoard() {
  if (!S) return;
  boardOn = true; pause();
  $("#board").classList.remove("hidden");
  $("#benchbar").classList.remove("hidden");
  renderBoard();
}
function closeBoard() {
  boardOn = false; selBench = -1;
  $("#board").classList.add("hidden");
  $("#benchbar").classList.add("hidden");
}
function anchorOf(ti, p, i) {
  const a = CH && CH.P[ti].find((q) => q.name === p.nama);
  return a && a.anchor ? a.anchor : { d: p.slot === "GK" ? 0.04 : 0.5, l: 0.1 + 0.8 * (i % 5) / 4 };
}
function renderBoard() {
  if (!S) return;
  const ti = squadTeam, t = S.tim[ti], mine = ti === 0;
  const vertical = window.innerWidth <= 560;
  const canSub = mine && !finished && t.ganti < t.ganti_maks;
  const SL = { GK: [0.06, 0.5], CB: [0.22, 0.5], LB: [0.34, 0.08], RB: [0.34, 0.92], LWB: [0.42, 0.08], RWB: [0.42, 0.92], SW: [0.14, 0.5], CDM: [0.42, 0.5], CM: [0.55, 0.5], LM: [0.58, 0.1], RM: [0.58, 0.9],
    CAM: [0.68, 0.5], LW: [0.8, 0.12], RW: [0.8, 0.88], CF: [0.86, 0.5], ST: [0.88, 0.5], "False Nine": [0.76, 0.5] };
  const cnt = {}, seen = {};
  t.main.forEach((p) => (cnt[p.slot] = (cnt[p.slot] || 0) + 1));
  const ans = t.main.map((p, i) => {
    const s = SL[p.slot];
    if (!s) { const a0 = anchorOf(ti, p, i); return { d: 0.12 + a0.d * 0.9, l: a0.l }; }
    const n = cnt[p.slot], k = (seen[p.slot] = (seen[p.slot] || 0) + 1) - 1;
    const l = n > 1 && s[1] === 0.5 ? (n === 2 ? [0.33, 0.67][k] : (k + 1) / (n + 1)) : s[1];
    return { d: s[0], l };
  });
  const pl = t.main.map((p, i) => {
    const an = ans[i];
    const d = 6 + an.d * 88, l = 17 + an.l * 70;
    const pos = vertical ? `left:${l}%;top:${100 - d}%` : `left:${d}%;top:${l}%`;
    const low = p.stamina < 45 ? "low" : "";
    const rm = roleMeta(p);
    const tgt = (p.instruksi && p.instruksi.target_utama) ? `<span class="bp-tgt" title="Target Utama Umpan">★</span>` : "";
    return `<div class="bp ${low}" data-i="${i}" style="${pos}" title="Klik untuk buka profil &amp; atur peran ${esc(p.nama)} (${esc(rm.nama)})">
      <div class="bp-face">${faceSVG(p.nama, p.negara || "ID", p.umur, { size: 48, kit: kitOf(ti) })}<span class="bp-pos">${esc(p.slot)}</span><span class="bp-rt">${p.rating}</span>${tgt}</div>
      <div class="bp-nm">${esc(lastName(p.nama))}</div>
      <div class="bp-role">${esc(rm.nama)}</div>
      <div class="bp-st"><i style="width:${p.stamina}%;background:${stColor(p.stamina)}"></i></div></div>`;
  }).join("");
  $("#board").className = "board" + (vertical ? " vert" : "") + (dragState || selBench >= 0 ? " dragging" : "");
  $("#board").innerHTML = `<div class="b-lines"></div>
    <div class="b-top"><div class="seg small" id="board-team"><button data-i="0" class="${ti === 0 ? "on" : ""}">Tim saya</button><button data-i="1" class="${ti === 1 ? "on" : ""}">Lawan</button></div>
      <b>${esc(t.nama)} · ${esc(t.formasi)}</b><span class="chip">Ganti ${t.ganti}/${t.ganti_maks}</span><span class="chip">${selBench >= 0 ? "Ketuk pemain untuk ganti" : "Ketuk pemain: Profil & Peran"}</span><button class="ghost b-x" id="board-x">▶ Kembali ke laga</button></div>
    ${pl}`;
  const bar = $("#benchbar");
  if (!mine) { bar.innerHTML = `<div class="bb-h mut">Bangku ${esc(t.nama)}</div><div class="bb-list">` + t.bangku.map((b) => benchCard(b, -1, ti, false)).join("") + `</div>`; return; }
  bar.innerHTML = `<div class="bb-h"><span>Bangku cadangan</span><small class="mut">${canSub ? "Tahan pemain cadangan lalu geser ke pemain yang mau diganti • Ketuk pemain utama untuk edit peran" : "Jatah pergantian habis • Ketuk pemain untuk profil & edit peran"}</small></div>
    <div class="bb-list">` + t.bangku.map((b, i) => benchCard(b, i, ti, canSub)).join("") + `</div>`;
}
function benchCard(b, i, ti, can) {
  return `<div class="bb ${can ? "can" : ""} ${selBench === i ? "sel" : ""}" data-b="${i}">
    ${faceSVG(b.nama, b.negara || "ID", b.umur, { size: 46, kit: kitOf(ti) })}
    <div class="bb-i"><span class="bb-pos">${esc(b.pos)}</span><b>${esc(lastName(b.nama))}</b><small>${b.rating} · ${b.stamina}%</small></div></div>`;
}
$("#board").addEventListener("click", (e) => {
  if (e.target.closest("#board-x")) { openTab("log"); return; }
  const tb = e.target.closest("#board-team button");
  if (tb) { squadTeam = +tb.dataset.i; $$("#squad-team button").forEach((x) => x.classList.toggle("on", +x.dataset.i === squadTeam)); renderSquad(); renderBoard(); return; }
  const bp = e.target.closest(".bp");
  if (bp) {
    if (selBench >= 0 && squadTeam === 0) doSub(+bp.dataset.i, selBench);
    else openLivePlayerModal(squadTeam, +bp.dataset.i, false);
  }
});
function validTarget(outIdx, inIdx) {
  const t = S.tim[0], p = t.main[outIdx], b = t.bangku[inIdx];
  return t.ganti < t.ganti_maks && !finished && (p.slot === "GK") === (b.pos === "GK");
}
async function doSub(outIdx, inIdx) {
  if (!validTarget(outIdx, inIdx)) { toast("Kiper hanya bisa diganti kiper."); selBench = -1; renderBoard(); return; }
  const el = document.querySelector(`.bp[data-i="${outIdx}"]`);
  if (el) el.classList.add("swap");
  try {
    const r = await api("/api/ganti", { keluar: outIdx, masuk: inIdx });
    r.events.forEach(addLog);
    S = r.state; CH.setTeams(S); selBench = -1; renderAll();
    const n = document.querySelector(`.bp[data-i="${outIdx}"]`);
    if (n) { n.classList.add("swapin"); setTimeout(() => n.classList.remove("swapin"), 900); }
    toast(r.events[0] ? r.events[0].teks : "Pergantian dilakukan");
  } catch (err) { toast(err.message); selBench = -1; renderBoard(); }
}
$("#benchbar").addEventListener("pointerdown", (e) => {
  const c = e.target.closest(".bb.can");
  if (!c || e.button > 0) return;
  const i = +c.dataset.b;
  dragState = { i, c, x0: e.clientX, y0: e.clientY, moved: false, active: false, ghost: null, over: null, id: e.pointerId };
  c.setPointerCapture(e.pointerId);
  dragState.timer = setTimeout(() => { if (dragState && dragState.i === i) startHold(); }, 180);
  e.preventDefault();
});
function startHold() {
  const d = dragState; if (!d || d.active) return;
  d.active = true; d.c.classList.add("holding");
  const g = d.c.cloneNode(true); g.classList.add("ghost"); g.classList.remove("holding");
  g.style.width = d.c.offsetWidth + "px";
  document.body.appendChild(g); d.ghost = g;
  moveGhost(d.x0, d.y0);
  $("#board").classList.add("dragging");
  $$("#board .bp").forEach((el) => el.classList.toggle("target", validTarget(+el.dataset.i, d.i)));
}
function moveGhost(x, y) { const g = dragState.ghost; if (g) g.style.transform = `translate(${x - g.offsetWidth / 2}px, ${y - 28}px) scale(1.12) rotate(-3deg)`; }
$("#benchbar").addEventListener("pointermove", (e) => {
  const d = dragState; if (!d) return;
  if (!d.active && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 6) { d.moved = true; startHold(); }
  if (!d.active) return;
  moveGhost(e.clientX, e.clientY);
  d.ghost.style.pointerEvents = "none";
  const el = document.elementFromPoint(e.clientX, e.clientY), bp = el && el.closest(".bp.target");
  $$("#board .bp.over").forEach((x) => x.classList.remove("over"));
  d.over = bp ? +bp.dataset.i : null;
  if (bp) {
    bp.classList.add("over");
    const t = S.tim[0], diff = Math.round((t.bangku[d.i].ratings[t.main[d.over].slot] - t.main[d.over].rating) * 10) / 10;
    d.ghost.dataset.diff = (diff >= 0 ? "+" : "") + diff;
  } else delete d.ghost.dataset.diff;
});
function endDrag(e, cancel) {
  const d = dragState; if (!d) return;
  clearTimeout(d.timer); dragState = null;
  d.c.classList.remove("holding");
  $$("#board .bp").forEach((x) => x.classList.remove("target", "over"));
  $("#board").classList.toggle("dragging", selBench >= 0);
  if (d.ghost) {
    if (!cancel && d.over != null) { d.ghost.remove(); doSub(d.over, d.i); return; }
    d.ghost.classList.add("back"); const g = d.ghost;
    const r = d.c.getBoundingClientRect();
    g.style.transform = `translate(${r.left}px, ${r.top}px) scale(1)`; setTimeout(() => g.remove(), 260);
  } else if (!cancel && !d.moved) {                          // ketuk biasa: pilih cadangan, lalu ketuk pemain yang diganti
    selBench = selBench === d.i ? -1 : d.i; renderBoard();
    if (selBench >= 0) $$("#board .bp").forEach((el) => el.classList.toggle("target", validTarget(+el.dataset.i, selBench)));
  }
}
$("#benchbar").addEventListener("pointerup", (e) => endDrag(e, false));
$("#benchbar").addEventListener("pointercancel", (e) => endDrag(e, true));

$("#cam-follow").checked = ST.follow;
$("#cam-follow").addEventListener("change", (e) => { ST.follow = e.target.checked; try { localStorage.setItem("fm-cam", ST.follow ? "1" : "0"); } catch (er) { /* abaikan */ } });
$("#replay-on").checked = ST.replayOn;
$("#replay-on").addEventListener("change", (e) => { ST.replayOn = e.target.checked; try { localStorage.setItem("fm-replay", ST.replayOn ? "1" : "0"); } catch (er) { /* abaikan */ } });
try { ST.replayOn = localStorage.getItem("fm-replay") !== "0"; $("#replay-on").checked = ST.replayOn; } catch (e) { /* abaikan */ }
function EMBED_NO_REPLAY() { return false; }


/* ====================================================== PETA PANAS & PETA UMPAN */
let mapTeam = 0, mapMode = "heat";
$("#map-team").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; mapTeam = +b.dataset.i; $$("#map-team button").forEach((x) => x.classList.toggle("on", x === b)); renderMap(); });
$("#map-mode").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; mapMode = b.dataset.m; $$("#map-mode button").forEach((x) => x.classList.toggle("on", x === b)); renderMap(); });
function renderMap() {
  const cv = $("#mapcv"); if (!cv || !CH.heat) return;
  const g = cv.getContext("2d"), w = cv.width, h = cv.height, sx = w / 105, sy = h / 68, t = mapTeam;
  g.clearRect(0, 0, w, h); g.fillStyle = "#1c5a2c"; g.fillRect(0, 0, w, h);
  if (mapMode === "heat") {
    const hm = CH.heat[t], mx = Math.max(1, ...hm), oc = document.createElement("canvas"); oc.width = 21; oc.height = 14;
    const og = oc.getContext("2d"), im = og.createImageData(21, 14);
    for (let i = 0; i < 294; i++) {
      const v = Math.pow(hm[i] / mx, 0.5);
      im.data[i * 4] = t ? 255 : 70; im.data[i * 4 + 1] = t ? 150 : 170; im.data[i * 4 + 2] = t ? 40 : 255; im.data[i * 4 + 3] = Math.round(255 * Math.min(0.92, v * 1.15));
    }
    og.putImageData(im, 0, 0);
    g.save(); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; try { g.filter = "blur(7px)"; } catch (e) { /* abaikan */ }
    g.drawImage(oc, 0, 0, 21, 14, -10, -10, w + 20, h + 20); g.restore();
  }
  g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 1.5;                       // garis lapangan
  g.strokeRect(1, 1, w - 2, h - 2); g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
  g.beginPath(); g.arc(w / 2, h / 2, 9.15 * sx, 0, 7); g.stroke();
  for (const e of [0, 1]) { const x = e ? w - 16.5 * sx : 0; g.strokeRect(x, h / 2 - 20.15 * sy, 16.5 * sx, 40.3 * sy); g.strokeRect(e ? w - 5.5 * sx : 0, h / 2 - 9.16 * sy, 5.5 * sx, 18.32 * sy); }
  if (mapMode === "pass") {
    const pm = CH.pmap[t]; g.lineWidth = 1.4;
    for (const [x0, y0, x1, y1] of pm) {
      const fw = (x1 - x0) * (t ? -1 : 1);
      g.strokeStyle = fw > 12 ? "rgba(255,235,120,.85)" : "rgba(255,255,255,.45)";
      g.beginPath(); g.moveTo(x0 * sx, y0 * sy); g.lineTo(x1 * sx, y1 * sy); g.stroke();
      g.fillStyle = "rgba(255,255,255,.9)"; g.fillRect(x1 * sx - 1.5, y1 * sy - 1.5, 3, 3);
    }
    $("#map-note").textContent = `${pm.length} umpan sukses tercatat. Kuning = umpan maju jauh (>12 m). Tim ${S.tim[t].nama} menyerang ke ${t ? "kiri" : "kanan"}.`;
  } else $("#map-note").textContent = `Seberapa sering pemain ${S.tim[t].nama} berada di tiap area (makin terang makin sering). Menyerang ke ${t ? "kiri" : "kanan"}.`;
}

$("#sfx-on").addEventListener("change", (e) => { SFX.set(e.target.checked); try { localStorage.setItem("fm-sfx", e.target.checked ? "1" : "0"); } catch (x) { /* abaikan */ } });
try { if (localStorage.getItem("fm-sfx") === "0") { $("#sfx-on").checked = false; SFX.on = false; } } catch (x) { /* abaikan */ }
if ($("#border-on")) {
  try { $("#border-on").checked = localStorage.getItem("fm-border") !== "0"; } catch (x) { /* abaikan */ }
  $("#border-on").addEventListener("change", (e) => { try { localStorage.setItem("fm-border", e.target.checked ? "1" : "0"); } catch (x) { /* abaikan */ } });
}
if ($("#layout-live")) {
  try { $("#layout-live").value = localStorage.getItem("fm-layout-mode") || "auto"; } catch (x) {}
  $("#layout-live").addEventListener("change", (e) => {
    const m = e.target.value;
    try { localStorage.setItem("fm-layout-mode", m); } catch (_) {}
    if (m === "portrait" || m === "landscape") document.documentElement.dataset.layout = m;
    else delete document.documentElement.dataset.layout;
    if (typeof screen !== "undefined" && screen.orientation && typeof screen.orientation.lock === "function") {
      if (m === "landscape") screen.orientation.lock("landscape").catch(() => {});
      else if (m === "portrait") screen.orientation.lock("portrait").catch(() => {});
    }
    setTimeout(resizeCanvas, 80);
  });
}
$$(".preset-btn").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const presets = {
      parkir: { m: "bertahan", t: 2, g: 1, fs: "seimbang", gu: "bola_panjang", pr: "rendah" },
      seimbang: { m: "seimbang", t: 3, g: 3, fs: "seimbang", gu: "campuran", pr: "sedang" },
      press: { m: "menyerang", t: 4, g: 4, fs: "sayap", gu: "langsung", pr: "tinggi" },
      serang: { m: "menyerang", t: 5, g: 5, fs: "tengah", gu: "langsung", pr: "tinggi" },
    };
    const c = presets[btn.dataset.preset]; if (!c) return;
    if ($("#m-live")) $("#m-live").value = c.m;
    if ($("#t-live")) $("#t-live").value = String(c.t);
    if ($("#g-live")) $("#g-live").value = String(c.g);
    if ($("#fs-live")) $("#fs-live").value = c.fs;
    if ($("#gu-live")) $("#gu-live").value = c.gu;
    if ($("#pr-live")) $("#pr-live").value = c.pr;
    try {
      await api("/api/mentalitas", { mentalitas: c.m });
      const r = await api("/api/taktik", {
        tempo: c.t, garis: c.g, fokus_serang: c.fs, gaya_umpan: c.gu, pressing: c.pr,
      });
      r.events.forEach(addLog);
      S = r.state;
      CH.setTaktik(S);
      renderAll();
      toast("Preset taktik: " + btn.textContent.trim());
    } catch (er) { toast(er.message); }
  });
});

/* pengaturan dari menu: kecepatan awal, garis offside, volume */
try {
  { const w = QP.get("wx") ? CUACA.dari(QP.get("wx")) : CUACA.pilih(); ST.wx = w; }
  const sp = +localStorage.getItem("fm-speed"); if ([1, 2, 5, 10].includes(sp)) { speed = sp; $$("#speed button, .speed button").forEach((x) => x.classList.toggle("on", +x.dataset.s === sp)); }
  if (localStorage.getItem("fm-lines") === "1") $("#show-lines").checked = true;
} catch (e) { /* abaikan */ }

/* ====================================================== AKSI CEPAT */
$("#qa-taktik").addEventListener("click", () => $("#taktik-panel").classList.toggle("hidden"));
$("#qa-ganti").addEventListener("click", () => openTab("squad"));
$("#qa-detail").addEventListener("click", () => {
  const d = $("#detail");
  if (d.classList.contains("hidden")) openTab("stat"); else { d.classList.add("hidden"); closeBoard(); }
});
