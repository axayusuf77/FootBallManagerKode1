/* Skuad tetap milik manager: tersimpan antar-pertandingan, berkembang sesuai peran & penampilan,
   serta dukungan Latihan Otomatis Massal (Batch Skill Upgrade). */
(function (root) {
  "use strict";

  const isNode = typeof require === "function" && typeof module !== "undefined" && module.exports;
  const MS = isNode ? require("./match_sim.js") : root.FM_SIM;
  const PRNG = isNode ? require("./prng.js") : root.FM_PRNG;
  const STG = isNode ? require("./storage.js") : root.FM_STORAGE;
  const SeededRNG = PRNG.SeededRNG;
  const storage = STG.storage;

  const NAMA = "Garuda FC";
  const RUMUS_KON = { gol: 5, assist: 3, tepat: 0.8, meleset: 0.2, ok: 0.08, gagal: -0.03, rebut: 0.7 };
  const EKSTRA = ["RB", "CB", "CDM", "CM", "RW", "ST"];
  const XP_BUTUH = { 1: 1.0, 2: 2.0, 3: 4.0, 4: 7.0, 5: 10.0 };
  const BIAYA_LATIH = 100_000;

  let _DUNIA = {};

  function setDunia(d) {
    _DUNIA = d || {};
  }

  function duniaKlub(klub_id) {
    return _DUNIA[klub_id] || null;
  }

  function semuaKlubIds() {
    return Object.keys(_DUNIA).filter((k) => !k.startsWith("_"));
  }

  function kontribusi(gol, assist, tembak, tepat, pas, ok, rebut) {
    const k = RUMUS_KON;
    return (
      gol * k.gol +
      assist * k.assist +
      tepat * k.tepat +
      (tembak - tepat) * k.meleset +
      ok * k.ok +
      (pas - ok) * k.gagal +
      rebut * k.rebut
    );
  }

  function ada(slot = null) {
    return storage.hasSync(storage.skuadKey(slot));
  }

  function simpan(d, slot = null) {
    storage.setSync(storage.skuadKey(slot), d);
  }

  function hapus(slot = null) {
    storage.deleteSync(storage.skuadKey(slot));
  }

  function muat(slot = null) {
    const d = storage.getSync(storage.skuadKey(slot), null);
    if (!d) return null;
    MS.STORE.POOL_AKTIF = d.pool || null;
    let ubah = false;
    for (const r of d.pemain || []) {
      for (const [k, v] of [["kondisi", 100.0], ["cedera", 0], ["cedera_total", 0], ["karir_laga", 0], ["karir_gol", 0], ["karir_assist", 0], ["moral", 75], ["cadangan_berturut", 0]]) {
        if (r[k] === undefined) {
          r[k] = v;
          ubah = true;
        }
      }
      if (r.kontrak === undefined) {
        let h = 0;
        for (let i = 0; i < (r.nama || "").length; i++) h += r.nama.charCodeAt(i);
        r.kontrak = 2 + (h % 3);
        ubah = true;
      }
    }
    if (!d.fasilitas || typeof d.fasilitas !== "object") {
      d.fasilitas = { stadion: 1, latihan: 1, akademi: 1 };
      ubah = true;
    }
    if (!d.kemistri || typeof d.kemistri !== "object") {
      d.kemistri = {};
      ubah = true;
    }
    if (!Array.isArray(d.akademi)) {
      generateAkademi(d, 4);
      ubah = true;
    }
    if ((d.pemain || []).length < 18 && d.pemain.length > 0) {
      const rata = d.pemain.reduce((s, r) => s + (r.awal || 65), 0) / d.pemain.length;
      if (_lengkapi(d, rata, new SeededRNG())) ubah = true;
    }
    if (ubah) simpan(d, slot);
    return d;
  }

  function _rekam(p) {
    const statObj = {};
    for (const [k, v] of Object.entries(p.stat)) statObj[k] = Number(v);
    return {
      nama: p.nama,
      umur: p.umur,
      pos: p.pos,
      stat: statObj,
      skill: { ...p.skill },
      akrab: { ...p.akrab },
      awal: Number(p.rating(p.pos).toFixed(1)),
      laga: 0,
      menit: 0,
      gol: 0,
      assist: 0,
      tembak: 0,
      tepat: 0,
      sen: 0,
      pas: 0,
      ok: 0,
      rebut: 0,
      km: 0.0,
      kon: 0.0,
      kuning: 0,
      merah: 0,
      kondisi: 100.0,
      cedera: 0,
      cedera_total: 0,
      kontrak: 3,
      pinjaman: null,
      karir_laga: 0,
      karir_gol: 0,
      karir_assist: 0,
      moral: 75,
      cadangan_berturut: 0,
      negara: p.negara || "ID",
    };
  }

  function pairKey(a, b) {
    return a < b ? `${a}::${b}` : `${b}::${a}`;
  }

  function hitungKemistriXI(d, names) {
    if (!d || !Array.isArray(names) || names.length < 2) return { skor: 60, pairs: [] };
    const km = d.kemistri || {};
    let sum = 0, cnt = 0;
    const topPairs = [];
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        const k = pairKey(names[i], names[j]);
        const v = km[k] !== undefined ? Number(km[k]) : 54;
        sum += v;
        cnt++;
        const val = Math.round(v);
        if (v >= 62 || j - i <= 2) {
          topPairs.push({ a: names[i], b: names[j], nilai: val, skor: val, _adj: j - i <= 2 ? 1 : 0 });
        }
      }
    }
    topPairs.sort((x, y) => y.nilai - x.nilai || y._adj - x._adj);
    return {
      skor: Math.round(sum / Math.max(1, cnt)),
      pairs: topPairs.slice(0, 14).map(({ a, b, nilai, skor }) => ({ a, b, nilai, skor })),
    };
  }

  function generateAkademi(d, jumlah = 4, rng = null) {
    rng = rng || new SeededRNG();
    const dipakai = new Set((d.pemain || []).map((r) => r.nama).concat((d.akademi || []).map((r) => r.nama)));
    const akLv = (d.fasilitas && d.fasilitas.akademi) || 1;
    const rata = (d.pemain && d.pemain.length)
      ? d.pemain.reduce((s, r) => s + (r.awal || 66), 0) / d.pemain.length
      : 68;
    const posPool = ["GK", "CB", "LB", "RB", "CDM", "CM", "CAM", "LW", "RW", "ST"];
    const out = [];
    for (let i = 0; i < jumlah; i++) {
      const pos = rng.choice(posPool);
      const ovrTarget = Math.max(54, Math.min(82, Math.round(rata - rng.uniform(9, 14) + (akLv - 1) * 2.2)));
      const p = MS.buatPemain(pos, ovrTarget, rng, dipakai, d.pool || null);
      p.umur = rng.randint(16, 18);
      const r = _rekam(p);
      r.bakat = Math.max(ovrTarget + 8, Math.min(97, Math.round(rata + rng.uniform(4, 12) + (akLv - 1) * 2.5)));
      r.kontrak = 4;
      out.push(r);
    }
    d.akademi = out;
    return out;
  }

  function tutupMusimPemain(d, rng = null) {
    rng = rng || new SeededRNG();
    const pensiun = [];
    const kembaliPinjaman = [];
    const habisKontrak = [];
    const gkCount = () => (d.pemain || []).filter((x) => x.pos === "GK").length;

    const sisa = [];
    for (const r of d.pemain || []) {
      // Arsipkan statistik musim lalu ke statistik karier sebelum reset musim baru
      r.karir_laga = (r.karir_laga || 0) + (r.laga || 0);
      r.karir_gol = (r.karir_gol || 0) + (r.gol || 0);
      r.karir_assist = (r.karir_assist || 0) + (r.assist || 0);

      r.laga = 0;
      r.menit = 0;
      r.gol = 0;
      r.assist = 0;
      r.tembak = 0;
      r.tepat = 0;
      r.sen = 0;
      r.pas = 0;
      r.ok = 0;
      r.rebut = 0;
      r.km = 0.0;
      r.kon = 0.0;
      r.kuning = 0;
      r.merah = 0;
      r.latih_laga = -1;
      r.cadangan_berturut = 0;
      r.moral = Math.min(90, Math.max(65, r.moral || 75));

      r.umur += 1;
      r.kondisi = 100.0;
      r.cedera = 0;
      r.kontrak = Math.max(0, (r.kontrak === undefined ? 2 : r.kontrak) - 1);

      if (r.pinjaman) {
        kembaliPinjaman.push({ nama: r.nama, asal: r.pinjaman.asal_klub || "Klub asal" });
        continue;
      }
      const pPensiun = r.umur >= 38 ? 0.72 : r.umur >= 36 ? 0.45 : r.umur === 35 ? 0.22 : 0;
      if (pPensiun > 0 && sisa.length >= 18 && !(r.pos === "GK" && gkCount() <= 2) && rng.random() < pPensiun) {
        pensiun.push({ nama: r.nama, pos: r.pos, umur: r.umur });
        continue;
      }
      if (r.kontrak === 0) habisKontrak.push(r.nama);
      sisa.push(r);
    }
    d.pemain = sisa;
    generateAkademi(d, 4, rng);
    return { pensiun, kembaliPinjaman, habisKontrak };
  }

  function _lengkapi(d, rata, rng) {
    const dipakai = new Set((d.pemain || []).map((r) => r.nama));
    let adaBaru = false;
    for (const pos of EKSTRA) {
      if (d.pemain.length >= 24) break;
      d.pemain.push(_rekam(MS.buatPemain(pos, rata - 6, rng, dipakai)));
      adaBaru = true;
    }
    return adaBaru;
  }

  function _pasangBintang(d, nm, pos, ovr, umur, rng) {
    const dipakai = new Set(d.pemain.map((r) => r.nama));
    const p = MS.buatPemain(pos, ovr, rng, dipakai, d.pool);
    p.nama = nm;
    p.umur = umur;
    const r = _rekam(p);
    const sama = d.pemain.filter((x) => x.pos === pos);
    if (sama.length) {
      const weakest = sama.reduce((mn, x) => (x.awal < mn.awal ? x : mn), sama[0]);
      const idx = d.pemain.indexOf(weakest);
      if (idx >= 0) d.pemain.splice(idx, 1);
    }
    d.pemain.push(r);
  }

  function buatBaru(rata, rng = null, nama = null, pool = null, bintang = null, kas = null) {
    rng = rng || new SeededRNG();
    nama = nama || NAMA;
    MS.STORE.POOL_AKTIF = pool;
    const t = MS.buatTim(nama, "4-3-3", rata, rng, "seimbang", pool);
    const d = {
      nama,
      pool,
      dibuat: new Date().toISOString().slice(0, 16),
      pemain: t.main.concat(t.bangku).map(_rekam),
      riwayat: [],
    };
    _lengkapi(d, rata, rng);
    for (const [nm, pos, ovr, umur] of (bintang || [])) {
      _pasangBintang(d, nm, pos, ovr, umur, rng);
    }
    if (kas !== null && kas !== undefined) d.kas = Math.round(kas);
    simpan(d);
    return d;
  }

  function buatDariKlub(klub_id, pool = null, kas = null) {
    const c = duniaKlub(klub_id);
    if (!c) return null;
    MS.STORE.POOL_AKTIF = pool;
    const pemain = JSON.parse(JSON.stringify(c.pemain));
    for (const r of pemain) delete r.ea;
    const d = {
      nama: c.nama,
      klub_id,
      pool,
      dibuat: new Date().toISOString().slice(0, 16),
      pemain,
      riwayat: [],
    };
    if (kas !== null && kas !== undefined) d.kas = Math.round(kas);
    simpan(d);
    return d;
  }

  function rosterKlub(klub_id) {
    const c = duniaKlub(klub_id);
    if (!c) return null;
    const d = muat();
    const ov = d && d.dunia && d.dunia[klub_id];
    return ov !== undefined ? ov : c.pemain;
  }

  function _pemain(r) {
    const st = {};
    for (const [k, v] of Object.entries(r.stat || {})) st[k] = Math.round(v);
    const p = new MS.Pemain(r.nama, r.umur, r.pos, st, r.skill, r.akrab);
    p.negara = r.negara || "ID";
    p.stamina = Number(r.kondisi ?? 100.0);
    return p;
  }

  function _bangku(sisa) {
    const kiper = sisa.filter((p) => p.pos === "GK").sort((a, b) => b.rating("GK") - a.rating("GK")).slice(0, 1);
    const lain = sisa.filter((p) => !kiper.includes(p)).sort((a, b) => b.rating(b.pos) - a.rating(a.pos));
    return kiper.concat(lain).slice(0, MS.CFG.bangku_maks);
  }

  function _valid(d, formasi, nama) {
    const slots = MS.STORE.FORMASI[formasi];
    if (!slots) return false;
    const pos = {};
    for (const r of d.pemain) pos[r.nama] = r.pos;
    if (nama.length !== slots.length || new Set(nama).size !== nama.length || nama.some((n) => !pos[n])) return false;
    if (d.pemain.some((r) => r.cedera > 0 && nama.includes(r.nama))) return false;
    return slots.every((s, i) => (s === "GK") === (pos[nama[i]] === "GK"));
  }

  function bangunTim(d, formasi, mentalitas = "seimbang") {
    const pilihan = d.susunan && d.susunan[formasi];
    if (pilihan && _valid(d, formasi, pilihan)) {
      const semua = new Map(d.pemain.filter((r) => r.cedera <= 0).map((r) => [r.nama, _pemain(r)]));
      const main = pilihan.map((n) => {
        const p = semua.get(n);
        semua.delete(n);
        return p;
      });
      return new MS.Tim(d.nama || NAMA, formasi, main, _bangku([...semua.values()]), mentalitas);
    }
    const sisa = d.pemain.filter((r) => r.cedera <= 0).map(_pemain);
    const slots = MS.STORE.FORMASI[formasi] || MS.STORE.FORMASI["4-3-3"];
    const urut = slots.map((_, i) => i).sort((a, b) => (slots[a] === "GK" ? 0 : 1) - (slots[b] === "GK" ? 0 : 1));
    const pilih = {};
    for (const i of urut) {
      const slot = slots[i];
      let terbaik = sisa[0], bs = -1e9;
      for (const p of sisa) {
        const sc = p.rating(slot) * p.faktorCapek() - ((slot === "GK") !== (p.pos === "GK") ? 1000 : 0);
        if (sc > bs) { bs = sc; terbaik = p; }
      }
      pilih[i] = terbaik;
      const idx = sisa.indexOf(terbaik);
      if (idx >= 0) sisa.splice(idx, 1);
    }
    const main = slots.map((_, i) => pilih[i]);
    return new MS.Tim(d.nama || NAMA, formasi, main, _bangku(sisa), mentalitas);
  }

  function timKlub(klub_id, formasi, mentalitas = "seimbang") {
    const c = duniaKlub(klub_id);
    if (!c) return null;
    const roster = JSON.parse(JSON.stringify(rosterKlub(klub_id) || []));
    for (const r of roster) {
      if (r.cedera === undefined) r.cedera = 0;
      if (r.kondisi === undefined) r.kondisi = 100.0;
    }
    return bangunTim({ nama: c.nama, pemain: roster }, formasi, mentalitas);
  }

  function susunanInfo(formasi) {
    const d = muat();
    if (!d || !MS.STORE.FORMASI[formasi]) return { ada: false };
    const slots = MS.STORE.FORMASI[formasi];
    const t = bangunTim(d, formasi);
    const uniq = [...new Set(slots)].sort();
    const pem = d.pemain.map((r) => {
      const p = _pemain(r);
      const rating = {};
      for (const s of uniq) rating[s] = Number(p.rating(s).toFixed(1));
      return { nama: r.nama, pos: r.pos, umur: r.umur, kondisi: Math.round(r.kondisi), cedera: r.cedera, rating };
    });
    const autoRoles = t.main.map((p, i) => MS.autoPeranPemain(p, slots[i]));
    const chem = hitungKemistriXI(d, t.main.map((p) => p.nama));
    return {
      ada: true,
      formasi,
      slots,
      pilihan: t.main.map((p) => p.nama),
      auto_peran: autoRoles,
      kemistri_xi: chem.skor,
      kemistri_pairs: chem.pairs,
      manual: !!(d.susunan && d.susunan[formasi] && _valid(d, formasi, d.susunan[formasi])),
      pemain: pem,
    };
  }

  function simpanSusunan(formasi, nama) {
    const d = muat();
    if (!d || !MS.STORE.FORMASI[formasi]) throw new Error("Skuad belum ada.");
    if (nama === null || nama === undefined) {
      if (d.susunan) delete d.susunan[formasi];
    } else {
      if (!_valid(d, formasi, nama)) {
        throw new Error("Susunan tidak valid: kiper harus di slot kiper, dan tiap pemain hanya sekali.");
      }
      d.susunan = d.susunan || {};
      d.susunan[formasi] = nama.slice();
    }
    simpan(d);
    return { ok: true };
  }

  function rataMain(d, formasi = "4-3-3") {
    const t = bangunTim(d, formasi);
    return Number((t.main.reduce((s, p) => s + p.rating(), 0) / t.main.length).toFixed(1));
  }

  function _faktorUmur(umur) {
    return umur <= 30 ? 1.0 : umur <= 33 ? 0.7 : 0.5;
  }

  function tambahXp(r, sid, xp) {
    const lv = r.skill[sid] || 0;
    if (lv >= 5 || !MS.STORE.SKILL[sid]) return null;
    r.skill_xp = r.skill_xp || {};
    const butuh = XP_BUTUH[lv + 1];
    r.skill_xp[sid] = Math.min(butuh, (r.skill_xp[sid] || 0.0) + xp * _faktorUmur(r.umur));
    const acuan = MS.STORE.SKILL[sid].stat_acuan || [];
    const nilai = acuan.reduce((s, a) => s + (r.stat[a] || 0), 0) / Math.max(1, acuan.length);
    if (r.skill_xp[sid] >= butuh - 1e-9 && nilai >= MS.AMBANG_BINTANG[lv]) {
      r.skill[sid] = lv + 1;
      r.skill_xp[sid] = 0.0;
      return lv + 1;
    }
    return null;
  }

  function _tumbuh(umur) {
    return umur <= 21 ? 0.55 : umur <= 25 ? 0.35 : umur <= 29 ? 0.12 : umur <= 32 ? -0.08 : -0.22;
  }

  /** Rekomendasi skill terbaik untuk satu pemain sesuai posisi & fokus latihan. */
  function rekomendasiSkillLatih(r, fokus = "posisi") {
    const isGk = r.pos === "GK";
    const lini = (MS.STORE.POSISI[r.pos] || {}).lini || "mid";
    const prefKel = {
      posisi: isGk ? ["Kiper"] : lini === "att" ? ["Tembakan", "Dribel", "Umpan", "Fisik"] : lini === "mid" ? ["Umpan", "Dribel", "Bertahan", "Tembakan", "Fisik"] : ["Bertahan", "Fisik", "Umpan"],
      serang: ["Tembakan", "Dribel", "Bola Mati"],
      umpan: ["Umpan", "Dribel"],
      bertahan: ["Bertahan", "Fisik"],
      fisik: ["Fisik", "Bertahan"],
      hemat: [],
    }[fokus] || [];

    const cands = [];
    for (const [sid, sd] of Object.entries(MS.STORE.SKILL)) {
      if (sd.gk !== isGk) continue;
      const lv = r.skill[sid] || 0;
      if (lv >= 5) continue;
      const acuan = sd.stat_acuan || [];
      const nilai = acuan.reduce((s, k) => s + (r.stat[k] || 0), 0) / Math.max(1, acuan.length);
      const ambang = MS.AMBANG_BINTANG[lv];
      if (nilai < ambang) continue;
      const xp = (r.skill_xp && r.skill_xp[sid]) || 0;
      const butuh = XP_BUTUH[lv + 1];
      let score = 0;
      if (lv > 0) score += 30;
      if (xp + 1.0 >= butuh - 1e-6) score += 45; // langsung naik bintang!
      score += (xp / butuh) * 20;
      const pIdx = prefKel.indexOf(sd.kelompok);
      if (pIdx >= 0) score += (4 - pIdx) * 18;
      if (fokus === "hemat") score += (5 - lv) * 25;
      score += (nilai - ambang) * 0.4;
      cands.push({ sid, sd, lv, biaya: BIAYA_LATIH * (lv + 1), score, nilai, butuh, xp });
    }
    cands.sort((a, b) => b.score - a.score || a.biaya - b.biaya);
    return cands[0] || null;
  }

  function latihSkill(b) {
    const d = muat();
    if (!d) throw new Error("Skuad belum ada.");
    const r = d.pemain.find((x) => x.nama === b.nama);
    const sid = b.skill;
    if (!r || !MS.STORE.SKILL[sid]) throw new Error("Pemain atau skill tidak dikenal.");
    const sd = MS.STORE.SKILL[sid];
    if (sd.gk !== (r.pos === "GK")) throw new Error("Skill kiper hanya untuk kiper, dan sebaliknya.");
    if (r.latih_laga === r.laga) throw new Error("Pemain ini sudah berlatih. Main satu laga dulu.");
    const lv = r.skill[sid] || 0;
    if (lv >= 5) throw new Error("Skill sudah bintang 5.");
    const acuan = sd.stat_acuan || [];
    const nilai = acuan.reduce((s, k) => s + (r.stat[k] || 0), 0) / Math.max(1, acuan.length);
    if (nilai < MS.AMBANG_BINTANG[lv]) {
      throw new Error(`Statistik belum cukup: butuh rata-rata ${MS.AMBANG_BINTANG[lv]} pada ${acuan.join(", ")} (sekarang ${Math.round(nilai)}).`);
    }
    const biaya = BIAYA_LATIH * (lv + 1);
    if ((d.kas || 0) < biaya) throw new Error(`Dana tidak cukup: latihan butuh €${biaya.toLocaleString("en-US")}.`);
    d.kas -= biaya;
    if (r.skill[sid] === undefined) r.skill[sid] = 0;
    const naik = tambahXp(r, sid, 1.0);
    r.latih_laga = r.laga;
    simpan(d);
    return {
      ok: true,
      level: r.skill[sid],
      naik: !!naik,
      xp: Number(((r.skill_xp && r.skill_xp[sid]) || 0).toFixed(2)),
      biaya,
      kas: d.kas,
    };
  }

  /** Latih semua pemain yang memenuhi syarat sekaligus dalam 1 klik. */
  function latihSemuaOtomatis({ fokus = "posisi", simpanKasMin = 0, daftar = null } = {}) {
    const d = muat();
    if (!d) throw new Error("Skuad belum ada.");
    const detail = [];
    const naik = [];
    let totalBiaya = 0;
    let dilewatiDana = 0;

    // Prioritaskan pemain starting/OVR tertinggi dulu kalau dana terbatas
    const list = Array.isArray(daftar) && daftar.length
      ? daftar.map((item) => ({ r: d.pemain.find((x) => x.nama === item.nama), sid: item.skill })).filter((x) => x.r)
      : d.pemain
          .slice()
          .sort((a, b) => (b.awal || 0) - (a.awal || 0))
          .map((r) => ({ r, sid: null }));

    for (const item of list) {
      const r = item.r;
      if (r.latih_laga === r.laga) continue;
      let sid = item.sid;
      if (!sid) {
        const rec = rekomendasiSkillLatih(r, fokus);
        if (!rec) continue;
        sid = rec.sid;
      }
      const sd = MS.STORE.SKILL[sid];
      if (!sd || sd.gk !== (r.pos === "GK")) continue;
      const lv = r.skill[sid] || 0;
      if (lv >= 5) continue;
      const acuan = sd.stat_acuan || [];
      const nilai = acuan.reduce((s, k) => s + (r.stat[k] || 0), 0) / Math.max(1, acuan.length);
      if (nilai < MS.AMBANG_BINTANG[lv]) continue;
      const biaya = BIAYA_LATIH * (lv + 1);
      if ((d.kas || 0) - biaya < simpanKasMin) {
        dilewatiDana++;
        continue;
      }
      d.kas -= biaya;
      totalBiaya += biaya;
      if (r.skill[sid] === undefined) r.skill[sid] = 0;
      const baru = tambahXp(r, sid, 1.0);
      r.latih_laga = r.laga;
      detail.push({ nama: r.nama, skill: sd.nama, sid, level: r.skill[sid], naik: !!baru, biaya });
      if (baru) naik.push({ nama: r.nama, skill: sd.nama, bintang: baru });
    }
    simpan(d);
    return { ok: true, dilatih: detail.length, totalBiaya, sisaKas: d.kas, naik, detail, dilewatiDana };
  }

  function selesai(m, lapangan, rng = null) {
    rng = rng || new SeededRNG();
    const d = muat();
    if (!d) throw new Error("Skuad belum tersimpan.");
    const idx = new Map(d.pemain.map((r) => [r.nama, r]));
    const t = m.tim[0];
    const mainLain = t.main.concat(t.diganti, t.keluar);
    const mainNama = new Set(mainLain.map((p) => p.nama));
    const sembuh = [], cederaBaru = [];

    const latLv = (d.fasilitas && d.fasilitas.latihan) || 1;
    const latXpMult = 1 + (latLv - 1) * 0.15;
    const latRecovBonus = (latLv - 1) * 2;
    const xpGain = Number(latXpMult.toFixed(2));
    const dKem = (d.kemistri = d.kemistri || {});
    const [sh, sa] = m.skor;

    for (const r of d.pemain) {
      if (mainNama.has(r.nama)) continue;
      const pulih = (r.umur >= 31 ? 14 : r.umur <= 23 ? 22 : 18) + latRecovBonus;
      r.kondisi = Number(Math.min(100.0, r.kondisi + pulih).toFixed(1));
      if (r.cedera > 0) {
        r.cedera -= 1;
        if (r.cedera === 0) sembuh.push(r.nama);
      } else {
        // Moral pemain yang jarang dimainkan
        if ((r.awal || 65) >= 68 && r.kondisi >= 78) {
          r.cadangan_berturut = (r.cadangan_berturut || 0) + 1;
          r.moral = Math.max(15, (r.moral ?? 75) - 4);
        }
      }
    }

    const perubahan = [];
    const skillNaik = [];
    let terbaik = null;
    const mainNamesActive = mainLain.filter((p) => p.menit >= 20).map((p) => p.nama);
    for (let i = 0; i < mainNamesActive.length; i++) {
      for (let j = i + 1; j < mainNamesActive.length; j++) {
        const pk = pairKey(mainNamesActive[i], mainNamesActive[j]);
        const cur = dKem[pk] !== undefined ? dKem[pk] : 54;
        dKem[pk] = Number(Math.min(100, cur + (sh > sa ? 3.5 : 2.0)).toFixed(1));
      }
    }
    for (const p of mainLain) {
      const r = idx.get(p.nama);
      if (!r || p.menit <= 0) continue;
      r.cadangan_berturut = 0;
      const winBonus = sh > sa ? 5 : sh === sa ? 2 : -2;
      r.moral = Math.min(100, Math.max(20, (r.moral ?? 75) + 2 + winBonus + (p.gol || 0) * 3 + (p.assist || 0) * 2));
      const s = (lapangan && lapangan[p.nama]) || {};
      const sen = Math.round(s.sen || 0);
      const pas = Math.round(s.pas || 0);
      const ok = Math.round(s.ok || 0);
      const rebut = Math.round(s.rebut || 0);
      const km = Number(s.jarak || 0) / 1000;
      const kon = kontribusi(p.gol, p.assist, p.tembak, p.tepat, pas, ok, rebut);
      const sebelum = _pemain(r).rating(r.pos);
      const pulih = (r.umur >= 31 ? 14 : r.umur <= 23 ? 22 : 18) + latRecovBonus;
      r.kondisi = Number(Math.min(100.0, p.stamina + pulih).toFixed(1));
      if (r.cedera > 0) r.cedera -= 1;
      if (p.cedera) {
        r.cedera = p.cedera_sisa;
        r.cedera_total += 1;
        cederaBaru.push({ nama: p.nama, sisa: p.cedera_sisa });
      }
      const porsi = Math.min(1.0, p.menit / 90);
      const fit = Math.max(-0.5, Math.min(1.0, (kon - 1.0) / 4));
      for (const k of Object.keys(r.stat)) {
        const dlt = rng.gauss(_tumbuh(r.umur) * 0.2 + fit * 0.12, 0.15) * porsi;
        r.stat[k] = Number(Math.max(1.0, Math.min(99.0, r.stat[k] + dlt)).toFixed(2));
      }
      const sesudah = _pemain(r).rating(r.pos);
      r.laga += 1;
      for (const [sid, n] of Object.entries(p.pakai || {})) {
        if (r.skill[sid] !== undefined) {
          const nb = tambahXp(r, sid, Math.min(0.6, n * 0.012) * xpGain);
          if (nb) skillNaik.push({ nama: p.nama, skill: MS.STORE.SKILL[sid].nama, bintang: nb });
        }
      }
      r.menit += p.menit;
      r.gol += p.gol;
      r.assist += p.assist;
      r.tembak += p.tembak;
      r.tepat += p.tepat;
      r.sen += sen;
      r.pas += pas;
      r.ok += ok;
      r.rebut += rebut;
      r.kuning += p.kuning;
      r.merah += t.keluar.includes(p) && !p.cedera ? 1 : 0;
      r.km = Number((r.km + km).toFixed(3));
      r.kon = Number((r.kon + kon).toFixed(2));
      perubahan.push({ nama: p.nama, pos: r.pos, delta: Number((sesudah - sebelum).toFixed(2)), kon: Number(kon.toFixed(1)) });
      if (!terbaik || kon > terbaik.kon) {
        terbaik = { nama: p.nama, pos: r.pos, kon: Number(kon.toFixed(1)) };
      }
    }

    const [h, a] = m.skor;
    d.riwayat = d.riwayat || [];
    d.riwayat.push({
      no: d.riwayat.length + 1,
      tanggal: new Date().toISOString().slice(0, 16),
      lawan: m.tim[1].nama,
      skor: [h, a],
      hasil: h > a ? "M" : h < a ? "K" : "S",
      formasi: t.formasi,
      tembakan: [m.stat[0].tembakan, m.stat[1].tembakan],
      kuasa: [m.stat[0].kuasa, m.stat[1].kuasa],
      terbaik,
    });
    d.riwayat = d.riwayat.slice(-60);
    simpan(d);
    const naik = perubahan.slice().sort((x, y) => y.delta - x.delta).slice(0, 3).filter((x) => x.delta > 0);
    const turun = perubahan.slice().sort((x, y) => x.delta - y.delta).slice(0, 3).filter((x) => x.delta < 0);
    return { terbaik, naik, turun, cedera: cederaBaru, sembuh, skill_naik: skillNaik };
  }

  function ringkasan() {
    const d = muat();
    if (!d) return { ada: false };
    const out = d.pemain.map((r) => {
      const p = _pemain(r);
      const now = Number(p.rating(r.pos).toFixed(1));
      return {
        nama: r.nama,
        pos: r.pos,
        umur: r.umur,
        rating: now,
        awal: r.awal,
        kondisi: Math.round(r.kondisi),
        cedera: r.cedera,
        delta: Number((now - r.awal).toFixed(1)),
        laga: r.laga,
        menit: r.menit,
        gol: r.gol,
        assist: r.assist,
        rata_kon: r.laga ? Number((r.kon / r.laga).toFixed(1)) : 0,
        km: Number((r.km || 0).toFixed(1)),
      };
    });
    const rw = d.riwayat || [];
    return {
      ada: true,
      nama: d.nama,
      pemain: out.sort((a, b) => b.rating - a.rating),
      riwayat: rw.slice(-12),
      total: {
        main: rw.length,
        menang: rw.filter((x) => x.hasil === "M").length,
        seri: rw.filter((x) => x.hasil === "S").length,
        kalah: rw.filter((x) => x.hasil === "K").length,
        gol: rw.reduce((s, x) => s + x.skor[0], 0),
        kebobolan: rw.reduce((s, x) => s + x.skor[1], 0),
      },
    };
  }

  function hariLatihan() {
    const d = muat();
    if (!d) return null;
    for (const r of d.pemain) {
      if (r.cedera <= 0) {
        r.kondisi = Number(Math.min(100.0, r.kondisi + (r.umur >= 31 ? 3.0 : 4.5)).toFixed(1));
      }
    }
    simpan(d);
    return d;
  }

  const api = {
    NAMA,
    XP_BUTUH,
    BIAYA_LATIH,
    setDunia,
    duniaKlub,
    semuaKlubIds,
    kontribusi,
    ada,
    muat,
    simpan,
    hapus,
    _rekam,
    buatBaru,
    buatDariKlub,
    rosterKlub,
    timKlub,
    _pemain,
    bangunTim,
    susunanInfo,
    simpanSusunan,
    rataMain,
    tambahXp,
    rekomendasiSkillLatih,
    latihSkill,
    latihSemuaOtomatis,
    selesai,
    ringkasan,
    hariLatihan,
    generateAkademi,
    tutupMusimPemain,
    hitungKemistriXI,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.FM_SKUAD = api;
})(typeof window !== "undefined" ? window : globalThis);
