"use strict";
/* Hub karier dunia: menimpa fungsi demo di hub.js agar memakai klub/liga nyata (karier.js).
   Memuat: klasemen liga, target & kepercayaan direksi, pemecatan, mundur, tawaran, lamaran, akhir musim, profil manajer. */
(function () {
  KAR.muat();
  if (!KAR.K) { location.replace("index.html"); return; }
  const K = KAR.K;
  if (K.klub && K.tabel && !K.rounds) K.rounds = KAR.buatJadwal(K.tabel.map((t) => t.id));
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const klip = (v, a, b) => Math.max(a, Math.min(b, v));
  const post = (p, b) => fetch(p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b || {}) }).then((r) => r.json());
  const labelRep = (r) => (r < 30 ? "LOKAL" : r < 50 ? "NASIONAL" : r < 70 ? "KONTINENTAL" : r < 85 ? "ELIT" : "LEGENDA");

  /* ------------------------------------------------ avatar pixel & modal */
  const PAL = [["#e0ac84", "#2b1d12", "#2563eb"], ["#c68e5b", "#14100d", "#b91c1c"], ["#f1d3b0", "#5a381d", "#0f766e"], ["#8d5a3a", "#0d0b0a", "#d97706"], ["#f4dcc0", "#b88a3d", "#6d28d9"], ["#b97d4b", "#3b2a1c", "#0e7490"], ["#f0cfb4", "#a84423", "#334155"], ["#a96f40", "#1c140f", "#c2410c"]];
  function avatar(n) {
    const c = document.createElement("canvas"); c.width = c.height = 24;
    const g = c.getContext("2d"), [kulit, rambut, jas] = PAL[n % PAL.length];
    g.imageSmoothingEnabled = false;
    g.fillStyle = "#111827"; g.fillRect(0, 0, 24, 24);
    g.fillStyle = "#121016"; // outline kepala tirus & bahu bidang
    g.fillRect(7, 2, 10, 15); g.fillRect(4, 17, 16, 7);
    g.fillStyle = rambut; g.fillRect(8, 3, 8, 5); g.fillRect(7, 4, 2, 6); g.fillRect(15, 4, 2, 6);
    if (n % 2 === 0) { g.fillStyle = "#facc15"; g.fillRect(8, 3, 8, 1); }
    g.fillStyle = kulit; g.fillRect(8, 7, 8, 8); g.fillRect(9, 14, 6, 2); g.fillRect(10, 15, 4, 2);
    // mata tajam & alis tegas
    g.fillStyle = "#121016"; g.fillRect(8, 8, 3, 1); g.fillRect(13, 8, 3, 1);
    g.fillStyle = "#f8fafc"; g.fillRect(8, 9, 1, 1); g.fillRect(15, 9, 1, 1);
    g.fillStyle = "#121016"; g.fillRect(9, 9, 2, 2); g.fillRect(13, 9, 2, 2);
    if (n % 3 === 1) { g.fillStyle = rambut; g.fillRect(9, 13, 6, 2); }
    g.fillStyle = jas; g.fillRect(5, 18, 14, 6);
    g.fillStyle = "#f8fafc"; g.fillRect(10, 18, 4, 3);
    g.fillStyle = "#facc15"; g.fillRect(11, 18, 2, 5);
    return c.toDataURL();
  }
  const fotoSrc = (f) => (f && f.startsWith("data:") ? f : avatar(+String(f || "av0").replace("av", "") || 0));
  function modal(html, tutup) {
    let m = document.createElement("div"); m.className = "k-modal";
    m.style.cssText = "position:fixed;inset:0;z-index:9500;background:rgba(0,0,0,.78);display:flex;align-items:center;justify-content:center;padding:14px;font-family:system-ui,sans-serif;color:#cbd5e1";
    m.innerHTML = `<div style="background:#1b2a47;border:1px solid #34496d;border-radius:12px;max-width:680px;width:100%;max-height:92vh;overflow:auto;padding:20px 22px">${html}</div>`;
    if (tutup !== false) m.addEventListener("click", (e) => { if (e.target === m) m.remove(); });
    document.body.appendChild(m); return m;
  }
  const tombol = (id, t, gaya) => `<button id="${id}" style="${gaya || "background:#12a57f;color:#fff"};border:0;border-radius:8px;padding:9px 16px;font-weight:700;cursor:pointer;margin:3px">${t}</button>`;
  const GHOST = "background:#2a3d63;color:#e8edf7;border:1px solid #2f4468";
  const bar = (v, w) => `<div style="height:6px;background:#14213d;border-radius:3px;width:${w || 80}px;display:inline-block;vertical-align:middle"><i style="display:block;height:100%;width:${klip(v, 0, 100)}%;background:#f5c542;border-radius:3px"></i></div>`;

  /* ------------------------------------------------ branding & persistensi */
  function brand() {
    const c = KAR.klubSaya(); if (!c) return;
    const set = (id, v) => { const e = $(id); if (e) e.textContent = v; };
    set("club-title", c.nama.toUpperCase()); set("liga-badge", `${DUNIA[c.liga].nama.toUpperCase()} • MUSIM ${String(K.musim).slice(2)}/${String(K.musim + 1).slice(2)}`);
    set("mgr-name", "Coach " + K.manajer.nama); set("mgr-rep", "REP: " + labelRep(K.manajer.rep)); set("mgr-klub-info", DUNIA[c.liga].nama);
    set("crest-txt", c.kode); set("crest-sub", String(K.musim)); set("home-code", c.kode); set("home-name", c.nama);
    const td = !!(HUB.lawan && HUB.lawan.tandang);
    const hv = $("home-venue-badge"), ov = $("opp-venue-badge");
    if (hv) {
      hv.textContent = td ? "TANDANG" : "KANDANG";
      hv.className = td ? "font-mono text-[9px] text-blue-200" : "font-mono text-[9px] text-gold-300";
    }
    if (ov) {
      ov.textContent = td ? "KANDANG" : "TANDANG";
      ov.className = td ? "font-mono text-[9px] text-gold-300" : "font-mono text-[9px] text-blue-200";
    }
    const se = $("subtab-eropa");
    if (se) {
      se.textContent = K.eropa
        ? (K.eropa.tier === "uel" ? "⭐ Liga Europa" : "⭐ Champions Eropa")
        : "⭐ Kompetisi Eropa";
    }
    set("stadion-info", (() => {
      const L = HUB.lawan, w = L && L.wx, cu = w ? ` • Cuaca: ${CUACA.label(w)} (${CUACA.suhu(w)}°C)` : "";
      const pfx = L && L.isCup ? `🏆 ${L.turnamen} (${L.babak}) • ` : "";
      return pfx + (L && L.tandang ? `TANDANG ke kandang ${L.nama}${cu}` : `Kandang ${c.nama}${cu}`);
    })());
    set("klasemen-judul", `Klasemen ${DUNIA[c.liga].nama} • Musim ${K.musim}/${K.musim + 1}`);
    document.title = `${c.nama} — Pixel Pitch Manager`; HUB.klub = c.nama;
    const pa = $("prof-av"); if (pa) pa.src = fotoSrc(K.manajer.foto);
  }
  window.simpanKarier = function (diam) {
    try {
      const me = leagueTable.find((t) => t.isUser);
      if (K.klub && me) { K.tabel = leagueTable; K.hari = HUB.hari; K.minggu = me.played; K.mainSudah = !!gameState.matchPlayed; K.hub = { mental: HUB.mental, tempo: HUB.tempo, defline: HUB.defline, formasi: HUB.formasi, fokus_serang: HUB.fokus_serang, gaya_umpan: HUB.gaya_umpan, pressing: HUB.pressing, target_pemain: HUB.target_pemain, eksekutor: HUB.eksekutor }; }
      KAR.simpan(); if (!diam) window.showToast("Karier tersimpan.");
    } catch (e) { if (!diam) window.showToast("Penyimpanan di peramban dimatikan."); }
  };
  window.muatKarier = function () {
    if (!K.klub || !K.tabel) return false;
    leagueTable.splice(0, leagueTable.length, ...K.tabel); KAR.urut(leagueTable);
    const me = leagueTable.find((t) => t.isUser); gameState.matchPlayed = !!K.mainSudah;
    Object.assign(HUB, K.hub || {}); HUB.hari = K.hari || 0; HUB.rotI = me.played; HUB.klub = KAR.klubSaya().nama;
    if (!HUB.lawan || !HUB.lawan.id) pilihLawan();
    return true;
  };
  window.pilihLawan = function () {
    if (!K.klub) return;
    const me = leagueTable.find((t) => t.isUser); if (!me) return;
    const FL = ["4-4-2", "4-3-3", "4-2-3-1", "3-5-2", "4-4-1-1", "4-3-3 Bertahan", "4-3-3 Menyerang"], ML = ["bertahan", "seimbang", "seimbang", "menyerang"];
    const lg = DUNIA[K.liga];
    // Cek jadwal tengah pekan Piala Domestik / Liga Champions Eropa pada pekan ini
    const cup = KAR.cekLagaPialaPekan(me.played);
    if (cup) {
      const oppC = KAR.klubDari(K, cup.oppId) || { id: cup.oppId, nama: "Tamu Piala", kode: "CUP", rt: 76 };
      const oppPool = oppC.liga && DUNIA[oppC.liga] ? DUNIA[oppC.liga].pool : lg.pool;
      HUB.lawan = { isCup: true, cupTipe: cup.tipe, turnamen: cup.turnamen, babak: cup.babak, hadiah: cup.hadiah,
        wx: CUACA.pilih(), nama: oppC.nama, kode: oppC.kode, id: oppC.id, tandang: cup.tandang, pool: oppPool,
        formasi: FL[Math.floor(Math.random() * FL.length)], mental: ML[Math.floor(Math.random() * ML.length)],
        tempo: 3 + Math.floor(Math.random() * 2), garis: 3 + Math.floor(Math.random() * 2), rt: Math.round(klip(oppC.rt + (Math.random() * 3 - 1.5), 55, 92)) };
      return;
    }
    const lp = KAR.lawanPekan(Math.min(me.played, K.rounds.length - 1)) || { id: null, tandang: false };
    const t = leagueTable.find((x) => x.id === lp.id) || leagueTable.find((x) => !t.isUser);
    HUB.lawan = { isCup: false, wx: CUACA.pilih(), nama: t.club, kode: t.code, id: t.id, tandang: lp.tandang, pool: lg.pool, formasi: FL[Math.floor(Math.random() * FL.length)], mental: ML[Math.floor(Math.random() * ML.length)],
      tempo: 2 + Math.floor(Math.random() * 3), garis: 2 + Math.floor(Math.random() * 3), rt: Math.round(klip(t.rt + (Math.random() * 3 - 1.5), 50, 90)) };
  };
  window.triggerMatchModal = function () {
    const rata = HUB.info && HUB.info.skuad && HUB.info.skuad.rata ? HUB.info.skuad.rata : KAR.klubSaya().rt;
    const tak = (HUB.info && HUB.info.simpanan && HUB.info.simpanan.taktik) || {};
    const ek = Object.assign({ penalti: "", bebas: "", sudut: "" }, HUB.eksekutor || {}, tak.eksekutor || {});
    const q = new URLSearchParams({ auto: "1", f: HUB.formasi, m: MENT[HUB.mental - 1], home: HUB.klub, away: HUB.lawan.nama, pl: HUB.lawan.pool || "", ct: HUB.lawan.id || "", td: HUB.lawan.tandang ? "1" : "0", cup: (HUB.lawan && HUB.lawan.isCup) ? "1" : "0", wx: CUACA.kode(HUB.lawan.wx),
      fo: HUB.lawan.formasi, mo: HUB.lawan.mental, tp: String(HUB.tempo || 4), gl: String(HUB.defline || 4),
      fs: String(HUB.fokus_serang || tak.fokus_serang || "seimbang"), gu: String(HUB.gaya_umpan || tak.gaya_umpan || "campuran"), pr: String(HUB.pressing || tak.pressing || "sedang"), tg: String(HUB.target_pemain || tak.target_pemain || ""),
      ek_pen: ek.penalti || "", ek_fk: ek.bebas || "", ek_ck: ek.sudut || "",
      tpo: String(HUB.lawan.tempo || 3), glo: String(HUB.lawan.garis || 3), k0: (leagueTable.find((t) => t.isUser) || {}).code || "", k1: HUB.lawan.kode || "", rt: String(HUB.lawan.rt || Math.round(rata)) });
    HUB.selesai = false; K.manajer.formasi[HUB.formasi] = (K.manajer.formasi[HUB.formasi] || 0) + 1;
    const mc = $("match-modal-comp");
    if (mc) mc.textContent = HUB.lawan && HUB.lawan.isCup ? `SIARAN LANGSUNG • ${HUB.lawan.turnamen.toUpperCase()} (${HUB.lawan.babak.toUpperCase()})` : `SIARAN LANGSUNG • ${DUNIA[K.liga].nama.toUpperCase()}`;
    $("match-frame").src = "match.html?" + q.toString();
    const m = $("match-modal"); m.classList.remove("hidden"); m.classList.add("flex");
  };

  /* ------------------------------------------------ beranda */
  const _seg = window.segarkanBeranda;
  window.segarkanBeranda = function () {
    if (!K.klub) return;
    _seg(); brand();
    const me = leagueTable.find((t) => t.isUser); if (!me) return;
    const tot = KAR.total(K.liga), sel = me.played >= tot, lg = DUNIA[K.liga].nama, set = (id, v) => { const e = $(id); if (e) e.textContent = v; };
    const isCup = HUB.lawan && HUB.lawan.isCup;
    set("comp-info", isCup ? `🏆 ${HUB.lawan.turnamen.toUpperCase()} • ${HUB.lawan.babak.toUpperCase()}` : `${lg.toUpperCase()} • PK ${Math.min(me.played + 1, tot)}`);
    if (isCup) set("vs-info", `LAGA GUGUR • ${HUB.lawan.babak}`);
    set("current-week-display", sel ? "MUSIM SELESAI" : `PEKAN ${me.played + 1} / ${tot}`);
    if (sel) set("continue-sublabel", "Laporan akhir musim");
    else if (tglKe(HUB.hari).getDay() === 3 && KAR.cekLagaPialaPekan(me.played)) {
      set("continue-sublabel", gameState.matchPlayed ? "Evaluasi Laga Piala" : "MALAM PIALA (RABU)!");
    }
    const t = KAR.target(), d = KAR.dir(me), grade = d >= 90 ? "A+" : d >= 83 ? "A" : d >= 76 ? "A-" : d >= 68 ? "B+" : d >= 60 ? "B" : d >= 52 ? "B-" : d >= 42 ? "C" : d >= 30 ? "D" : "E";
    const dv = $("dir-val"); if (dv) { dv.textContent = `${grade} (${d}%)`; dv.className = "font-mono font-bold " + (d >= 68 ? "text-emerald-400" : d >= 45 ? "text-gold-400" : "text-crimson-500"); }
    if ($("dir-bar")) $("dir-bar").style.width = d + "%"; set("dir-target", t.teks + (d < 30 && me.played >= 8 ? " Kursimu terancam!" : ""));
    const bp = $("btn-play-match"), bi = $("btn-instant-match");
    if (bp) {
      if (sel) {
        bp.textContent = "Laporan Akhir Musim";
        bp.onclick = () => akhirMusim();
        bp.disabled = false;
      } else {
        const already = !!gameState.matchPlayed;
        bp.textContent = already ? "Laga Selesai (Lanjutkan)" : "Mainkan Laga";
        bp.onclick = () => window.triggerMatchModal();
        bp.disabled = already;
      }
    }
    if (bi) {
      bi.classList.toggle("hidden", !!sel);
    }
  };

  const isHariMainKarier = (i, me) => {
    const day = tglKe(i).getDay();
    if (day === 0) return true;
    if (day === 3 && me && KAR.cekLagaPialaPekan(me.played)) return true;
    return false;
  };

  window.advanceDay = function () {
    if (!K.klub) return;
    const me = leagueTable.find((t) => t.isUser), tot = KAR.total(K.liga);
    if (me.played >= tot) { akhirMusim(); return; }
    HUB.hari++;
    const mainHariIni = isHariMainKarier(HUB.hari, me);
    if (mainHariIni) { gameState.matchPlayed = false; pilihLawan(); }
    segarkanBeranda(); simpanKarier(true);
    if (!mainHariIni) hubPost("/api/hari", {}).then(() => muatSkuad()).catch(() => {});
    if (mainHariIni) window.triggerMatchModal(); else window.showToast(`Kalender berlanjut: ${$("current-date-display").textContent}`);
  };

  let _instantBusy = false;
  window.instantMatchDay = async function () {
    if (_instantBusy || !K.klub) return;
    const me = leagueTable.find((t) => t.isUser), tot = KAR.total(K.liga);
    if (!me) return;
    if (me.played >= tot) { akhirMusim(); return; }
    _instantBusy = true;
    const bi = $("btn-instant-match");
    if (bi) { bi.disabled = true; bi.textContent = "⏳ Memproses..."; }
    try {
      // Jika laga hari ini sudah dimainkan, majukan hari hingga hari pertandingan berikutnya sambil memulihkan stamina
      if (gameState.matchPlayed) {
        let restDays = 0;
        let guard = 0;
        while (guard < 14) {
          guard++;
          HUB.hari++;
          if (isHariMainKarier(HUB.hari, me)) {
            gameState.matchPlayed = false;
            pilihLawan();
            break;
          }
          restDays++;
        }
        for (let i = 0; i < restDays; i++) {
          await hubPost("/api/hari", {}).catch(() => {});
        }
      } else if (!HUB.lawan || !HUB.lawan.id) {
        pilihLawan();
      }
      const rata = HUB.info && HUB.info.skuad && HUB.info.skuad.rata ? HUB.info.skuad.rata : KAR.klubSaya().rt;
      const tak = (HUB.info && HUB.info.simpanan && HUB.info.simpanan.taktik) || {};
      const ek = Object.assign({ penalti: "", bebas: "", sudut: "" }, HUB.eksekutor || {}, tak.eksekutor || {});
      const isCup = !!(HUB.lawan && HUB.lawan.isCup);
      await hubPost("/api/mulai", {
        formasi_tuan: HUB.formasi, mentalitas_tuan: MENT[HUB.mental - 1], rata_tuan: rata,
        tempo_tuan: HUB.tempo || 4, garis_tuan: HUB.defline || 4,
        fokus_serang: HUB.fokus_serang || tak.fokus_serang || "seimbang",
        gaya_umpan: HUB.gaya_umpan || tak.gaya_umpan || "campuran",
        pressing: HUB.pressing || tak.pressing || "sedang",
        target_pemain: HUB.target_pemain || tak.target_pemain || "",
        eksekutor: ek,
        nama_tuan: HUB.klub,
        formasi_tamu: HUB.lawan.formasi || "4-4-2",
        mentalitas_tamu: HUB.lawan.mental || "seimbang",
        rata_tamu: HUB.lawan.rt || Math.round(rata),
        tempo_tamu: HUB.lawan.tempo || 3,
        garis_tamu: HUB.lawan.garis || 3,
        nama_tamu: HUB.lawan.nama,
        pool_tamu: HUB.lawan.pool || "",
        klub_tamu: HUB.lawan.id || "",
        tandang: !!(HUB.lawan && HUB.lawan.tandang),
        is_cup: isCup,
      });
      const stepRes = await hubPost("/api/langkah", { n: 90 });
      const st = stepRes.state;
      const [gh, ga] = st.skor;
      const pem = {};
      [st.tim[0].main || [], st.tim[0].diganti || [], st.tim[0].keluar || []].flat().forEach((p) => {
        pem[p.nama] = { sen: 18 + Math.floor(Math.random() * 14), pas: 18 + Math.floor(Math.random() * 14), ok: 14 + Math.floor(Math.random() * 10), rebut: Math.floor(Math.random() * 4), jarak: 8.6 };
      });
      let meta = { penalti: null, penWinner: null };
      if (isCup && gh === ga) {
        let p0 = 0, p1 = 0;
        for (let r = 0; r < 5; r++) {
          if (Math.random() < 0.78) p0++;
          if (p0 > p1 + (5 - r) || p1 > p0 + (4 - r)) break;
          if (Math.random() < 0.75) p1++;
          if (p0 > p1 + (4 - r) || p1 > p0 + (4 - r)) break;
        }
        while (p0 === p1) {
          if (Math.random() < 0.78) p0++;
          if (Math.random() < 0.75) p1++;
        }
        meta = { penalti: [p0, p1], penWinner: p0 > p1 ? 0 : 1 };
      }
      if (window.GameAPI && window.GameAPI.ensureDunia) {
        await window.GameAPI.ensureDunia().catch(() => {});
      }
      const selRes = await hubPost("/api/selesai", { pemain: pem, is_cup: isCup });
      const oppPlayers = [st.tim[1].main || [], st.tim[1].diganti || [], st.tim[1].keluar || []]
        .flat()
        .map((p) => ({ nama: p.nama, pos: p.pos || p.slot || "CM", gol: p.gol || 0, assist: p.assist || 0 }));
      meta.oppPlayers = oppPlayers;
      const golEv = (stepRes.events || []).filter((e) => e.jenis === "gol").map((e) => `${e.menit}' ${esc(e.pemain)} (${e.ti === 0 ? esc(HUB.klub) : esc(HUB.lawan.nama)})`);
      terapkanHasil(gh, ga, meta);
      await muatSkuad();
      muatTransfer();
      muatInbox("baru");
      window.renderPitchPlayers(HUB.formasi);
      const penTxt = meta.penalti ? ` (Pen ${meta.penalti[0]}-${meta.penalti[1]})` : "";
      const autoMsg = selRes && selRes.auto_latih && selRes.auto_latih.dilatih ? `<p style="font-size:12px;color:#34d399;margin:6px 0">⚡ Auto-latih pascalaga: ${selRes.auto_latih.dilatih} pemain dilatih.</p>` : "";
      const m = modal(`<h2 style="margin:0 0 6px;color:#fff">⚡ Hasil Simulasi Cepat</h2>
        <div style="font-size:13px;color:#8ea0bd;margin-bottom:10px">${isCup ? esc(HUB.lawan.turnamen + " · " + HUB.lawan.babak) : esc(DUNIA[K.liga].nama)}</div>
        <div style="padding:12px;background:#14213d;border:1px solid #2a3d63;border-radius:8px;text-align:center;font-size:18px;font-weight:800;color:#fff;margin-bottom:10px">${esc(HUB.klub)} ${gh} - ${ga} ${esc(st.tim[1].nama || "")}${esc(penTxt)}</div>
        <div style="font-size:12.5px;color:#cbd5e1;line-height:1.6">${golEv.length ? "<b>Pencetak Gol:</b><br>" + golEv.join("<br>") : "Tidak ada gol tercipta di waktu normal."}</div>
        ${autoMsg}
        <div style="text-align:right;margin-top:14px">${tombol("inst-ok", "Lanjutkan")}</div>`);
      m.querySelector("#inst-ok").onclick = () => m.remove();
    } catch (er) {
      window.showToast("Simulasi cepat gagal: " + er.message);
    } finally {
      _instantBusy = false;
      if (bi) { bi.disabled = false; bi.textContent = "⚡ Simulasi Cepat"; }
    }
  };

  window.terapkanHasil = function (gh, ga, meta) {
    if (gameState.matchPlayed) return;
    gameState.matchPlayed = true;
    const me = leagueTable.find((t) => t.isUser);
    if (HUB.lawan && HUB.lawan.isCup) {
      const penWin = meta && typeof meta.penWinner === "number" ? meta.penWinner === 0 : null;
      const penScore = meta && Array.isArray(meta.penalti) ? meta.penalti : null;
      const cr = KAR.simBabakPiala(HUB.lawan.cupTipe, gh, ga, penWin, penScore);
      const pTxt = cr && cr.pen ? (Array.isArray(cr.penScore) ? ` (Pen ${cr.penScore[0]}-${cr.penScore[1]})` : " (Penalti)") : "";
      $("match-countdown-badge").textContent = `HASIL PIALA: ${gh}-${ga}${pTxt}`;
      if (cr && cr.juara) {
        post("/api/hadiah_kompetisi", { nominal: HUB.lawan.hadiah, judul: `Juara ${HUB.lawan.turnamen}!` }).then(() => muatSkuad()).catch(() => {});
        window.showToast(`🏆 JUARA ${HUB.lawan.turnamen}! Hadiah ${HUB.lawan.hadiah.toLocaleString("en-US")} €!`);
      } else if (cr && cr.lolos) {
        post("/api/hadiah_kompetisi", { nominal: 350_000, judul: `Bonus Lolos ${cr.babak} (${HUB.lawan.turnamen})` }).then(() => muatSkuad()).catch(() => {});
        window.showToast(`Menang ${gh}-${ga}! ${HUB.klub} lolos ke babak berikutnya!`);
      } else {
        window.showToast(`${HUB.klub} gugur di ${HUB.lawan.babak} ${HUB.lawan.turnamen}.`);
      }
      if (typeof window.renderCupBracket === "function") {
        window.renderCupBracket("piala");
        window.renderCupBracket("eropa");
      }
      pilihLawan(); segarkanBeranda(); simpanKarier(true);
      return;
    }
    const op = leagueTable.find((t) => t.id === HUB.lawan.id) || leagueTable.find((t) => !t.isUser);
    const ronde = me.played;
    const r = KAR.catat(me, gh, ga); KAR.catat(op, ga, gh);
    if (typeof KAR.catatStatKlub === "function") {
      const oppPlayers = meta && Array.isArray(meta.oppPlayers) ? meta.oppPlayers : null;
      KAR.catatStatKlub(op, ga, 1, oppPlayers);
    }
    KAR.simRonde(leagueTable, [me.id, op.id], K.rounds, ronde); KAR.urut(leagueTable);
    K.minggu = me.played; const sebelum = K.tawaran.length; KAR.rollTawaran();
    $("sidebar-rank-tag").textContent = "POS #" + me.pos;
    $("match-countdown-badge").textContent = `HASIL AKHIR: ${r === "M" ? "MENANG" : r === "K" ? "KALAH" : "SERI"} ${gh}-${ga}`;
    renderMiniStandings(); renderFullStandings();
    if (typeof window.renderTopStats === "function") window.renderTopStats();
    if (typeof window.updateTransferBanner === "function") window.updateTransferBanner();
    window.showToast(`${HUB.klub} ${r === "M" ? "menang" : r === "K" ? "kalah" : "bermain seri"} ${gh}-${ga} atas ${op.club}.` + (K.tawaran.length > sebelum ? " Ada tawaran klub baru — lihat Profil." : ""));
    HUB.rotI++; pilihLawan(); segarkanBeranda(); simpanKarier(true);
    setTimeout(() => {
      if (me.played >= KAR.total(K.liga)) { akhirMusim(); return; }
      if (KAR.cekPecat(me)) { modalPecat(KAR.klubSaya()); }
      simpanKarier(true);
    }, 2200);
  };

  /* ------------------------------------------------ pecat, mundur, akhir musim */
  async function keluarKlub(jenis) {
    const c = jenis === "pecat" ? KAR.dipecat() : KAR.mundur();
    try { localStorage.removeItem("fm-karier-v1"); } catch (e) { /* abaikan */ }
    layarTanpaKlub(jenis === "pecat" ? `Kamu dipecat dari ${c.nama}.` : `Kamu mengundurkan diri dari ${c.nama}.`);
  }
  function modalPecat(c) {
    const m = modal(`<h2 style="margin:0 0 8px;color:#fff">Dipecat!</h2><p>Direksi ${esc(c.nama)} kehilangan kepercayaan setelah hasil buruk beruntun di bawah target. Kamu tidak lagi menjabat sebagai manajer.</p><p style="color:#8ea0bd;font-size:13px">${esc(c.nama)} tidak bisa kamu lamar lagi sebelum musim ini berakhir.</p><div style="text-align:right">${tombol("k-ok", "Terima keputusan", "background:#ef4444;color:#fff")}</div>`, false);
    m.querySelector("#k-ok").onclick = () => { m.remove(); keluarKlub("pecat"); };
  }
  window.mundurDariKlub = function () {
    const c = KAR.klubSaya(); if (!c) return;
    const m = modal(`<h2 style="margin:0 0 8px;color:#fff">Mundur dari ${esc(c.nama)}?</h2><p>Reputasimu turun sedikit dan klub ini terkunci sampai musim berakhir. Kamu akan mencari klub baru dari tawaran dan lowongan.</p><div style="text-align:right">${tombol("k-batal", "Batal", GHOST)}${tombol("k-ok", "Ya, mundur", "background:#ef4444;color:#fff")}</div>`);
    m.querySelector("#k-batal").onclick = () => m.remove(); m.querySelector("#k-ok").onclick = () => { m.remove(); document.querySelectorAll(".k-modal").forEach((x) => x.remove()); keluarKlub("mundur"); };
  };
  function akhirMusim() {
    const me = leagueTable.find((t) => t.isUser), c = KAR.klubSaya();
    if (!K.selesai) { K.hasil = KAR.akhirMusim(me, HUB.squad); K.hasil.klub = c.nama; K.hasil.liga = DUNIA[c.liga].nama; KAR.rollTawaran(); simpanKarier(true); }
    const h = K.hasil, lencana = h.lencana.map((x) => `<div style="margin:4px 0;color:#f5c542">🏅 ${esc(x)}</div>`).join("");
    KAR.urut(leagueTable);
    const top = leagueTable.slice(0, 3).map((t, i) => `${i + 1}. ${esc(t.club)} (${t.pts})`).join(" · ");
    const m = modal(`<h2 style="margin:0 0 4px;color:#fff">Musim ${K.musim}/${K.musim + 1} selesai</h2><div style="color:#8ea0bd;margin-bottom:10px">${esc(h.klub)} · ${esc(h.liga)}</div>
      <p>Finis di posisi <b style="color:#fff">#${h.pos}</b> (target: #${h.target}) dengan ${me.pts} poin.${h.juara ? ' <b style="color:#f5c542">JUARA LIGA! 🏆</b>' : ""}</p><p style="font-size:13px;color:#8ea0bd">Tiga teratas: ${top}</p>
      ${h.kualifikasiTeks ? `<p style="font-size:13px;color:#38bdf8;margin:4px 0">🏆 ${esc(h.kualifikasiTeks)}</p>` : ""}
      <p style="font-size:13px;color:#8ea0bd;margin:6px 0">Penilaian manajer antar-liga (skor kinerja): ${(h.dunia || []).map((x) => `<span style="${x.saya ? "color:#f5c542" : ""}">${DUNIA[x.liga].nama}: ${esc(x.klub)} (${x.skor})</span>`).join(" · ")}. Skormu: <b style="color:#fff">${h.skor}</b>.</p>
      <p>Reputasi manajer <b style="color:${h.rep >= 0 ? "#22c55e" : "#ef4444"}">${h.rep >= 0 ? "+" : ""}${h.rep}</b> → ${Math.round(K.manajer.rep)}</p>${lencana}
      ${h.dipecat ? '<p style="color:#ef4444">Direksi tidak puas dengan hasil jauh di bawah target. Kamu dipecat.</p>' : ""}
      <p style="font-size:13px;color:#8ea0bd">Tawaran klub lain: ${K.tawaran.length ? K.tawaran.length + " klub berminat (lihat Profil)." : "belum ada."}</p>
      <div style="text-align:right">${tombol("k-prof", "Profil", GHOST)}${tombol("k-ok", h.dipecat ? "Terima keputusan" : "Mulai musim baru", h.dipecat ? "background:#ef4444;color:#fff" : "")}</div>`, false);
    m.querySelector("#k-prof").onclick = () => bukaProfil();
    m.querySelector("#k-ok").onclick = async () => {
      m.remove();
      if (h.dipecat) { keluarKlub("pecat"); return; }
      KAR.musimBaruKlub(); try { await post("/api/musim_baru", {}); } catch (e) { /* abaikan */ } KAR.simpan(); location.reload();
    };
  }

  /* ------------------------------------------------ layar tanpa klub */
  let ligaFilter = "semua";
  function layarTanpaKlub(pesan) {
    document.querySelectorAll(".k-modal").forEach((x) => x.remove());
    const m = modal("", false); const box = m.firstElementChild;
    function gambar(info) {
      const rep = Math.round(K.manajer.rep), semua = KAR.klubDunia(K).filter((c) => c.id !== K.klub);
      const buka = semua.map((c) => ({ c, p: KAR.pintuTerbuka(c) })).filter((x) => x.p && (ligaFilter === "semua" || x.c.liga === ligaFilter)).sort((a, b) => b.c.rep - a.c.rep);
      const tutupN = semua.length - semua.filter((c) => KAR.pintuTerbuka(c)).length;
      box.innerHTML = `<div style="display:flex;gap:12px;align-items:center"><img src="${fotoSrc(K.manajer.foto)}" style="width:56px;height:56px;image-rendering:pixelated;border-radius:8px;border:1px solid #34496d"><div><h2 style="margin:0;color:#fff">${esc(K.manajer.nama)} · Tanpa klub</h2><div style="font-size:13px;color:#8ea0bd">Reputasi ${rep} (${labelRep(rep)}) ${bar(rep)} · Musim ${K.musim}/${K.musim + 1}, pekan ${K.minggu}/38</div></div></div>
        ${pesan ? `<p style="color:#f5c542;margin:12px 0 0">${esc(pesan)}</p>` : ""}${info ? `<p style="color:#9fe6b0;margin:6px 0 0">${esc(info)}</p>` : ""}
        <h3 style="color:#fff;margin:16px 0 6px;font-size:15px">Tawaran masuk (${K.tawaran.length})</h3>
        ${K.tawaran.length ? K.tawaran.map((t, i) => { const c = KAR.klubDari(K, t.klubId); return `<div style="display:flex;align-items:center;gap:10px;padding:8px 10px;background:#14213d;border:1px solid #2a3d63;border-radius:8px;margin:5px 0"><div style="flex:1"><b style="color:#fff">${esc(c.nama)}</b><div style="font-size:12px;color:#8ea0bd">${DUNIA[c.liga].nama} · OVR ${c.rt} · gengsi ${c.rep}</div></div>${tombol("t" + i, "Terima", "background:#12a57f;color:#fff;padding:7px 12px")}</div>`; }).join("") : '<div style="color:#8ea0bd;font-size:13px">Belum ada klub yang menawarimu. Tunggu pekan depan atau lamar klub yang membuka pintu.</div>'}
        <h3 style="color:#fff;margin:16px 0 6px;font-size:15px">Lamar klub (yang membuka pintu)</h3>
        <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:6px">${["semua", ...LIGA_KODE].map((l) => `<button data-lf="${l}" style="background:${l === ligaFilter ? "#173a27" : "#14213d"};color:${l === ligaFilter ? "#fff" : "#8ea0bd"};border:1px solid ${l === ligaFilter ? "#22c55e" : "#34496d"};border-radius:7px;padding:5px 9px;font-size:12px;cursor:pointer">${l === "semua" ? "Semua liga" : DUNIA[l].nama}</button>`).join("")}</div>
        <div style="max-height:240px;overflow:auto;border:1px solid #2a3d63;border-radius:8px">${buka.length ? buka.map((x, i) => `<div style="display:flex;align-items:center;gap:10px;padding:7px 10px;border-bottom:1px solid #16213a;font-size:14px"><span style="flex:1"><b style="color:#fff">${esc(x.c.nama)}</b> <span style="font-size:11px;color:#8ea0bd">${DUNIA[x.c.liga].nama}</span></span><span style="font-size:10px;padding:2px 6px;border-radius:5px;background:#2a3d63;color:#9fb3d6">${x.p === "lowongan" ? "LOWONGAN" : "TERTARIK PRESTASI"}</span><span style="font-size:12px;color:#8ea0bd;width:54px;text-align:right">${Math.round(KAR.peluang(x.c) * 100)}%</span>${tombol("l" + i, "Lamar", "background:#2f6fdb;color:#fff;padding:6px 11px")}</div>`).join("") : '<div style="padding:12px;color:#8ea0bd;font-size:13px">Tidak ada klub yang membuka pintu di liga ini.</div>'}</div>
        <div style="font-size:12px;color:#8ea0bd;margin-top:6px">${tutupN} klub tidak membuka pintu. Raih piala atau lencana manajer terbaik agar lebih banyak pintu terbuka. Klub yang memecat atau kamu tinggalkan terkunci sampai musim berakhir.</div>
        <div style="text-align:right;margin-top:14px">${tombol("k-prof", "Profil", GHOST)}${tombol("k-menu", "Menu utama", GHOST)}${tombol("k-tunggu", "Tunggu pekan depan ›")}</div>`;
      K.tawaran.forEach((t, i) => (box.querySelector("#t" + i).onclick = () => ambil(t.klubId)));
      buka.forEach((x, i) => (box.querySelector("#l" + i).onclick = () => { const r = KAR.lamar(x.c.id); KAR.simpan(); if (r.ok) ambil(x.c.id); else gambar(r.pesan); }));
      box.querySelectorAll("[data-lf]").forEach((b) => (b.onclick = () => { ligaFilter = b.dataset.lf; gambar(); }));
      box.querySelector("#k-prof").onclick = () => bukaProfil(); box.querySelector("#k-menu").onclick = () => (location.href = "index.html");
      box.querySelector("#k-tunggu").onclick = () => { const r = KAR.tungguPekan(); KAR.simpan(); gambar(r === "musim" ? `Musim baru dimulai (${K.musim}/${K.musim + 1}). Semua klub kembali bisa dilamar.` : `Pekan ${K.minggu}: pasar manajer diperbarui.`); };
    }
    async function ambil(id) {
      box.innerHTML = '<p style="color:#fff">Menyiapkan klub dan skuad…</p>';
      KAR.ambilJabatan(id);
      try { await fetch("/api/skuad_baru", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(KAR.paramSkuad()) }); } catch (e) { /* abaikan */ }
      location.reload();
    }
    gambar();
  }

  /* ------------------------------------------------ profil manajer */
  window.bukaProfil = bukaProfil;
  function bukaProfil() {
    const man = K.manajer, c = KAR.klubSaya();
    const fav = Object.entries(man.formasi).sort((a, b) => b[1] - a[1]).slice(0, 3), jml = Object.values(man.formasi).reduce((a, b) => a + b, 0);
    const lencana = man.badge.map((b) => `<span title="${esc(b.klub)} ${b.musim}" style="display:inline-block;margin:3px;padding:6px 10px;border-radius:8px;font-size:12px;font-weight:700;${b.jenis === "dunia" ? "background:#4a3a08;color:#ffd75e;border:1px solid #c9a227" : "background:#16294a;color:#9ec1ff;border:1px solid #2f6fdb"}">🏅 Manajer Terbaik ${b.jenis === "dunia" ? "Dunia" : DUNIA[b.jenis].nama} ${b.musim}</span>`).join("");
    const m = modal("");
    const g = () => {
      m.firstElementChild.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0;color:#fff">Profil manajer</h2><button id="p-x" style="background:none;border:0;color:#8ea0bd;font-size:22px;cursor:pointer">×</button></div>
      <div style="display:flex;gap:14px;align-items:center;margin:12px 0"><img id="p-av" src="${fotoSrc(man.foto)}" style="width:84px;height:84px;image-rendering:pixelated;object-fit:cover;border-radius:10px;border:1px solid #34496d">
        <div style="flex:1"><input id="p-nama" value="${esc(man.nama)}" maxlength="24" style="width:100%;background:#14213d;color:#fff;border:1px solid #34496d;border-radius:8px;padding:8px 10px;font-size:16px;font-weight:700">
        <div style="font-size:13px;margin-top:6px;color:#8ea0bd">Reputasi ${Math.round(man.rep)} · ${labelRep(man.rep)} ${bar(man.rep, 110)}</div>
        <div style="font-size:13px;color:#8ea0bd">Klub saat ini: <b style="color:#fff">${c ? esc(c.nama) + " (" + DUNIA[c.liga].nama + ")" : "Tanpa klub"}</b></div></div></div>
      <div style="margin-bottom:8px">${Array.from({ length: 8 }, (_, i) => `<img data-av="av${i}" src="${avatar(i)}" style="display:inline-block;width:36px;height:36px;image-rendering:pixelated;border-radius:6px;margin:2px;cursor:pointer;border:2px solid ${man.foto === "av" + i ? "#22c55e" : "transparent"}">`).join("")}<label style="display:inline-block;margin-left:6px;padding:7px 10px;background:#2a3d63;border:1px solid #2f4468;border-radius:8px;font-size:12px;cursor:pointer">Unggah foto<input id="p-up" type="file" accept="image/*" style="display:none"></label></div>
      <h3 style="color:#fff;font-size:14px;margin:14px 0 4px">Susunan favorit</h3>
      <div>${fav.length ? fav.map(([f, n]) => `<span style="display:inline-block;margin:3px;padding:8px 12px;background:#14213d;border:1px solid #2a3d63;border-radius:8px"><b style="color:#fff;font-size:16px">${esc(f.split(" ")[0])}</b> <span style="font-size:11px;color:#8ea0bd">${Math.round((n / jml) * 100)}% · ${n} laga</span></span>`).join("") : '<span style="color:#8ea0bd;font-size:13px">Belum ada laga dimainkan.</span>'}</div>
      <h3 style="color:#fff;font-size:14px;margin:14px 0 4px">Lencana</h3><div>${lencana || '<span style="color:#8ea0bd;font-size:13px">Belum ada. Menjuarai liga atau jauh melampaui target memberi lencana manajer terbaik; lencana membuat klub besar tertarik.</span>'}</div>
      <h3 style="color:#fff;font-size:14px;margin:14px 0 4px">Piala (${man.trofi.length})</h3><div style="font-size:13px">${man.trofi.length ? man.trofi.map((t) => `🏆 ${esc(t.klub)} — ${DUNIA[t.liga].nama} ${t.musim}/${t.musim + 1}`).join("<br>") : '<span style="color:#8ea0bd">Belum ada.</span>'}</div>
      <h3 style="color:#fff;font-size:14px;margin:14px 0 4px">Riwayat klub</h3><div style="font-size:13px;color:#8ea0bd">${man.riwayat.slice().reverse().map((r) => `${esc(r.klub)} — ${esc(r.hasil)} (musim ${r.musim})`).join("<br>")}</div>
      ${K.klub && K.tawaran.length ? `<h3 style="color:#fff;font-size:14px;margin:14px 0 4px">Tawaran klub lain</h3>${K.tawaran.map((t, i) => { const q = KAR.klubDari(K, t.klubId); return `<div style="display:flex;align-items:center;gap:10px;padding:6px 10px;background:#14213d;border:1px solid #2a3d63;border-radius:8px;margin:4px 0"><span style="flex:1"><b style="color:#fff">${esc(q.nama)}</b> <span style="font-size:11px;color:#8ea0bd">${DUNIA[q.liga].nama} · OVR ${q.rt}</span></span>${tombol("o" + i, "Pindah", "background:#2f6fdb;color:#fff;padding:6px 11px")}</div>`; }).join("")}` : ""}
      <div style="text-align:right;margin-top:16px">${K.klub ? tombol("p-mundur", "Mundur dari klub", "background:#2a1212;color:#f08a8a;border:1px solid #5a2a2a") : ""}${tombol("p-ok", "Selesai")}</div>`;
      const q = (s) => m.querySelector(s);
      q("#p-x").onclick = q("#p-ok").onclick = () => { man.nama = q("#p-nama").value.trim() || man.nama; KAR.simpan(); brand(); m.remove(); };
      q("#p-nama").onchange = (e) => { man.nama = e.target.value.trim() || man.nama; KAR.simpan(); brand(); };
      m.querySelectorAll("[data-av]").forEach((i) => (i.onclick = () => { man.nama = q("#p-nama").value.trim() || man.nama; man.foto = i.dataset.av; KAR.simpan(); brand(); g(); }));
      q("#p-up").onchange = (e) => {
        const f = e.target.files[0]; if (!f) return; const rd = new FileReader();
        rd.onload = () => { const im = new Image(); im.onload = () => { const c2 = document.createElement("canvas"); c2.width = c2.height = 96; const x = c2.getContext("2d"), s = Math.min(im.width, im.height); x.drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, 96, 96); man.foto = c2.toDataURL("image/jpeg", 0.8); man.nama = q("#p-nama").value.trim() || man.nama; KAR.simpan(); brand(); g(); }; im.src = rd.result; };
        rd.readAsDataURL(f);
      };
      if (K.klub) { K.tawaran.forEach((t, i) => { const b = q("#o" + i); if (b) b.onclick = async () => { b.disabled = true; KAR.ambilJabatan(t.klubId); try { await fetch("/api/skuad_baru", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(KAR.paramSkuad()) }); } catch (er) { /* abaikan */ } location.reload(); }; }); const mu = q("#p-mundur"); if (mu) mu.onclick = () => window.mundurDariKlub(); }
    };
    g();
  }

  /* ------------------------------------------------ mulai */
  document.addEventListener("DOMContentLoaded", () => {
    const bar2 = $("btn-continue").parentElement;
    const b = document.createElement("button"); b.title = "Profil manajer"; b.onclick = bukaProfil;
    b.className = "h-11 px-3 bg-obsidian-850 hover:bg-obsidian-800 border border-hairline rounded-[2px] text-slate-300 hover:text-white transition flex items-center gap-1.5 text-xs font-semibold";
    b.innerHTML = '<img id="prof-av" style="width:24px;height:24px;image-rendering:pixelated;border-radius:3px"><span class="hidden sm:inline font-display uppercase tracking-wider text-sm">Profil</span>';
    bar2.insertBefore(b, bar2.firstChild); b.querySelector("img").src = fotoSrc(K.manajer.foto);
    const sb = document.getElementById("slot-badge"); if (sb) sb.style.display = "none";
    if (!K.klub) setTimeout(() => layarTanpaKlub("Kamu belum memiliki klub."), 400);
    else { brand(); setTimeout(() => { const me = leagueTable.find((t) => t.isUser); if (me && me.played >= KAR.total(K.liga) && !K.dipilihAkhir) { /* musim selesai tapi belum dikonfirmasi */ } }, 800); }
  });
})();
