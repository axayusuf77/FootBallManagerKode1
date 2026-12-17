"use strict";
/* Logika karier dunia: klub, liga, reputasi, pemecatan, tawaran, lamaran. Tanpa DOM; dipakai menu dan hub. */
const KAR = (() => {
  const rnd = (a, b) => a + Math.random() * (b - a), ri = (a, b) => Math.floor(rnd(a, b + 1));
  const klip = (v, a, b) => Math.max(a, Math.min(b, v));
  const slot = () => {
    try {
      const ls = parseInt(localStorage.getItem("fm-active-slot") || "0", 10);
      if (ls >= 1 && ls <= 3) return ls;
    } catch (_) {}
    const m = document.cookie.match(/(?:^|;\s*)slot=(\d)/);
    const n = m ? +m[1] : 1;
    return n >= 1 && n <= 3 ? n : 1;
  };
  const kunci = (n) => `fm-kar2-${n || slot()}`;
  let K = null;

  function muat(n) { try { K = JSON.parse(localStorage.getItem(kunci(n)) || "null"); } catch (e) { K = null; } return K; }
  function simpan() { if (!K) return; try { localStorage.setItem(kunci(), JSON.stringify(K)); simpanMeta(); } catch (e) { /* abaikan */ } }
  function ada(n) { try { return !!localStorage.getItem(kunci(n)); } catch (e) { return false; } }
  function hapus(n) { try { localStorage.removeItem(kunci(n)); } catch (e) { /* abaikan */ } }

  const total = (liga) => 2 * (DUNIA[liga].klub.length - 1);
  /* klub dunia dengan klub buatan sendiri (menggantikan klub terlemah liganya) */
  function klubDunia(k) {
    const s = semuaKlub();
    if (k && k.custom) { const c = k.custom, i = s.findIndex((x) => x.id === c.ganti); if (i >= 0) s[i] = { id: c.id, liga: c.liga, kode: c.kode, nama: c.nama, rt: c.rt, rep: c.rep, custom: true }; }
    return s;
  }
  const klubDari = (k, id) => klubDunia(k).find((x) => x.id === id) || null;
  const klubSaya = () => (K && K.klub ? klubDari(K, K.klub) : null);

  /* ------------------------------------------------ klub buatan sendiri (acak) */
  const AWAL = ["Real", "Atlético", "Sporting", "Dynamo", "Athletic", "United", "Inter", "Olympique", "Racing", "Union", "Deportivo", "Borussia", "Royal", "Città", "Stella"];
  const KOTA = ["Valmora", "Brennport", "Castelvia", "Nordhaven", "Sant'Elia", "Rosenau", "Montclair", "Westfold", "Albrecht", "Torrevega", "Lyonnet", "Harrowgate", "Ostrava Nova", "Belmonte", "Kingsmere", "Altenburg"];
  function klubAcak(liga) {
    const l = DUNIA[liga], terlemah = l.klub.slice().sort((a, b) => a[2] - b[2])[0], nama = `${AWAL[ri(0, AWAL.length - 1)]} ${KOTA[ri(0, KOTA.length - 1)]}`;
    const kode = nama.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase();
    return { id: liga + "-X" + kode, liga, kode, nama, rt: ri(61, 66), rep: ri(30, 38), ganti: liga + "-" + terlemah[0] };
  }

  /* ------------------------------------------------ karier baru */
  function baru(o) {
    K = { v: 2, musim: 2026, minggu: 0, hari: 0, dipakai: Date.now(), klub: null, liga: null, custom: null, tabel: null, jadwal: null, pencetak: {}, kunci: {}, terbuka: [], tawaran: [], ditolak: {}, rendah: 0, selesai: false, riwayatMusim: [], nextEropaTier: null,
      manajer: { nama: o.nama || "Manajer", foto: "av0", rep: 22, formasi: {}, trofi: [], badge: [], riwayat: [] } };
    if (o.mode === "acak") { K.custom = klubAcak(o.liga); K.klub = K.custom.id; K.manajer.rep = 22; }
    else { const c = klubById(o.klubId); K.klub = c.id; K.manajer.rep = Math.round(klip(c.rep * 0.45, 18, 52)); }
    gabung(K.klub, true); perbaruiPintu();
    mulaiRiwayat();
    simpan();
    return K;
  }
  function mulaiRiwayat() { const c = klubSaya(); K.manajer.riwayat.push({ klub: c.nama, id: c.id, musim: K.musim, dari: K.minggu, sampai: null, hasil: "Menjabat" }); }
  function tutupRiwayat(hasil) { const r = K.manajer.riwayat[K.manajer.riwayat.length - 1]; if (r && r.sampai == null) { r.sampai = K.minggu; r.hasil = hasil; r.musimAkhir = K.musim; } }

  /* ------------------------------------------------ tabel & jadwal */
  const baris = (c, user) => ({ pos: 0, club: c.nama, code: c.kode, id: c.id, rt: c.rt, rep: c.rep, isUser: !!user, played: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: "0", pts: 0, form: [] });
  const pois = (l) => { let k = 0, p = Math.exp(-l), s = p, u = Math.random(); while (u > s && k < 9) { k++; p *= l / k; s += p; } return k; };
  function catat(t, gf, gk) {
    t.played++; t.gf += gf; t.ga += gk; const d = t.gf - t.ga; t.gd = (d > 0 ? "+" : "") + d;
    const r = gf > gk ? "M" : gf < gk ? "K" : "S"; if (r === "M") { t.w++; t.pts += 3; } else if (r === "S") { t.d++; t.pts += 1; } else t.l++;
    t.form.push(r); if (t.form.length > 5) t.form.shift(); return r;
  }
  function urut(tabel) { tabel.sort((a, b) => b.pts - a.pts || parseInt(b.gd) - parseInt(a.gd) || b.gf - a.gf || b.rt - a.rt); tabel.forEach((t, i) => (t.pos = i + 1)); }
  const BOBOT_GOL = { ST: 5.0, CF: 4.7, LW: 3.0, RW: 3.0, CAM: 2.7, LM: 1.6, RM: 1.6, CM: 1.15, CDM: 0.45, LB: 0.3, RB: 0.3, CB: 0.22 };
  const BOBOT_AST = { CAM: 3.9, LW: 3.4, RW: 3.4, CM: 3.1, LM: 2.9, RM: 2.9, LB: 1.6, RB: 1.6, ST: 1.4, CF: 1.6, CDM: 1.0, CB: 0.28 };
  const NAMA_DEPAN_GEN = ["Adi", "Budi", "Rizky", "Dimas", "Lucas", "Mateo", "Hugo", "Noah", "Leo", "Marco", "Timo", "Kenji"];
  const NAMA_BEL_GEN = ["Pratama", "Saputra", "Wijaya", "Santos", "Silva", "Garcia", "Muller", "Rossi", "Smith", "Moreau", "Kato", "Costa"];
  const SET_DEPAN_GEN = new Set(NAMA_DEPAN_GEN);
  const SET_BEL_GEN = new Set(NAMA_BEL_GEN);
  function isGenericName(nama) {
    const parts = String(nama || "").trim().split(/\s+/);
    return parts.length === 2 && SET_DEPAN_GEN.has(parts[0]) && SET_BEL_GEN.has(parts[1]);
  }
  function duniaSiap() {
    try {
      if (typeof window !== "undefined" && window.FM_SKUAD) {
        if (typeof window.FM_SKUAD.semuaKlubIds === "function") return window.FM_SKUAD.semuaKlubIds().length > 0;
        return typeof window.FM_SKUAD.duniaKlub === "function" && !!window.FM_SKUAD.duniaKlub("epl-ARS");
      }
    } catch (_) {}
    return true;
  }
  function pilihBobot(arr, fn) {
    let tot = 0; const ws = arr.map((x) => { const w = Math.max(0.02, fn(x)); tot += w; return w; });
    let r = Math.random() * tot;
    for (let i = 0; i < arr.length; i++) { r -= ws[i]; if (r <= 0) return arr[i]; }
    return arr[arr.length - 1];
  }
  function rosterKlub(t) {
    try {
      if (typeof window !== "undefined" && window.FM_SKUAD) {
        const raw = (typeof window.FM_SKUAD.rosterKlub === "function" && window.FM_SKUAD.rosterKlub(t.id))
          || (typeof window.FM_SKUAD.duniaKlub === "function" && (window.FM_SKUAD.duniaKlub(t.id) || {}).pemain);
        if (Array.isArray(raw) && raw.length) {
          const out = raw.filter((p) => p.pos !== "GK").map((p) => {
            const ovr = Math.round(p.ovr || p.ea || p.awal || t.rt || 70);
            const att = p.stat ? ((p.stat.tendangan || ovr) + (p.stat.penempatan || ovr)) / 2 : ovr;
            const cre = p.stat ? ((p.stat.umpan || ovr) + (p.stat.visi || ovr)) / 2 : ovr;
            return { nama: p.nama, pos: p.pos || "CM", ovr, att, cre };
          });
          if (out.length) {
            out.sort((a, b) => b.ovr - a.ovr || (BOBOT_GOL[b.pos] || 1) - (BOBOT_GOL[a.pos] || 1));
            const top = out.slice(0, 14);
            // Pastikan minimal ada 1 ST/CF bila klub punya penyerang di daftar cadangan
            if (!top.some((p) => p.pos === "ST" || p.pos === "CF")) {
              const st = out.find((p) => p.pos === "ST" || p.pos === "CF");
              if (st) top[top.length - 1] = st;
            }
            const res = top.map((p, idx) => ({ ...p, pf: idx < 10 ? 1.0 : 0.45 }));
            res.isReal = true;
            return res;
          }
        }
      }
    } catch (_) {}
    let h = 2166136261;
    const sid = String(t.id || t.code || "CLB");
    for (let i = 0; i < sid.length; i++) { h ^= sid.charCodeAt(i); h = Math.imul(h, 16777619); }
    const posList = ["ST", "LW", "RW", "CAM", "CM", "CM", "LB", "CB", "RB"];
    const gen = posList.map((pos, idx) => {
      const a = NAMA_DEPAN_GEN[Math.abs(h + idx * 7) % NAMA_DEPAN_GEN.length];
      const b = NAMA_BEL_GEN[Math.abs(h + idx * 13 + 3) % NAMA_BEL_GEN.length];
      const ovr = Math.max(55, (t.rt || 68) + (idx < 3 ? 3 : -2));
      return { nama: `${a} ${b}`, pos, ovr, att: ovr, cre: ovr, pf: 1.0 };
    });
    gen.isReal = false;
    return gen;
  }
  function catatStatKlub(t, goals, addLaga, knownPlayers) {
    if (!K || !t || t.isUser) return;
    if (!K.pencetak) K.pencetak = {};
    const roster = rosterKlub(t);
    if (!roster.length) return;
    const isReal = !!roster.isReal;
    const ensureEntry = (nama, pos) => {
      const key = `${t.id}::${nama}`;
      if (!K.pencetak[key]) {
        K.pencetak[key] = { id: key, nama, pos: pos || "CM", klubId: t.id, klub: t.club, kode: t.code, laga: 0, gol: 0, assist: 0, fallback: !isReal };
      } else if (isReal && K.pencetak[key].fallback) {
        K.pencetak[key].fallback = false;
      }
      return K.pencetak[key];
    };
    const playedMark = new Set();
    let recordedGoals = 0;
    if (Array.isArray(knownPlayers) && knownPlayers.length) {
      knownPlayers.forEach((kp) => {
        if (!kp || !kp.nama || kp.pos === "GK") return;
        const entry = ensureEntry(kp.nama, kp.pos);
        const g = Math.max(0, kp.gol || 0);
        const a = Math.max(0, kp.assist || 0);
        entry.gol += g;
        entry.assist += a;
        recordedGoals += g;
        playedMark.add(kp.nama);
      });
    }
    const remGoals = Math.max(0, (goals || 0) - recordedGoals);
    for (let g = 0; g < remGoals; g++) {
      const sc = pilihBobot(roster, (p) => (BOBOT_GOL[p.pos] || 0.8) * Math.pow(1.07, (p.ovr || 70) - 75) * (0.72 + Math.max(0, (p.att || 70) - 55) * 0.015) * (p.pf || 1));
      if (sc) {
        ensureEntry(sc.nama, sc.pos).gol += 1;
        playedMark.add(sc.nama);
      }
      if (roster.length > 1 && Math.random() < 0.78) {
        const poolAst = roster.filter((p) => p.nama !== (sc && sc.nama));
        const as = pilihBobot(poolAst, (p) => (BOBOT_AST[p.pos] || 0.8) * Math.pow(1.06, (p.ovr || 70) - 75) * (0.72 + Math.max(0, (p.cre || 70) - 55) * 0.015) * (p.pf || 1));
        if (as) {
          ensureEntry(as.nama, as.pos).assist += 1;
          playedMark.add(as.nama);
        }
      }
    }
    const nLaga = typeof addLaga === "number" ? addLaga : (addLaga ? 1 : 0);
    if (nLaga > 0) {
      const capLaga = t.played > 0 ? t.played : 999;
      const done = new Set();
      roster.forEach((p) => {
        const entry = ensureEntry(p.nama, p.pos);
        const contrib = playedMark.has(p.nama);
        let inc = 0;
        if ((p.pf || 1) >= 0.99) inc = nLaga;
        else if (nLaga === 1) inc = (contrib || Math.random() < (p.pf || 0.45)) ? 1 : 0;
        else inc = Math.max(contrib ? 1 : 0, Math.round(nLaga * (p.pf || 0.45)));
        if (contrib && entry.laga === 0 && inc === 0) inc = 1;
        entry.laga = Math.min(capLaga, entry.laga + inc);
        done.add(p.nama);
      });
      playedMark.forEach((nm) => {
        if (done.has(nm)) return;
        const entry = K.pencetak[`${t.id}::${nm}`];
        if (entry) entry.laga = Math.min(capLaga, entry.laga + Math.min(1, nLaga));
      });
    }
  }
  function reconcilePencetak() {
    if (!K || !Array.isArray(K.tabel)) return false;
    if (!K.pencetak) K.pencetak = {};
    const ready = duniaSiap();
    const canWaitForDunia = !ready && typeof window !== "undefined" && !!window.GameAPI;
    let changed = false;
    K.tabel.forEach((t) => {
      if (t.isUser) return;
      const prefix = `${t.id}::`;
      const keys = Object.keys(K.pencetak).filter((k) => k.startsWith(prefix));
      if (!keys.length) {
        if (t.played > 0 && !canWaitForDunia) {
          catatStatKlub(t, t.gf || 0, t.played || 0);
          changed = true;
        }
        return;
      }
      if (ready) {
        const ros = rosterKlub(t);
        if (ros.isReal) {
          const realNames = new Set(ros.map((p) => p.nama));
          const hasFake = keys.some((k) => {
            const p = K.pencetak[k];
            return p && (p.fallback || (isGenericName(p.nama) && !realNames.has(p.nama)));
          });
          if (hasFake) {
            const sumGol = keys.reduce((s, k) => s + (K.pencetak[k].gol || 0), 0);
            const maxLaga = keys.reduce((mx, k) => Math.max(mx, K.pencetak[k].laga || 0), 0);
            keys.forEach((k) => delete K.pencetak[k]);
            catatStatKlub(t, Math.max(t.gf || 0, sumGol), Math.max(t.played || 0, maxLaga));
            changed = true;
            return;
          }
        }
      }
      if (t.played > 0) {
        const sumGol = keys.reduce((s, k) => s + (K.pencetak[k].gol || 0), 0);
        const maxLaga = keys.reduce((mx, k) => Math.max(mx, K.pencetak[k].laga || 0), 0);
        const diffGol = Math.max(0, (t.gf || 0) - sumGol);
        const diffLaga = Math.max(0, (t.played || 0) - maxLaga);
        if ((diffGol > 0 || diffLaga > 0) && !canWaitForDunia) {
          catatStatKlub(t, diffGol, diffLaga);
          changed = true;
        }
      }
    });
    if (changed) simpan();
    return changed;
  }
  function backfillPencetak() {
    reconcilePencetak();
  }
  function topStatistik(userSquad, userClubName, userClubCode) {
    if (!K) return { scorers: [], assists: [] };
    backfillPencetak();
    const tabel = Array.isArray(K.tabel) ? K.tabel : [];
    const leagueIds = new Set(tabel.filter((t) => !t.isUser).map((t) => t.id));
    const klubById = Object.fromEntries(tabel.map((t) => [t.id, t]));
    const userNames = new Set(Array.isArray(userSquad) ? userSquad.map((p) => p.nama) : []);
    const transferCarry = new Map();
    const list = [];
    Object.values(K.pencetak || {}).forEach((p) => {
      if (p.klubId !== K.klub && (!leagueIds.size || leagueIds.has(p.klubId))) {
        if (userNames.has(p.nama)) {
          const prev = transferCarry.get(p.nama) || { gol: 0, assist: 0, laga: 0 };
          transferCarry.set(p.nama, {
            gol: prev.gol + (p.gol || 0),
            assist: prev.assist + (p.assist || 0),
            laga: prev.laga + (p.laga || 0),
          });
          return;
        }
        const tb = klubById[p.klubId];
        const gol = p.gol || 0;
        const assist = p.assist || 0;
        const laga = Math.max(p.laga || 0, (gol > 0 || assist > 0) ? 1 : 0);
        list.push({
          ...p,
          laga,
          gol,
          assist,
          klub: tb ? tb.club : p.klub,
          kode: tb ? tb.code : p.kode,
          isUser: false,
        });
      }
    });
    const myClub = klubSaya();
    const myName = (userClubName && userClubName !== "Klub Anda") ? userClubName : (myClub ? myClub.nama : "Klub Saya");
    const myCode = userClubCode || (myClub ? myClub.kode : "USR");
    if (Array.isArray(userSquad)) {
      userSquad.forEach((p) => {
        const carry = transferCarry.get(p.nama) || { gol: 0, assist: 0, laga: 0 };
        const gol = (p.gol || 0) + carry.gol;
        const assist = (p.assist || 0) + carry.assist;
        const laga = Math.max((p.laga || 0) + carry.laga, (gol > 0 || assist > 0) ? 1 : 0);
        list.push({
          id: `USER::${p.nama}`,
          nama: p.nama,
          pos: p.pos,
          klubId: K.klub || "USER",
          klub: myName,
          kode: myCode,
          isUser: true,
          laga,
          gol,
          assist,
        });
      });
    }
    const scorers = list.filter((x) => x.gol > 0).sort((a, b) => b.gol - a.gol || b.assist - a.assist || a.laga - b.laga || a.nama.localeCompare(b.nama)).slice(0, 30);
    const assists = list.filter((x) => x.assist > 0).sort((a, b) => b.assist - a.assist || b.gol - a.gol || a.laga - b.laga || a.nama.localeCompare(b.nama)).slice(0, 30);
    return { scorers, assists };
  }
  function simPasang(a, b, skipStat) {
    const x = pois(1.45 * Math.exp((a.rt - b.rt) / 24) * 1.08), y = pois(1.45 * Math.exp((b.rt - a.rt) / 24));
    catat(a, x, y); catat(b, y, x);
    if (!skipStat) { catatStatKlub(a, x, 1); catatStatKlub(b, y, 1); }
  }
  /* jadwal round-robin ganda (metode lingkaran): rounds[r] = [[kandang, tandang], ...] */
  function buatJadwal(ids) {
    const a = ids.slice().sort(() => Math.random() - 0.5), n = a.length, babak1 = [];
    for (let r = 0; r < n - 1; r++) {
      const ps = [];
      for (let i = 0; i < n / 2; i++) { const x = a[i], y = a[n - 1 - i]; ps.push(r % 2 ? [y, x] : [x, y]); }
      babak1.push(ps); a.splice(1, 0, a.pop());
    }
    return babak1.concat(babak1.map((ps) => ps.map(([h, t]) => [t, h])));
  }
  function simRonde(tabel, kecuali, rounds, r, skipStat) {
    if (rounds && rounds[r]) { const by = Object.fromEntries(tabel.map((t) => [t.id, t])); rounds[r].forEach(([h, t]) => { if (!kecuali.includes(h) && !kecuali.includes(t) && by[h] && by[t]) simPasang(by[h], by[t], skipStat); }); return; }
    simRonde_acak(tabel, kecuali, skipStat);
  }
  function simRonde_acak(tabel, kecuali, skipStat) { const l = tabel.filter((t) => !kecuali.includes(t.id)).sort(() => Math.random() - 0.5); for (let i = 0; i + 1 < l.length; i += 2) simPasang(l[i], l[i + 1], skipStat); }
  function bangunTabel(minggu) {
    const liga = klubSaya().liga, tabel = klubDunia(K).filter((c) => c.liga === liga).map((c) => baris(c, c.id === K.klub));
    K.rounds = buatJadwal(tabel.map((t) => t.id));
    for (let r = 0; r < minggu; r++) simRonde(tabel, [], K.rounds, r);
    urut(tabel); return tabel;
  }
  function jadwalBaru(tabel) {
    const rival = tabel.filter((t) => !t.isUser).map((t) => t.id), j = [];
    for (let c = 0; c < 2; c++) j.push(...rival.slice().sort(() => Math.random() - 0.5));
    return j;
  }
  function gabung(id, awal) {
    K.klub = id; const c = klubSaya(); K.liga = c.liga; K.rendah = 0; K.selesai = false;
    K.pencetak = {};
    K.tabel = bangunTabel(K.minggu); K.hari = K.minggu * 7;
    if (!K.piala || awal) siapkanTurnamen();
    K.tawaran = []; if (!awal) perbaruiPintu();
  }

  /* ------------------------------------------------ Piala Domestik & Turnamen Antarklub Eropa */
  const NAMA_BABAK = ["16 Besar", "Perempat Final", "Semifinal", "Final"];
  function buatTurnamen(ids, judul, kodeTipe, mingguJadwal, hadiah) {
    const peserta = ids.slice(0, 16);
    const partai = [];
    for (let i = 0; i + 1 < peserta.length; i += 2) {
      partai.push({ home: peserta[i], away: peserta[i + 1], sh: null, sa: null, pemenang: null });
    }
    return { tipe: kodeTipe, nama: judul, babak: 0, mingguJadwal, hadiah, selesai: false, juara: null, ronde: [{ nama: NAMA_BABAK[0], partai }] };
  }
  function siapkanTurnamen(kualifikasiEropa) {
    if (!K || !K.klub) return;
    const c = klubSaya(); if (!c) return;
    const ligaKlub = klubDunia(K).filter((x) => x.liga === c.liga);
    const pilDom = [c.id].concat(ligaKlub.filter((x) => x.id !== c.id).sort(() => Math.random() - 0.5).slice(0, 15).map((x) => x.id));
    if (pilDom.length >= 16) {
      K.piala = buatTurnamen(pilDom, "Piala Domestik " + DUNIA[c.liga].nama, "piala", [4, 10, 16, 23], 3_000_000);
    }
    const tier = kualifikasiEropa || K.nextEropaTier || (c.rep >= 72 ? "ucl" : "uel");
    K.nextEropaTier = null;
    if (tier === "none") {
      K.eropa = null;
    } else if (tier === "uel") {
      const midLain = LIGA_KODE.flatMap((l) => klubDunia(K).filter((x) => x.liga === l && x.id !== c.id).sort((a, b) => b.rt - a.rt).slice(3, 8));
      const pilUel = [c.id].concat(midLain.sort(() => Math.random() - 0.5).slice(0, 15).map((x) => x.id));
      if (pilUel.length >= 16) {
        K.eropa = buatTurnamen(pilUel, "Liga Europa", "eropa", [7, 13, 19, 27], 5_000_000);
        K.eropa.tier = "uel";
      }
    } else {
      const elitLain = LIGA_KODE.flatMap((l) => klubDunia(K).filter((x) => x.liga === l && x.id !== c.id).sort((a, b) => b.rt - a.rt).slice(0, 4));
      const pilEr = [c.id].concat(elitLain.sort(() => Math.random() - 0.5).slice(0, 15).map((x) => x.id));
      if (pilEr.length >= 16) {
        K.eropa = buatTurnamen(pilEr, "Liga Champions Eropa", "eropa", [7, 13, 19, 27], 10_000_000);
        K.eropa.tier = "ucl";
      }
    }
    K.cupDone = {};
  }
  function pastikanTurnamen() {
    if (!K || !K.klub) return;
    if (!K.piala || K.eropa === undefined) siapkanTurnamen();
    if (!K.cupDone) K.cupDone = {};
  }
  function _simPartaiAi(aId, bId) {
    const a = klubDari(K, aId) || { rt: 72 }, b = klubDari(K, bId) || { rt: 72 };
    let x = pois(1.35 * Math.exp((a.rt - b.rt) / 24) * 1.06), y = pois(1.35 * Math.exp((b.rt - a.rt) / 24));
    const pen = x === y;
    const win = pen ? (Math.random() * a.rt >= Math.random() * b.rt ? aId : bId) : (x > y ? aId : bId);
    return { sh: x, sa: y, pemenang: win, pen };
  }
  function cekLagaPialaPekan(minggu) {
    pastikanTurnamen();
    for (const tr of [K.piala, K.eropa]) {
      if (!tr || tr.selesai) continue;
      const wTarget = tr.mingguJadwal[tr.babak];
      if (minggu !== wTarget) continue;
      const rObj = tr.ronde[tr.babak]; if (!rObj) continue;
      const myMatch = rObj.partai.find((p) => (p.home === K.klub || p.away === K.klub) && !p.pemenang);
      if (myMatch) {
        const oppId = myMatch.home === K.klub ? myMatch.away : myMatch.home;
        return { tipe: tr.tipe, turnamen: tr.nama, babak: rObj.nama, babakIdx: tr.babak, oppId, tandang: myMatch.away === K.klub, hadiah: tr.hadiah };
      }
      // Jika user sudah gugur lebih awal, majukan babak AI secara otomatis
      if (!K.cupDone[`${tr.tipe}-${tr.babak}`]) simBabakPiala(tr.tipe, null, null);
    }
    return null;
  }
  function simBabakPiala(tipe, userGh, userGa, userPenWin, userPenScore) {
    pastikanTurnamen();
    const tr = tipe === "eropa" ? K.eropa : K.piala;
    if (!tr || tr.selesai) return null;
    const bIdx = tr.babak;
    const rObj = tr.ronde[bIdx];
    if (!rObj) return null;
    K.cupDone[`${tipe}-${bIdx}`] = true;
    let userHasil = null;
    const winners = [];
    for (const p of rObj.partai) {
      if (p.pemenang) { winners.push(p.pemenang); continue; }
      if ((p.home === K.klub || p.away === K.klub) && userGh != null && userGa != null) {
        const isHome = p.home === K.klub;
        p.sh = isHome ? userGh : userGa;
        p.sa = isHome ? userGa : userGh;
        const isDraw = userGh === userGa;
        const oppId = isHome ? p.away : p.home;
        let win;
        if (isDraw) {
          win = typeof userPenWin === "boolean"
            ? (userPenWin ? K.klub : oppId)
            : (Math.random() < 0.55 ? K.klub : oppId);
        } else {
          win = userGh > userGa ? K.klub : oppId;
        }
        p.pemenang = win;
        p.pen = isDraw;
        if (isDraw && Array.isArray(userPenScore) && userPenScore.length === 2) {
          p.penScore = isHome ? [userPenScore[0], userPenScore[1]] : [userPenScore[1], userPenScore[0]];
        }
        userHasil = { lolos: win === K.klub, pen: p.pen, penScore: p.penScore || null, babak: rObj.nama, turnamen: tr.nama };
      } else {
        const sim = _simPartaiAi(p.home, p.away);
        p.sh = sim.sh; p.sa = sim.sa; p.pemenang = sim.pemenang; p.pen = sim.pen;
      }
      winners.push(p.pemenang);
    }
    if (winners.length <= 1 || bIdx >= 3) {
      tr.selesai = true;
      tr.juara = winners[0] || null;
      if (tr.juara === K.klub) {
        const c = klubSaya();
        K.manajer.trofi.push({ musim: K.musim, liga: tipe === "eropa" ? "eropa" : c.liga, namaKompetisi: tr.nama, klub: c.nama, id: c.id });
        K.manajer.rep = klip(K.manajer.rep + (tipe === "eropa" ? 10 : 5), 5, 99);
        if (userHasil) userHasil.juara = true;
      }
    } else {
      const nextP = [];
      for (let i = 0; i + 1 < winners.length; i += 2) {
        nextP.push({ home: winners[i], away: winners[i + 1], sh: null, sa: null, pemenang: null });
      }
      tr.babak = bIdx + 1;
      tr.ronde.push({ nama: NAMA_BABAK[tr.babak] || ("Babak " + (tr.babak + 1)), partai: nextP });
    }
    return userHasil;
  }

  /* lawan pekan ke-r (0-based) untuk klub pemain: {id, tandang} */
  function lawanPekan(r) {
    const p = (K.rounds[r] || []).find(([h, t]) => h === K.klub || t === K.klub);
    return p ? { id: p[0] === K.klub ? p[1] : p[0], tandang: p[1] === K.klub } : null;
  }

  /* ------------------------------------------------ target & kepercayaan direksi */
  function target() {
    const c = klubSaya(), n = DUNIA[c.liga].klub.length, kl = klubDunia(K).filter((x) => x.liga === c.liga).sort((a, b) => b.rt - a.rt || b.rep - a.rep);
    const rank = kl.findIndex((x) => x.id === c.id) + 1, pos = rank <= 4 ? rank : Math.min(rank - 1, n - 4);
    const ppg = pos === 1 ? 2.15 : pos <= 4 ? 1.85 : pos <= n / 2 ? 1.4 : 1.05;
    const teks = pos === 1 ? "Target: juara " + DUNIA[c.liga].nama + "." : pos <= 4 ? "Target: finis empat besar." : pos <= n / 2 ? `Target: papan tengah (minimal posisi ${pos}).` : `Target: finis di atas posisi ${pos + 1}.`;
    return { pos, ppg, teks, n };
  }
  function dir(me) {
    const t = target(); if (me.played < 4) return 55;
    const ppg = me.pts / me.played;
    return Math.round(klip(52 + (ppg - t.ppg) * 38 + (t.pos - me.pos) * 1.6, 3, 99));
  }

  /* ------------------------------------------------ pasar manajer: pintu, tawaran, lamaran */
  const bonusPintu = () => { const m = K.manajer; const baruTrofi = m.trofi.filter((t) => t.musim >= K.musim - 2).length; return 8 + baruTrofi * 8 + m.badge.filter((b) => b.jenis === "dunia").length * 14 + m.badge.filter((b) => b.jenis !== "dunia").length * 6; };
  function perbaruiPintu() {
    const klubs = klubDunia(K).filter((c) => c.id !== K.klub && !K.kunci[c.id]);
    K.terbuka = klubs.filter(() => Math.random() < 0.12).map((c) => c.id);
    K.ditolak = {};
  }
  function pintuTerbuka(c) { if (K.kunci[c.id] || c.id === K.klub) return null; if (K.terbuka.includes(c.id)) return "lowongan"; if (c.rep <= K.manajer.rep + bonusPintu()) return "prestasi"; return null; }
  function peluang(c) { return klip(0.5 + (K.manajer.rep - c.rep) / 30 + (K.manajer.trofi.length ? 0.08 : 0), 0.03, 0.95); }
  function rollTawaran() {
    const m = K.manajer, kerja = !!K.klub; K.tawaran = K.tawaran.filter((t) => t.exp >= K.minggu && !K.kunci[t.klubId]);
    const bd = m.badge.some((b) => b.jenis === "dunia") ? 22 : m.badge.length ? 10 : 0, trofi = m.trofi.filter((t) => t.musim >= K.musim - 1).length;
    klubDunia(K).forEach((c) => {
      if (c.id === K.klub || K.kunci[c.id] || K.tawaran.some((t) => t.klubId === c.id) || K.tawaran.length >= 4) return;
      const atas = m.rep + 14 + bd + trofi * 4, bawah = m.rep - 22;
      if (c.rep > atas || c.rep < bawah) return;
      const p = (kerja ? 0.012 : 0.05) * (1 + trofi * 0.5 + (bd ? 1 : 0)) * (K.terbuka.includes(c.id) ? 2.5 : 1);
      if (Math.random() < p) K.tawaran.push({ klubId: c.id, exp: K.minggu + 3 });
    });
  }
  /* satu pekan waktu berlalu ketika tidak punya klub */
  function tungguPekan() {
    K.minggu++; perbaruiPintu(); rollTawaran();
    if (K.minggu >= 38) { musimBaruDunia(); return "musim"; }
    return "pekan";
  }
  function musimBaruDunia() { K.musim++; K.minggu = 0; K.hari = 0; K.kunci = {}; K.pencetak = {}; K.tabel = null; K.manajer.rep = klip(K.manajer.rep - (K.klub ? 0 : 3), 5, 99); perbaruiPintu(); rollTawaran(); }
  function lamar(id) {
    const c = klubDari(K, id); if (!c) return { ok: false, pesan: "Klub tidak ditemukan." };
    const p = pintuTerbuka(c); if (!p) return { ok: false, pesan: `${c.nama} tidak membuka pintu untuk manajer.` };
    if (K.ditolak[id]) return { ok: false, pesan: `${c.nama} sudah menolak lamaranmu pekan ini.` };
    if (Math.random() < peluang(c)) return { ok: true, pesan: `${c.nama} menerima lamaranmu sebagai manajer!` };
    K.ditolak[id] = 1; return { ok: false, pesan: `${c.nama} menolak lamaranmu. Reputasimu belum cukup meyakinkan.` };
  }
  function ambilJabatan(id) { if (K.klub) { tutupRiwayat("Pindah klub"); K.kunci[K.klub] = true; } K.klub = id; gabung(id); mulaiRiwayat(); simpan(); }
  function mundur() { const c = klubSaya(); tutupRiwayat("Mengundurkan diri"); K.kunci[c.id] = true; K.manajer.rep = klip(K.manajer.rep - 2, 5, 99); K.klub = null; K.tabel = null; K.tawaran = []; perbaruiPintu(); rollTawaran(); simpan(); return c; }
  function dipecat() { const c = klubSaya(); tutupRiwayat("Dipecat"); K.kunci[c.id] = true; K.manajer.rep = klip(K.manajer.rep - 5, 5, 99); K.klub = null; K.tabel = null; K.tawaran = []; perbaruiPintu(); rollTawaran(); simpan(); return c; }
  function cekPecat(me) { const d = dir(me); K.rendah = me.played >= 8 && d < 25 ? K.rendah + 1 : 0; return K.rendah >= 3; }

  /* ------------------------------------------------ akhir musim */
  /* skor kinerja manajer sebuah klub: selisih dari target (peringkat kekuatan), poin per laga, bonus juara */
  function skorManajer(t, rankKuat, n) {
    const tgt = rankKuat <= 4 ? rankKuat : Math.min(rankKuat - 1, n - 4), ppg = t.pts / Math.max(1, t.played);
    return { skor: (tgt - t.pos) / (n - 1) * 50 + ppg * 20 + (t.pos === 1 ? 15 : 0), tgt, ppg };
  }
  function rankKuat(tabel) { const o = tabel.slice().sort((a, b) => b.rt - a.rt || b.rep - a.rep); return Object.fromEntries(o.map((t, i) => [t.id, i + 1])); }
  /* simulasi satu liga penuh (tanpa pemain) untuk membandingkan manajer antar-liga */
  function simLigaPenuh(liga) {
    const tabel = klubDunia(K).filter((c) => c.liga === liga).map((c) => baris(c, false)), rounds = buatJadwal(tabel.map((t) => t.id));
    rounds.forEach((_, r) => simRonde(tabel, [], rounds, r, true)); urut(tabel); return tabel;
  }
  function akhirMusim(me, userSquad) {
    const t = target(), c = klubSaya(), m = K.manajer, n = t.n, ppg = me.pts / Math.max(1, me.played), juara = me.pos === 1;
    const lebih = t.pos - me.pos;
    const d = lebih * 1.6 + (juara ? 8 : 0) + (me.pos <= 4 ? 2 : 0); m.rep = klip(Math.round(m.rep + d), 5, 99);
    const cupChamp = !!(K.piala && K.piala.juara === K.klub);
    const eropaTier = me.pos <= 4 ? "ucl" : (me.pos <= 7 || cupChamp ? "uel" : "none");
    K.nextEropaTier = eropaTier;
    const kualifikasiTeks = eropaTier === "ucl"
      ? "Lolos ke Liga Champions Eropa musim depan"
      : eropaTier === "uel"
        ? "Lolos ke Liga Europa musim depan"
        : "Tidak lolos ke kompetisi Eropa musim depan (peringkat di luar zona Eropa)";
    const hasil = { pos: me.pos, target: t.pos, juara, ppg, rep: Math.round(d), lencana: [], dipecat: me.pos > t.pos + Math.max(6, Math.round(n * 0.3)), dunia: [], kualifikasiEropa: eropaTier, kualifikasiTeks };
    if (juara) m.trofi.push({ musim: K.musim, liga: c.liga, klub: c.nama, id: c.id });
    // arsipkan riwayat musim untuk Hall of Fame
    try {
      if (!Array.isArray(K.riwayatMusim)) K.riwayatMusim = [];
      if (!K.riwayatMusim.some((x) => x.musim === K.musim && x.klubId === c.id)) {
        const sortedTbl = (K.tabel || []).slice().sort((a, b) => a.pos - b.pos);
        const juaraLiga = sortedTbl[0] ? sortedTbl[0].club : c.nama;
        const stats = topStatistik(Array.isArray(userSquad) ? userSquad : null, c.nama, c.kode);
        const ts = stats.scorers[0] || null;
        const ta = stats.assists[0] || null;
        K.riwayatMusim.unshift({
          musim: K.musim,
          liga: DUNIA[c.liga].nama,
          klubId: c.id,
          klubSaya: c.nama,
          posSaya: me.pos,
          poinSaya: me.pts,
          juaraLiga,
          juaraPiala: K.piala && K.piala.juara ? ((klubDari(K, K.piala.juara) || {}).nama || K.piala.juara) : "-",
          juaraEropa: K.eropa && K.eropa.juara ? ((klubDari(K, K.eropa.juara) || {}).nama || K.eropa.juara) : (K.eropa ? "-" : "Tidak Lolos"),
          namaEropa: K.eropa ? K.eropa.nama : "-",
          topSkor: ts ? { nama: ts.nama, klub: ts.kode || ts.klub, gol: ts.gol } : null,
          topAssist: ta ? { nama: ta.nama, klub: ta.kode || ta.klub, assist: ta.assist } : null,
        });
      }
    } catch (_) {}
    // manajer terbaik liga: skor tertinggi di antara semua klub liga ini
    const rk = rankKuat(K.tabel), sk = K.tabel.map((x) => ({ x, ...skorManajer(x, rk[x.id], n) })).sort((a, b) => b.skor - a.skor), saya = sk.find((e) => e.x.isUser);
    hasil.skor = Math.round(saya.skor); hasil.terbaikLiga = { klub: sk[0].x.club, skor: Math.round(sk[0].skor) };
    hasil.dunia.push({ liga: c.liga, klub: sk[0].x.club, skor: Math.round(sk[0].skor), saya: true });
    if (sk[0].x.isUser) { m.badge.push({ jenis: c.liga, musim: K.musim, klub: c.nama }); hasil.lencana.push("Manajer Terbaik " + DUNIA[c.liga].nama); }
    // manajer terbaik tiap liga lain (disimulasikan), lalu dibandingkan antar-liga
    let terbaikLain = { skor: -1 };
    LIGA_KODE.filter((l) => l !== c.liga).forEach((l) => {
      const tb = simLigaPenuh(l), r2 = rankKuat(tb), nn = tb.length, e = tb.map((x) => ({ x, ...skorManajer(x, r2[x.id], nn) })).sort((a, b) => b.skor - a.skor)[0];
      hasil.dunia.push({ liga: l, klub: e.x.club, skor: Math.round(e.skor) });
      if (e.skor > terbaikLain.skor) terbaikLain = { skor: e.skor, klub: e.x.club };
    });
    hasil.dunia.sort((a, b) => b.skor - a.skor);
    hasil.terbaikDunia = hasil.dunia[0];
    if (saya.skor >= terbaikLain.skor && saya.skor >= sk[0].skor - 1e-9) { m.badge.push({ jenis: "dunia", musim: K.musim, klub: c.nama }); hasil.lencana.push("Manajer Terbaik Dunia"); }
    K.selesai = true; return hasil;
  }
  function musimBaruKlub() { K.musim++; K.minggu = 0; K.hari = 0; K.kunci = {}; K.pencetak = {}; K.selesai = false; K.rendah = 0; K.tabel = bangunTabel(0); const tier = K.nextEropaTier || (klubSaya() && klubSaya().rep >= 72 ? "ucl" : "uel"); siapkanTurnamen(tier); perbaruiPintu(); K.tawaran = []; rollTawaran(); }

  /* ------------------------------------------------ parameter skuad untuk server */
  function paramSkuad() {
    const c = klubSaya(), bintang = (BINTANG[c.id] || []).slice(); const kas = Math.round((6 + c.rep * 0.55) * 1_000_000 / 100_000) * 100_000;
    return { rata: c.rt, pool: DUNIA[c.liga].pool, nama: c.nama, bintang, kas, klub_id: c.custom ? null : c.id };
  }
  function rata(id) { const c = klubDari(K, id); return c ? c.rt : 65; }
  function simpanMeta() {
    try {
      const c = klubSaya(), me = K.tabel && K.tabel.find((t) => t.isUser), n = slot(), mk = `fm-slot-meta-${n}`, lama = JSON.parse(localStorage.getItem(mk) || "null") || {};
      localStorage.setItem(mk, JSON.stringify({ manajer: K.manajer.nama, foto: K.manajer.foto, klub: c ? c.nama : "Tanpa klub", liga: c ? DUNIA[c.liga].nama : "-", tanggal: `Musim ${K.musim}/${String(K.musim + 1).slice(2)} · Pekan ${K.minggu}`, pos: me ? me.pos : null, main: me ? me.played : K.minggu, poin: me ? me.pts : 0, rep: K.manajer.rep, diperbarui: Date.now(), baru: false, id: lama.id }));
    } catch (e) { /* abaikan */ }
  }
  return { get K() { return K; }, set K(v) { K = v; }, slot, muat, simpan, ada, hapus, baru, klubDunia, klubDari, klubSaya, klubAcak, bangunTabel, catat, urut, simRonde, jadwalBaru, target, dir, pintuTerbuka, peluang, lamar, ambilJabatan, mundur, dipecat, cekPecat, tungguPekan, akhirMusim, musimBaruKlub, rollTawaran, perbaruiPintu, lawanPekan, buatJadwal, paramSkuad, rata, total, simpanMeta, bonusPintu, mulaiRiwayat, tutupRiwayat, topStatistik, backfillPencetak, reconcilePencetak, catatStatKlub, siapkanTurnamen, pastikanTurnamen, cekLagaPialaPekan, simBabakPiala, riwayatMusim: () => (K && Array.isArray(K.riwayatMusim) ? K.riwayatMusim.slice() : []) };
})();
