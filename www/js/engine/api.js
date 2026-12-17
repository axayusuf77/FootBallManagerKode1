/* Router API Lokal (menggantikan server.py sepenuhnya di Browser, Capacitor Android, dan Node.js). */
(function (root) {
  "use strict";

  const isNode = typeof require === "function" && typeof module !== "undefined" && module.exports;
  const MS = isNode ? require("./match_sim.js") : root.FM_SIM;
  const SK = isNode ? require("./skuad.js") : root.FM_SKUAD;
  const EK = isNode ? require("./ekonomi.js") : root.FM_EKONOMI;
  const PRNG = isNode ? require("./prng.js") : root.FM_PRNG;
  const STG = isNode ? require("./storage.js") : root.FM_STORAGE;
  const SeededRNG = PRNG.SeededRNG;
  const storage = STG.storage;

  const STATE = { match: null, slot: null };
  let FORMASI_BAWAAN = new Set();
  let _readyPromise = null;
  let _duniaLoaded = false;
  let _duniaPromise = null;

  function bacaSimpanan(slot = null) {
    return storage.getSync(storage.simpananKey(slot), {}) || {};
  }

  function tulisSimpanan(d, slot = null) {
    storage.setSync(storage.simpananKey(slot), d || {});
  }

  function _slotsOk(slots) {
    if (!Array.isArray(slots) || slots.length !== 11) return "Formasi harus berisi tepat 11 pemain.";
    if (slots.some((s) => !MS.STORE.POSISI[s])) return "Ada posisi yang tidak dikenal.";
    if (slots.filter((s) => s === "GK").length !== 1) return "Harus ada tepat 1 kiper.";
    const lini = slots.map((s) => MS.STORE.POSISI[s].lini);
    if (lini.filter((l) => l === "def").length < 2 || lini.filter((l) => l === "att").length < 1) {
      return "Minimal 2 pemain belakang dan 1 penyerang.";
    }
    return null;
  }

  function pasangKustom() {
    for (const nama of Object.keys(MS.STORE.FORMASI)) {
      if (!FORMASI_BAWAAN.has(nama)) delete MS.STORE.FORMASI[nama];
    }
    const fk = bacaSimpanan().formasi_kustom || {};
    for (const [nama, slots] of Object.entries(fk)) {
      if (!FORMASI_BAWAAN.has(nama) && _slotsOk(slots) === null) {
        MS.STORE.FORMASI[nama] = slots.slice();
      }
    }
  }

  function pilihSlot(n) {
    n = [1, 2, 3].includes(Number(n)) ? Number(n) : 1;
    storage.setSlot(n);
    if (STATE.slot !== n) {
      STATE.slot = n;
      pasangKustom();
    }
    return n;
  }

  function slotAda(n) {
    return SK.ada(n);
  }

  function apiSlots() {
    return { slots: [1, 2, 3].map((n) => ({ slot: n, ada: slotAda(n) })) };
  }

  function slotHapus(b) {
    const n = parseInt(b.slot, 10);
    if (![1, 2, 3].includes(n)) throw new Error("Slot tidak dikenal.");
    storage.deleteSync(storage.skuadKey(n));
    storage.deleteSync(storage.simpananKey(n));
    try {
      if (typeof localStorage !== "undefined") localStorage.setItem(`fm-slot-${n}-deleted`, "1");
    } catch (e) { /* abaikan */ }
    if (STATE.slot === n) pasangKustom();
    return { ok: true };
  }

  function formasiKustom(b) {
    const nama = String(b.nama || "").trim().replace(/\s+/g, " ").slice(0, 24);
    let slots = b.slots;
    if (!nama) throw new Error("Beri nama formasi.");
    if (FORMASI_BAWAAN.has(nama)) throw new Error("Nama itu dipakai formasi bawaan.");
    const err = _slotsOk(slots);
    if (err) throw new Error(err);
    const urut = { GK: 0, def: 1, mid: 2, att: 3 };
    slots = slots.slice().sort((a, c) => {
      const ua = a === "GK" ? 0 : urut[MS.STORE.POSISI[a].lini];
      const uc = c === "GK" ? 0 : urut[MS.STORE.POSISI[c].lini];
      return ua - uc;
    });
    const d = bacaSimpanan();
    d.formasi_kustom = d.formasi_kustom || {};
    const k = d.formasi_kustom;
    if (k[nama] && JSON.stringify(k[nama]) !== JSON.stringify(slots)) {
      if (d.peran) delete d.peran[nama];
      if (SK.ada() && MS.STORE.FORMASI[nama]) SK.simpanSusunan(nama, null);
    }
    if (Object.keys(k).length >= 12 && !k[nama]) throw new Error("Maksimal 12 formasi buatan sendiri.");
    k[nama] = slots;
    tulisSimpanan(d);
    MS.STORE.FORMASI[nama] = slots;
    return { ok: true, nama };
  }

  function formasiHapus(b) {
    const nama = b.nama;
    const d = bacaSimpanan();
    if (!d.formasi_kustom || !d.formasi_kustom[nama]) throw new Error("Bukan formasi buatan sendiri.");
    delete d.formasi_kustom[nama];
    if (d.peran) delete d.peran[nama];
    tulisSimpanan(d);
    delete MS.STORE.FORMASI[nama];
    return { ok: true };
  }

  function info() {
    const posisiLini = {};
    for (const [k, v] of Object.entries(MS.STORE.POSISI)) posisiLini[k] = v.lini;
    return {
      formasi: Object.keys(MS.STORE.FORMASI),
      mentalitas: Object.keys(MS.MENTALITAS),
      fokus_serang: Object.entries(MS.FOKUS_SERANG).map(([k, v]) => ({ id: k, nama: v.label })),
      gaya_umpan: Object.entries(MS.GAYA_UMPAN).map(([k, v]) => ({ id: k, nama: v.label })),
      pressing: Object.entries(MS.PRESSING_CFG).map(([k, v]) => ({ id: k, nama: v.label })),
      posisi: posisiLini,
      formasi_slot: MS.STORE.FORMASI,
      formasi_bawaan: [...FORMASI_BAWAAN].sort(),
      peran: MS.STORE.PERAN,
      simpanan: bacaSimpanan(),
      skuad: { ada: SK.ada(), rata: SK.ada() ? SK.rataMain(SK.muat()) : null },
    };
  }

  function _ada() {
    if (!SK.ada()) SK.buatBaru(65, new SeededRNG());
  }

  function skillInfo(r, p, k, v) {
    const sd = MS.STORE.SKILL[k];
    if (!sd) return null;
    const lv = r.skill[k];
    const acuan = sd.stat_acuan || [];
    const nilai = acuan.reduce((s, a) => s + (r.stat[a] || 0), 0) / Math.max(1, acuan.length);
    return {
      id: k,
      nama: sd.nama,
      jenis: sd.jenis,
      kelompok: sd.kelompok,
      level: p.levelSkill(k),
      level_dasar: v,
      efek: sd.efek,
      desk: sd.desk,
      xp: Number((((r.skill_xp && r.skill_xp[k]) || 0.0)).toFixed(2)),
      butuh: SK.XP_BUTUH[lv + 1] || null,
      ambang: lv < 5 ? MS.AMBANG_BINTANG[lv] : null,
      nilai: Math.round(nilai),
      acuan,
    };
  }

  function skuadPenuh() {
    _ada();
    const d = EK.muat();
    const simp = bacaSimpanan();
    const out = d.pemain.map((r) => {
      const p = SK._pemain(r);
      const ovr = Math.round(p.rating(r.pos));
      const rec = SK.rekomendasiSkillLatih(r, (simp.auto_latih && simp.auto_latih.fokus) || "posisi");
      const autoPeranKey = MS.autoPeranPemain(r, r.pos);
      const autoPeranNama = (MS.STORE.PERAN.peran[autoPeranKey] || {}).nama || r.pos;
      return {
        nama: r.nama,
        negara: r.negara || "ID",
        negara_nama: (EK.NEGARA[r.negara || "ID"] || ["Indonesia"])[0],
        nilai: EK.nilaiPasar(ovr, r.umur),
        gaji: EK.gajiMingguan(ovr),
        kontrak: r.kontrak === undefined ? 2 : r.kontrak,
        pinjaman: r.pinjaman || null,
        moral: Math.round(r.moral ?? 75),
        karir_laga: (r.karir_laga || 0) + (r.laga || 0),
        karir_gol: (r.karir_gol || 0) + (r.gol || 0),
        karir_assist: (r.karir_assist || 0) + (r.assist || 0),
        umur: r.umur,
        pos: r.pos,
        ovr,
        peran_auto: autoPeranKey,
        peran_auto_nama: autoPeranNama,
        instruksi: (simp.instruksi && simp.instruksi[r.nama]) || { tembak_mode: "normal", gerak_mode: "normal", target_utama: simp.taktik?.target_pemain === r.nama },
        kondisi: Math.round(r.kondisi),
        cedera: r.cedera,
        laga: r.laga,
        menit: r.menit,
        gol: r.gol,
        assist: r.assist,
        tembak: r.tembak,
        tepat: r.tepat,
        pas: r.pas,
        ok: r.ok,
        rebut: r.rebut,
        kuning: r.kuning,
        merah: r.merah,
        kon: r.kon,
        sen: r.sen || 0,
        km: r.km || 0,
        akrab: r.akrab || {},
        skill: Object.entries(r.skill || {}).map(([k, v]) => skillInfo(r, p, k, v)).filter(Boolean),
        bisa_latih: r.latih_laga !== r.laga,
        rekomendasi_latih: rec ? { id: rec.sid, nama: rec.sd.nama, biaya: rec.biaya, level: rec.lv + 1, langsung_naik: rec.xp + 1 >= rec.butuh - 1e-6 } : null,
        stat: Object.fromEntries(Object.entries(r.stat).map(([k, v]) => [k, Math.round(v)])),
      };
    });
    const katalog = Object.entries(MS.STORE.SKILL).map(([k, v]) => ({
      id: k, nama: v.nama, jenis: v.jenis, kelompok: v.kelompok, gk: v.gk, acuan: v.stat_acuan, desk: v.desk,
    }));
    const syarat = {};
    MS.AMBANG_BINTANG.forEach((t, i) => { syarat[i + 1] = t; });
    return {
      nama: d.nama,
      pemain: out,
      katalog,
      syarat,
      kas: d.kas,
      jumlah: d.pemain.length,
      maks: EK.MAKS_SKUAD,
      fasilitas: d.fasilitas || { stadion: 1, latihan: 1, akademi: 1 },
      auto_latih: simp.auto_latih || { aktif: false, fokus: "posisi", simpanKasMin: 1_000_000 },
    };
  }

  function peranSimpan(b) {
    const f = b.formasi, idx = parseInt(b.idx, 10), kunci = b.peran;
    if (!MS.STORE.FORMASI[f] || !(idx >= 0 && idx < MS.STORE.FORMASI[f].length)) {
      throw new Error("Posisi tidak valid.");
    }
    if (kunci) {
      const r = MS.STORE.PERAN.peran[kunci];
      if (!r || !(r.untuk || []).includes(MS.STORE.FORMASI[f][idx])) {
        throw new Error("Peran tidak cocok untuk posisi ini.");
      }
    }
    const d = bacaSimpanan();
    d.peran = d.peran || {};
    d.peran[f] = d.peran[f] || {};
    if (kunci) d.peran[f][String(idx)] = kunci;
    else delete d.peran[f][String(idx)];
    tulisSimpanan(d);
    return { ok: true };
  }

  function autoPeranReset(b) {
    const f = b.formasi;
    const d = bacaSimpanan();
    if (f && d.peran) delete d.peran[f];
    else d.peran = {};
    tulisSimpanan(d);
    if (STATE.match && (!f || STATE.match.tim[0].formasi === f)) {
      STATE.match.tim[0].main.forEach((_, idx) => STATE.match.gantiPeran(0, idx, "auto"));
    }
    return { ok: true, state: STATE.match ? STATE.match.snapshot() : null };
  }

  function instruksiSimpan(b) {
    const nama = b.nama;
    if (!nama) throw new Error("Nama pemain wajib diisi.");
    const d = bacaSimpanan();
    d.instruksi = d.instruksi || {};
    const inst = {
      tembak_mode: b.tembak_mode || "normal",
      gerak_mode: b.gerak_mode || "normal",
      target_utama: !!b.target_utama,
    };
    if (inst.target_utama) {
      for (const k of Object.keys(d.instruksi)) d.instruksi[k].target_utama = false;
      d.taktik = d.taktik || {};
      d.taktik.target_pemain = nama;
    } else if (d.taktik && d.taktik.target_pemain === nama) {
      d.taktik.target_pemain = "";
    }
    d.instruksi[nama] = inst;
    tulisSimpanan(d);
    return { ok: true, instruksi: inst, target_pemain: (d.taktik && d.taktik.target_pemain) || "" };
  }

  function taktikSimpan(b) {
    const d = bacaSimpanan();
    d.taktik = Object.assign({
      fokus_serang: "seimbang",
      gaya_umpan: "campuran",
      pressing: "sedang",
      target_pemain: "",
      eksekutor: { penalti: "", bebas: "", sudut: "" },
    }, d.taktik || {}, b || {});
    if (b.eksekutor && typeof b.eksekutor === "object") {
      d.taktik.eksekutor = Object.assign({ penalti: "", bebas: "", sudut: "" }, d.taktik.eksekutor || {}, b.eksekutor);
    }
    if (b.target_pemain !== undefined) {
      d.instruksi = d.instruksi || {};
      for (const k of Object.keys(d.instruksi)) d.instruksi[k].target_utama = false;
      if (b.target_pemain) {
        d.instruksi[b.target_pemain] = Object.assign({ tembak_mode: "normal", gerak_mode: "normal" }, d.instruksi[b.target_pemain] || {}, { target_utama: true });
      }
    }
    tulisSimpanan(d);
    return { ok: true, taktik: d.taktik };
  }

  function autoLatihSet(b) {
    const d = bacaSimpanan();
    d.auto_latih = {
      aktif: !!b.aktif,
      fokus: b.fokus || "posisi",
      simpanKasMin: Number(b.simpanKasMin ?? 1_000_000),
    };
    tulisSimpanan(d);
    return { ok: true, auto_latih: d.auto_latih };
  }

  function mulai(b) {
    const rng = new SeededRNG(b.seed);
    const f1 = b.formasi_tuan || "4-3-3";
    let f2 = b.formasi_tamu || "4-4-2";
    if (!MS.STORE.FORMASI[f1]) throw new Error("Formasi tidak dikenal.");
    if (!MS.STORE.FORMASI[f2]) f2 = "4-4-2";
    const r1 = Number(b.rata_tuan || 65);
    const r2 = Number(b.rata_tamu || 65);
    if (!SK.ada()) SK.buatBaru(r1, rng);
    const dSk = SK.muat();
    const h = SK.bangunTim(dSk, f1, b.mentalitas_tuan || "seimbang");
    h.kemistri_xi = SK.hitungKemistriXI(dSk, h.main.map((p) => p.nama)).skor;
    const a = (b.klub_tamu ? SK.timKlub(b.klub_tamu, f2, b.mentalitas_tamu || "seimbang") : null)
      || MS.buatTim(b.nama_tamu || "Merapi United", f2, r2, rng, b.mentalitas_tamu || "seimbang", b.pool_tamu || null);

    const simp = bacaSimpanan();
    const simpTak = simp.taktik || {};
    h.tempo = Math.max(1, Math.min(5, parseInt(b.tempo_tuan ?? 3, 10)));
    h.garis = Math.max(1, Math.min(5, parseInt(b.garis_tuan ?? 3, 10)));
    h.fokus_serang = b.fokus_serang || simpTak.fokus_serang || "seimbang";
    h.gaya_umpan = b.gaya_umpan || simpTak.gaya_umpan || "campuran";
    h.pressing = b.pressing || simpTak.pressing || "sedang";
    h.target_pemain = b.target_pemain !== undefined ? (b.target_pemain || "") : (simpTak.target_pemain || "");
    h.eksekutor = Object.assign({ penalti: "", bebas: "", sudut: "" }, simpTak.eksekutor || {}, b.eksekutor || {});

    a.tempo = Math.max(1, Math.min(5, parseInt(b.tempo_tamu ?? 3, 10)));
    a.garis = Math.max(1, Math.min(5, parseInt(b.garis_tamu ?? 3, 10)));
    if (b.nama_tuan) h.nama = String(b.nama_tuan).slice(0, 40);
    if (b.nama_tamu) a.nama = String(b.nama_tamu).slice(0, 40);

    // Pulihkan instruksi per-pemain
    const simpInst = simp.instruksi || {};
    for (const p of h.main.concat(h.bangku)) {
      const sv = simpInst[p.nama];
      if (sv) {
        p.instruksi = {
          tembak_mode: sv.tembak_mode || "normal",
          gerak_mode: sv.gerak_mode || "normal",
          target_utama: !!sv.target_utama || p.nama === h.target_pemain,
        };
      } else if (p.nama === h.target_pemain) {
        p.instruksi = { tembak_mode: "normal", gerak_mode: "normal", target_utama: true };
      }
    }

    const m = new MS.Pertandingan(h, a, rng);
    const savedRoles = (simp.peran && simp.peran[f1]) || {};
    for (const [idx, kunci] of Object.entries(savedRoles)) {
      try { m.gantiPeran(0, parseInt(idx, 10), kunci); } catch (e) { /* abaikan */ }
    }
    m.log = m.log.filter((e) => e.jenis !== "taktik");
    m.auto_ganti = [false, true];
    m.disimpan = false;
    m.is_cup = !!b.is_cup;
    if (b.tandang) m.kandang = -1;
    STATE.match = m;
    return m.snapshot();
  }

  function langkah(b) {
    const m = STATE.match;
    if (!m) throw new Error("Belum ada pertandingan. Klik Mulai dulu.");
    const n = Math.max(1, Math.min(parseInt(b.n || 1, 10), 90));
    const events = [];
    let kuasa = null, zona = null, npas = 3;
    for (let i = 0; i < n; i++) {
      if (m.menit >= 90) break;
      const r = m.langkah();
      events.push(...r.events);
      kuasa = r.kuasa; zona = r.zona; npas = r.npas;
    }
    return { events, kuasa, zona, npas, state: m.snapshot() };
  }

  function ganti(b) {
    const m = STATE.match;
    if (!m) throw new Error("Belum ada pertandingan.");
    const hasil = m.gantiManual(0, parseInt(b.keluar, 10), parseInt(b.masuk, 10));
    if (typeof hasil === "string") throw new Error(hasil);
    return { events: [hasil], state: m.snapshot() };
  }

  function mentalitas(b) {
    const m = STATE.match;
    if (!m) throw new Error("Belum ada pertandingan.");
    const hasil = m.setMentalitas(0, b.mentalitas);
    if (typeof hasil === "string") throw new Error(hasil);
    return { events: hasil ? [hasil] : [], state: m.snapshot() };
  }

  function taktik(b) {
    const m = STATE.match;
    if (!m) throw new Error("Belum ada pertandingan.");
    const hasil = m.setTaktik(0, b.tempo, b.garis, {
      fokus_serang: b.fokus_serang,
      gaya_umpan: b.gaya_umpan,
      pressing: b.pressing,
      target_pemain: b.target_pemain,
      eksekutor: b.eksekutor,
    });
    // Simpan pilihan taktik lanjutan agar terbawa ke laga berikutnya
    taktikSimpan({
      fokus_serang: m.tim[0].fokus_serang,
      gaya_umpan: m.tim[0].gaya_umpan,
      pressing: m.tim[0].pressing,
      target_pemain: m.tim[0].target_pemain,
      eksekutor: m.tim[0].eksekutor,
    });
    return { events: hasil ? [hasil] : [], state: m.snapshot() };
  }

  function teamTalk(b) {
    const m = STATE.match;
    if (!m) throw new Error("Belum ada pertandingan.");
    const hasil = m.setTeamTalk(0, (b && b.mode) || "semangati");
    if (typeof hasil === "string") throw new Error(hasil);
    return { events: [hasil], state: m.snapshot() };
  }

  function instruksiLive(b) {
    const m = STATE.match;
    if (!m) throw new Error("Belum ada pertandingan.");
    const idx = parseInt(b.idx, 10);
    const p = m.tim[0].main[idx];
    if (!p) throw new Error("Pemain tidak valid.");
    const hasil = m.setInstruksi(0, idx, b);
    if (typeof hasil === "string") throw new Error(hasil);
    instruksiSimpan({ nama: p.nama, tembak_mode: b.tembak_mode, gerak_mode: b.gerak_mode, target_utama: b.target_utama });
    return { events: [hasil], state: m.snapshot() };
  }

  function peranLive(b) {
    const m = STATE.match;
    if (!m) throw new Error("Belum ada pertandingan.");
    const idx = parseInt(b.idx, 10);
    const hasil = m.gantiPeran(0, idx, b.peran);
    if (typeof hasil === "string") throw new Error(hasil);
    const d = bacaSimpanan();
    d.peran = d.peran || {};
    d.peran[m.tim[0].formasi] = d.peran[m.tim[0].formasi] || {};
    if (m.tim[0].main[idx].peran) d.peran[m.tim[0].formasi][String(idx)] = m.tim[0].main[idx].peran;
    else delete d.peran[m.tim[0].formasi][String(idx)];
    tulisSimpanan(d);
    return { events: [hasil], state: m.snapshot() };
  }

  function selesai(b) {
    const m = STATE.match;
    if (!m || m.menit < 90) throw new Error("Pertandingan belum selesai.");
    if (m.disimpan) return { sudah: true };
    const hasil = SK.selesai(m, b.pemain || {});
    m.disimpan = true;
    const simp = bacaSimpanan();
    EK.setelahLaga(m, hasil, null, simp.auto_latih || null, { isCup: m.is_cup || !!(b && b.is_cup) });
    return hasil;
  }

  function skuadBaru(b) {
    SK.hapus();
    try {
      if (typeof localStorage !== "undefined") localStorage.removeItem(`fm-slot-${storage.getSlot()}-deleted`);
    } catch (e) { /* abaikan */ }
    if (b && b.rata) {
      MS.STORE.POOL_AKTIF = b.pool || null;
      const d = (b.klub_id ? SK.buatDariKlub(b.klub_id, b.pool || null, b.kas) : null)
        || SK.buatBaru(Number(b.rata), new SeededRNG(), b.nama || null, b.pool || null, b.bintang || null, b.kas);
      EK.pastikan(d);
      SK.simpan(d);
    }
    return { ok: true };
  }

  function musimBaru() {
    const d = SK.muat();
    if (d) {
      const rep = SK.tutupMusimPemain(d, new SeededRNG());
      if (rep.pensiun.length) {
        EK._pesan(d, "MANAJEMEN & KEUANGAN", "Pemain Pensiun Akhir Musim", "Direktur Olahraga",
          "Pensiun: " + rep.pensiun.map((x) => `${x.nama} (${x.pos}, ${x.umur} th)`).join(", ") + ".");
      }
      if (rep.kembaliPinjaman.length) {
        EK._pesan(d, "TRANSFER", "Akhir Masa Peminjaman", "Direktur Olahraga",
          "Kembali ke klub asal: " + rep.kembaliPinjaman.map((x) => `${x.nama} → ${x.asal}`).join(", ") + ".");
      }
      if (rep.habisKontrak.length) {
        EK._pesan(d, "MANAJEMEN & KEUANGAN", "Kontrak Pemain Habis!", "Direktur Olahraga",
          "Segera perpanjang kontrak pemain berikut di profilnya: " + rep.habisKontrak.join(", ") + ".");
      }
      EK._pesan(d, "SKILLING & AKADEMI", "Lulusan Akademi Muda Baru", "Kepala Akademi Muda",
        `Ada ${(d.akademi || []).length} pemain muda baru di Akademi Muda siap dipromosikan ke tim utama!`);
      SK.simpan(d);
    }
    return { ok: true };
  }

  function saveExport(slotParam) {
    const n = slotParam ? parseInt(slotParam, 10) : storage.getSlot();
    const s = [1, 2, 3].includes(n) ? n : 1;
    let kar = null, meta = null, hubOld = null;
    try {
      if (typeof localStorage !== "undefined") {
        kar = JSON.parse(localStorage.getItem(`fm-kar2-${s}`) || "null");
        meta = JSON.parse(localStorage.getItem(`fm-slot-meta-${s}`) || "null");
        hubOld = JSON.parse(localStorage.getItem(s === 1 ? "fm-karier-v1" : `fm-karier-s${s}`) || "null");
      }
    } catch (_) {}
    return {
      format: "ppm-save-v2",
      exportedAt: new Date().toISOString(),
      slot: s,
      skuad: storage.getSync(storage.skuadKey(s), null),
      simpanan: storage.getSync(storage.simpananKey(s), null),
      karier: kar,
      meta,
      hubOld,
    };
  }

  function saveImport(b) {
    const payload = b && b.data ? b.data : b;
    if (!payload || payload.format !== "ppm-save-v2" || !payload.skuad || !Array.isArray(payload.skuad.pemain)) {
      throw new Error("Format berkas save tidak valid (harus hasil ekspor Pixel Pitch Manager).");
    }
    const n = parseInt(b.slot || payload.slot || storage.getSlot(), 10);
    const s = [1, 2, 3].includes(n) ? n : 1;
    storage.setSlot(s);
    storage.setSync(storage.skuadKey(s), payload.skuad);
    storage.setSync(storage.simpananKey(s), payload.simpanan || {});
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.removeItem(`fm-slot-${s}-deleted`);
        if (payload.karier) localStorage.setItem(`fm-kar2-${s}`, JSON.stringify(payload.karier));
        if (payload.meta) localStorage.setItem(`fm-slot-meta-${s}`, JSON.stringify(payload.meta));
        if (payload.hubOld) localStorage.setItem(s === 1 ? "fm-karier-v1" : `fm-karier-s${s}`, JSON.stringify(payload.hubOld));
      }
    } catch (_) {}
    pasangKustom();
    return { ok: true, slot: s, klub: payload.skuad.nama || "Klub" };
  }

  function handleRequest(method, rawUrl, body = {}) {
    const [path, queryStr] = rawUrl.split("?");
    const params = new URLSearchParams(queryStr || "");
    pilihSlot(storage.getSlot());

    if (method === "GET") {
      if (path === "/api/slots") return apiSlots();
      if (path === "/api/info") return info();
      if (path === "/api/susunan") return SK.susunanInfo(params.get("formasi") || "4-3-3");
      if (path === "/api/transfer") { _ada(); return EK.pasarJson(); }
      if (path === "/api/inbox") { _ada(); return EK.inboxJson(); }
      if (path === "/api/keuangan") { _ada(); return EK.keuanganJson(); }
      if (path === "/api/fasilitas") { _ada(); return EK.fasilitasJson(); }
      if (path === "/api/akademi") { _ada(); return EK.akademiJson(); }
      if (path === "/api/save_export") return saveExport(params.get("slot"));
      if (path === "/api/skuad") return skuadPenuh();
      if (path === "/api/riwayat") return SK.ringkasan();
      if (path === "/api/dunia_klub") {
        const kid = params.get("id");
        const c = kid ? SK.duniaKlub(kid) : null;
        return { klub: c ? { nama: c.nama, pemain: SK.rosterKlub(kid) } : null };
      }
      if (path === "/api/state") return { state: STATE.match ? STATE.match.snapshot() : null };
      throw Object.assign(new Error("tidak ditemukan"), { status: 404 });
    }

    const POST = {
      "/api/musim_baru": musimBaru,
      "/api/formasi_kustom": formasiKustom,
      "/api/formasi_hapus": formasiHapus,
      "/api/hari": () => { SK.hariLatihan(); return { ok: true }; },
      "/api/tawar": EK.tawar,
      "/api/pinjam": EK.pinjam,
      "/api/tebus_pinjaman": EK.tebusPinjaman,
      "/api/kontrak_perpanjang": EK.perpanjangKontrak,
      "/api/akademi_promosi": EK.promosiAkademi,
      "/api/fasilitas_upgrade": EK.upgradeFasilitas,
      "/api/hadiah_kompetisi": EK.hadiahKompetisi,
      "/api/save_import": saveImport,
      "/api/cari": EK.cari,
      "/api/tawaran_jual": EK.tawaranJual,
      "/api/jual": EK.jual,
      "/api/inbox_baca": EK.baca,
      "/api/skill": SK.latihSkill,
      "/api/latih_semua": SK.latihSemuaOtomatis,
      "/api/auto_latih_set": autoLatihSet,
      "/api/peran_simpan": peranSimpan,
      "/api/auto_peran": autoPeranReset,
      "/api/instruksi_simpan": instruksiSimpan,
      "/api/taktik_simpan": taktikSimpan,
      "/api/susunan": (b2) => SK.simpanSusunan(b2.formasi || "4-3-3", b2.nama),
      "/api/selesai": selesai,
      "/api/skuad_baru": skuadBaru,
      "/api/peran": peranLive,
      "/api/instruksi": instruksiLive,
      "/api/teamtalk": teamTalk,
      "/api/mulai": mulai,
      "/api/langkah": langkah,
      "/api/ganti": ganti,
      "/api/mentalitas": mentalitas,
      "/api/taktik": taktik,
      "/api/slot_hapus": slotHapus,
      "/api/state": () => ({ state: STATE.match ? STATE.match.snapshot() : null }),
    };
    const fn = POST[path];
    if (!fn) throw Object.assign(new Error("tidak ditemukan"), { status: 404 });
    return fn(body || {});
  }

  async function ensureDunia(fetchImpl) {
    if (_duniaLoaded) return true;
    if (_duniaPromise) return _duniaPromise;
    _duniaPromise = (async () => {
      try {
        // Coba baca cache terstruktur di storage (lebih cepat di Android WebView daripada fetch+parse ulang tiap halaman)
        const cached = storage.getSync("_cache_dunia_v1", null);
        if (cached && Object.keys(cached).length > 10) {
          SK.setDunia(cached);
          _duniaLoaded = true;
          return true;
        }
        const f = fetchImpl || (typeof window !== "undefined" && window._origFetch) || root.fetch.bind(root);
        const dunia = await f("data/dunia_pemain.json").then((r) => r.json());
        SK.setDunia(dunia);
        _duniaLoaded = true;
        try { if (storage._db) storage.setSync("_cache_dunia_v1", dunia); } catch (_) {}
        return true;
      } catch (e) {
        return false;
      }
    })();
    return _duniaPromise;
  }

  async function ensureReady(fetchImpl) {
    if (_readyPromise) return _readyPromise;
    _readyPromise = (async () => {
      await storage.init();
      const f = fetchImpl || root.fetch.bind(root);
      const [posisi, formasi, skill, peran] = await Promise.all([
        f("data/posisi.json").then((r) => r.json()),
        f("data/formasi.json").then((r) => r.json()),
        f("data/skill.json").then((r) => r.json()),
        f("data/peran.json").then((r) => r.json()),
      ]);
      MS.initData({ posisi, formasi, skill, peran });
      FORMASI_BAWAAN = new Set(Object.keys(formasi));

      // Jika sudah ada di cache IndexedDB, pasang instan; jika belum, unduh secara malas (lazy) di latar belakang
      const cached = storage.getSync("_cache_dunia_v1", null);
      if (cached && Object.keys(cached).length > 10) {
        SK.setDunia(cached);
        _duniaLoaded = true;
      }

      // Migrasikan save lama slot 1 (skuad.json & simpanan.json) jika slot 1 di IndexedDB masih kosong
      try {
        const slot1Deleted = typeof localStorage !== "undefined" && localStorage.getItem("fm-slot-1-deleted") === "1";
        if (!slot1Deleted && !storage.hasSync("skuad_1")) {
          const rSkuad = await f("data/skuad.json");
          if (rSkuad.ok) {
            const dSkuad = await rSkuad.json();
            if (dSkuad && dSkuad.pemain) storage.setSync("skuad_1", dSkuad);
          }
          const rSimp = await f("data/simpanan.json");
          if (rSimp.ok) {
            const dSimp = await rSimp.json();
            if (dSimp && !storage.hasSync("simpanan_1")) storage.setSync("simpanan_1", dSimp);
          }
        }
      } catch (e) { /* tidak masalah jika tidak ada seed */ }

      pilihSlot(storage.getSlot());
      pasangKustom();
    })();
    return _readyPromise;
  }

  function installFetchHook() {
    if (typeof window === "undefined" || !window.fetch || window._fmFetchHooked) return;
    const origFetch = window.fetch.bind(window);
    window._origFetch = origFetch;
    window._fmFetchHooked = true;
    window.fetch = async function (input, init) {
      const url = typeof input === "string" ? input : (input && input.url) || "";
      let path = url;
      try {
        if (/^https?:/i.test(url)) path = new URL(url).pathname + new URL(url).search;
      } catch (e) { /* abaikan */ }

      if (path.startsWith("/api/")) {
        await ensureReady(origFetch);
        const rawPathOnly = path.split("?")[0];
        const needWorld = ["/api/transfer", "/api/cari", "/api/dunia_klub", "/api/skuad_baru", "/api/tawar", "/api/pinjam", "/api/tawaran_jual", "/api/jual", "/api/mulai"].includes(rawPathOnly);
        if (needWorld && !_duniaLoaded) await ensureDunia(origFetch);
        const method = ((init && init.method) || "GET").toUpperCase();
        let body = {};
        if (init && init.body && typeof init.body === "string") {
          try { body = JSON.parse(init.body); } catch (e) { body = {}; }
        }
        try {
          const data = handleRequest(method, path, body);
          return new Response(JSON.stringify(data), {
            status: 200,
            headers: { "Content-Type": "application/json; charset=utf-8" },
          });
        } catch (err) {
          return new Response(JSON.stringify({ error: err.message || "Kesalahan sistem." }), {
            status: err.status || 400,
            headers: { "Content-Type": "application/json; charset=utf-8" },
          });
        }
      }
      return origFetch(input, init);
    };
  }

  // Otomatis pasang hook saat dimuat di browser/Capacitor
  if (typeof window !== "undefined") installFetchHook();

  const api = {
    STATE,
    initNode(data) {
      MS.initData(data);
      FORMASI_BAWAAN = new Set(Object.keys(data.formasi || {}));
      if (data.dunia) SK.setDunia(data.dunia);
      pasangKustom();
    },
    ensureReady,
    ensureDunia,
    handleRequest,
    bacaSimpanan,
    tulisSimpanan,
    pilihSlot,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.GameAPI = api;
})(typeof window !== "undefined" ? window : globalThis);
