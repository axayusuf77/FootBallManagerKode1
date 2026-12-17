/* Ekonomi klub: negara pemain, bursa transfer (beli/jual), kas, dan kotak masuk (menggantikan ekonomi.py). */
(function (root) {
  "use strict";

  const isNode = typeof require === "function" && typeof module !== "undefined" && module.exports;
  const MS = isNode ? require("./match_sim.js") : root.FM_SIM;
  const SK = isNode ? require("./skuad.js") : root.FM_SKUAD;
  const PRNG = isNode ? require("./prng.js") : root.FM_PRNG;
  const SeededRNG = PRNG.SeededRNG;

  const KAS_AWAL = 25_500_000;
  const MAKS_SKUAD = 28;
  const MIN_SKUAD = 18;
  const LIGA_NAMA = { laliga: "La Liga", epl: "Premier League", bundes: "Bundesliga", seriea: "Serie A", ligue1: "Ligue 1" };
  const MAKS_KLUB = 27;
  const MIN_KLUB = 21;

  const NEGARA = {
    ID: ["Indonesia", MS.DEPAN, MS.BELAKANG, ["Persebaya Surabaya", "PSM Makassar", "Madura United", "Dewa United", "Bhayangkara FC"]],
    MY: ["Malaysia", ["Faisal", "Hafiz", "Syafiq", "Amirul", "Zaim", "Safawi", "Arif", "Danial", "Aiman", "Nazmi"],
      ["Abdullah", "Rahman", "Ismail", "Hassan", "Yusof", "Razak", "Kamal", "Omar", "Salleh", "Ibrahim"], ["Johor DT", "Selangor FC", "Terengganu FC"]],
    JP: ["Jepang", ["Haruto", "Ren", "Sota", "Kaito", "Yuto", "Takumi", "Daiki", "Ryo", "Shun", "Kenta"],
      ["Tanaka", "Suzuki", "Watanabe", "Yamamoto", "Kobayashi", "Saito", "Kato", "Mori", "Hayashi", "Ogawa"], ["Kawasaki Frontale", "Vissel Kobe", "Gamba Osaka"]],
    KR: ["Korea Selatan", ["Min-jun", "Seo-jun", "Ji-ho", "Hyun-woo", "Dong-hyun", "Sung-min", "Jae-won", "Tae-yang", "Joon-ho", "Woo-jin"],
      ["Kim", "Lee", "Park", "Choi", "Jung", "Kang", "Cho", "Yoon", "Jang", "Lim"], ["Ulsan HD", "Jeonbuk Motors", "Pohang Steelers"]],
    AU: ["Australia", ["Jack", "Liam", "Mitchell", "Riley", "Connor", "Harry", "Lachlan", "Cooper", "Jordan", "Nathan"],
      ["Smith", "Taylor", "Wilson", "Brown", "Walker", "Evans", "Hughes", "Murray", "Collins", "Reid"], ["Melbourne City", "Sydney FC", "Brisbane Roar"]],
    NL: ["Belanda", ["Daan", "Sven", "Jesse", "Bram", "Thijs", "Luuk", "Niels", "Ruben", "Tim", "Joris"],
      ["de Vries", "van Dijk", "Bakker", "Visser", "Smit", "Meijer", "Mulder", "de Boer", "Bos", "Vos"], ["FC Utrecht", "Heerenveen", "NEC Nijmegen"]],
    ES: ["Spanyol", ["Alejandro", "Pablo", "Sergio", "Adrián", "Iván", "Raúl", "Álvaro", "Diego", "Mario", "Hugo"],
      ["García", "Martínez", "López", "Sánchez", "Romero", "Navarro", "Ortega", "Molina", "Cano", "Vega"], ["Real Sociedad B", "Girona", "Villarreal B"]],
    FR: ["Prancis", ["Lucas", "Hugo", "Théo", "Mathis", "Antoine", "Baptiste", "Maxime", "Nolan", "Enzo", "Léo"],
      ["Martin", "Bernard", "Dubois", "Moreau", "Laurent", "Lefèvre", "Girard", "Fontaine", "Roux", "Mercier"], ["Stade Rennais B", "Lille B", "Nantes"]],
    EN: ["Inggris", ["Harry", "Jack", "Oliver", "George", "Callum", "Ben", "Josh", "Tom", "Luke", "Reece"],
      ["Clarke", "Hughes", "Wright", "Bennett", "Parker", "Holmes", "Barnes", "Fletcher", "Webb", "Cole"], ["Leeds Reserves", "Bristol City", "Stoke City"]],
    BR: ["Brasil", ["Gabriel", "Matheus", "Lucas", "Thiago", "Rafael", "Vinícius", "Caio", "Bruno", "Gustavo", "Felipe"],
      ["Silva", "Santos", "Oliveira", "Souza", "Pereira", "Costa", "Rodrigues", "Almeida", "Nascimento", "Lima"], ["Bahia", "Fortaleza", "Goiás"]],
    AR: ["Argentina", ["Matías", "Nicolás", "Facundo", "Lautaro", "Franco", "Santiago", "Agustín", "Tomás", "Leandro", "Emiliano"],
      ["Fernández", "Gómez", "Rodríguez", "Díaz", "Acosta", "Benítez", "Sosa", "Ríos", "Ledesma", "Ferreyra"], ["Rosario Central", "Lanús", "Talleres"]],
    NG: ["Nigeria", ["Chinedu", "Emeka", "Tunde", "Kelechi", "Ifeanyi", "Samuel", "Victor", "Chukwu", "Ahmed", "Segun"],
      ["Okafor", "Adeyemi", "Okonkwo", "Balogun", "Eze", "Abubakar", "Ndidi", "Ogunleye", "Obi", "Musa"], ["Enyimba", "Rangers Enugu", "Plateau United"]],
    GH: ["Ghana", ["Kwame", "Kofi", "Yaw", "Kwesi", "Daniel", "Joseph", "Isaac", "Emmanuel", "Mohammed", "Samuel"],
      ["Mensah", "Owusu", "Boateng", "Appiah", "Asante", "Addo", "Darko", "Ofori", "Tetteh", "Quaye"], ["Asante Kotoko", "Hearts of Oak", "Medeama"]],
    SN: ["Senegal", ["Mamadou", "Ousmane", "Cheikh", "Ibrahima", "Moussa", "Papa", "Abdou", "Idrissa", "Pape", "Souleymane"],
      ["Diop", "Ndiaye", "Fall", "Sow", "Gueye", "Sarr", "Diallo", "Mbaye", "Ba", "Thiam"], ["Génération Foot", "Teungueth", "Jaraaf"]],
    IT: ["Italia", MS.POOLS.IT[0], MS.POOLS.IT[1], ["Cagliari", "Lecce", "Parma"]],
    DE: ["Jerman", MS.POOLS.DE[0], MS.POOLS.DE[1], ["Hannover", "Nürnberg", "Schalke"]],
  };
  const BOBOT_NEGARA = { ID: 6, MY: 2, JP: 2, KR: 2, AU: 1, NL: 2, ES: 2, FR: 2, EN: 2, BR: 3, AR: 2, NG: 2, GH: 1, SN: 1 };
  const ABAD = ["Persib Bandung", "Persija Jakarta", "Bali United", "Borneo FC", "Arema FC"];

  function nilaiPasar(ovr, umur) {
    const f = umur <= 22 ? 1.3 : umur <= 27 ? 1.0 : umur <= 30 ? 0.8 : 0.5;
    return Math.round((600_000 * Math.exp((ovr - 60) * 0.12) * f) / 50_000) * 50_000;
  }

  function gajiMingguan(ovr) {
    return Math.round((1500 * Math.exp((ovr - 55) * 0.1)) / 500) * 500;
  }

  function _ovr(r) {
    return Math.round(SK._pemain(r).rating(r.pos));
  }

  function _note(r) {
    const top = Object.entries(r.stat).sort((a, b) => b[1] - a[1]).slice(0, 3);
    return `Unggul di ${top.map(([k]) => k.replace(/_/g, " ")).join(", ")}.`;
  }

  function _grade(ovr, rata) {
    const d = ovr - rata;
    return d >= 9 ? "A+" : d >= 6 ? "A" : d >= 3 ? "B+" : d >= 0 ? "B" : "C+";
  }

  function _catatUang(d, judul, jumlah, tipe = "info") {
    d.keuangan_log = d.keuangan_log || [];
    d.keuangan_log.unshift({
      judul,
      jumlah: Math.round(jumlah),
      saldo: Math.round(d.kas || 0),
      tipe,
      waktu: d.riwayat && d.riwayat.length ? `Laga ke-${d.riwayat.length}` : "Awal musim",
    });
    if (d.keuangan_log.length > 25) d.keuangan_log.length = 25;
  }

  function jendelaTerbuka(b = {}) {
    if (b && b.bebas === true) return true;
    try {
      if (typeof localStorage !== "undefined" && localStorage.getItem("fm-transfer-window") === "free") return true;
    } catch (_) {}
    if (b && b.minggu != null) {
      const w = Number(b.minggu);
      return w <= 6 || (w >= 18 && w <= 23);
    }
    return true;
  }

  function _pesan(d, kategori, judul, pengirim, isi) {
    d.inbox = d.inbox || [];
    const nid = d.inbox.reduce((mx, m) => Math.max(mx, m.id || 0), 0) + 1;
    d.inbox.unshift({
      id: nid,
      kategori,
      judul,
      pengirim,
      waktu: d.riwayat && d.riwayat.length ? `Laga ke-${d.riwayat.length}` : "Awal musim",
      dibaca: false,
      isi,
    });
    if (d.inbox.length > 40) d.inbox.length = 40;
  }

  function rataSkuad(d) {
    const ov = d.pemain.map(_ovr).sort((a, b) => b - a).slice(0, 14);
    return ov.reduce((s, x) => s + x, 0) / Math.max(1, ov.length);
  }

  function _roster(d, kid) {
    const ov = d && d.dunia && d.dunia[kid];
    if (ov !== undefined) return ov;
    const c = SK.duniaKlub(kid);
    return c ? c.pemain : [];
  }

  function _kekuatanKlub(kid, d = null) {
    const ov = _roster(d, kid).map((r) => r.ea || _ovr(r)).sort((a, b) => b - a).slice(0, 14);
    return ov.length ? ov.reduce((s, x) => s + x, 0) / ov.length : 60;
  }

  function _entri(d, rng, kid, r, i, rata) {
    const copy = JSON.parse(JSON.stringify(r));
    delete copy.ea;
    const ovr = _ovr(copy);
    const nilai = nilaiPasar(ovr, copy.umur);
    const kuat = _kekuatanKlub(kid, d);
    const f = rng.uniform(1.0, 1.3) * (kuat >= 80 ? 1.1 : 1.0);
    return {
      id: rng.randint(10_000, 99_999) + i * 100_000,
      pemain: copy,
      klub: SK.duniaKlub(kid).nama,
      klub_id: kid,
      ovr,
      nilai,
      reserve: Math.round((nilai * f) / 50_000) * 50_000,
      gaji: gajiMingguan(ovr),
      grade: _grade(ovr, rata),
      catatan: _note(copy),
    };
  }

  function _pasarAcak(d, rng, rata) {
    const dipakai = new Set(d.pemain.map((r) => r.nama));
    const kode = Object.keys(BOBOT_NEGARA);
    const bobot = kode.map((k) => BOBOT_NEGARA[k]);
    const posisi = ["GK", "CB", "CB", "LB", "RB", "CDM", "CM", "CM", "CAM", "LW", "RW", "ST"];
    rng.shuffle(posisi);
    const pasar = [];
    for (let i = 0; i < posisi.length; i++) {
      const pos = posisi[i];
      const n = rng.choices(kode, bobot)[0];
      const [, depan, belakang, klub] = NEGARA[n];
      const base = MS.buatPemain(pos, rng.gauss(rata, 6), rng, dipakai);
      let nama = base.nama;
      for (let t = 0; t < 30; t++) {
        nama = `${rng.choice(depan)} ${rng.choice(belakang)}`;
        if (!dipakai.has(nama)) break;
      }
      dipakai.add(nama);
      base.nama = nama;
      const r = SK._rekam(base);
      r.negara = n;
      const ovr = _ovr(r);
      const nilai = nilaiPasar(ovr, r.umur);
      pasar.push({
        id: rng.randint(10_000, 99_999) + i * 100_000,
        pemain: r,
        klub: n !== "ID" ? rng.choice(klub.concat(ABAD.slice(0, 2))) : rng.choice(klub),
        ovr,
        nilai,
        reserve: Math.round((nilai * rng.uniform(0.93, 1.08)) / 50_000) * 50_000,
        gaji: gajiMingguan(ovr),
        grade: _grade(ovr, rata),
        catatan: _note(r),
      });
    }
    pasar.sort((a, b) => b.ovr - a.ovr);
    d.pasar = pasar;
  }

  function pasarBaru(d, rng = null, filt = null) {
    rng = rng || new SeededRNG();
    const rata = rataSkuad(d);
    const dipakai = new Set(d.pemain.map((r) => r.nama));
    const sendiri = d.klub_id;
    const klubs = SK.semuaKlubIds().filter((k) => k !== sendiri && _roster(d, k).length > MIN_KLUB);
    if (!klubs.length) {
      _pasarAcak(d, rng, rata);
      return;
    }
    const kand = [];
    for (const k of klubs) {
      if (filt && filt.liga && k.split("-")[0] !== filt.liga) continue;
      for (const r of _roster(d, k)) {
        if (dipakai.has(r.nama)) continue;
        if (filt) {
          const o = _ovr(r);
          if (filt.pos && r.pos !== filt.pos) continue;
          if (filt.min && o < parseInt(filt.min, 10)) continue;
          if (filt.q && !r.nama.toLowerCase().includes(String(filt.q).toLowerCase())) continue;
        }
        kand.push([k, r]);
      }
    }
    let pilih = [];
    if (filt) {
      kand.sort((a, b) => _ovr(b[1]) - _ovr(a[1]));
      pilih = kand.slice(0, 30);
    } else {
      const posisi = ["GK", "CB", "CB", "LB", "RB", "CDM", "CM", "CM", "CAM", "LW", "RW", "ST"];
      rng.shuffle(posisi);
      const chosenSet = new Set();
      for (const pos of posisi) {
        let c = kand.filter((kr) => kr[1].pos === pos && !chosenSet.has(kr) && rata - 6 <= _ovr(kr[1]) && _ovr(kr[1]) <= rata + 10);
        if (!c.length) {
          c = kand
            .filter((kr) => kr[1].pos === pos && !chosenSet.has(kr))
            .sort((a, b) => Math.abs(_ovr(a[1]) - rata - 2) - Math.abs(_ovr(b[1]) - rata - 2))
            .slice(0, 15);
        }
        if (c.length) {
          const pick = rng.choice(c);
          chosenSet.add(pick);
          pilih.push(pick);
        }
      }
    }
    d.pasar = pilih.map(([k, r], i) => _entri(d, rng, k, r, i, rata)).sort((a, b) => b.ovr - a.ovr);
  }

  function _ubahKlub(d, kid, fn) {
    const ros = _roster(d, kid).map((r) => JSON.parse(JSON.stringify(r)));
    fn(ros);
    d.dunia = d.dunia || {};
    d.dunia[kid] = ros;
  }

  function _pengganti(pos, ovr, rng, namaPakai) {
    const n = rng.choice(["ES", "EN", "FR", "IT", "DE"]);
    const p = MS.buatPemain(pos, Math.max(50, ovr - rng.uniform(2, 8)), rng, namaPakai, n);
    const r = SK._rekam(p);
    r.negara = n;
    r.ea = Math.round(_ovr(r));
    return r;
  }

  function euro(x) {
    return "€" + Math.round(x).toLocaleString("en-US");
  }

  function pastikan(d) {
    let ubah = false;
    for (const r of d.pemain || []) {
      if (!r.negara) { r.negara = "ID"; ubah = true; }
    }
    if (d.kas === undefined) { d.kas = KAS_AWAL; ubah = true; }
    if (!d.inbox) {
      d.inbox = [];
      _pesan(d, "MANAJEMEN & KEUANGAN", "Selamat Datang, Coach!", "Dewan Direksi Klub",
        `Kami mempercayakan skuad ${d.nama} kepada Anda. Dana transfer awal ${euro(d.kas)}. Gunakan Bursa Transfer untuk memperkuat tim, atur susunan di tab Taktik, dan latih skill pemain lewat profilnya atau Pusat Latihan Massal.`);
      ubah = true;
    }
    if (!d.pasar) {
      pasarBaru(d);
      if (d.pasar.length) {
        _pesan(d, "LAPORAN SCOUTING", "Daftar Pemantauan Pertama Siap", "Tim Pemandu Bakat",
          `Tim pemandu bakat telah menyusun 12 target di Bursa Transfer. Pemain terbaik: ${d.pasar[0].pemain.nama} (${d.pasar[0].pemain.pos}, OVR ${d.pasar[0].ovr}).`);
      }
      ubah = true;
    }
    return ubah;
  }

  function muat() {
    const d = SK.muat();
    if (!d) return null;
    if (pastikan(d)) SK.simpan(d);
    return d;
  }

  function pasarJson() {
    const d = muat();
    if (!d) return { ada: false };
    return {
      ada: true,
      kas: d.kas,
      jumlah: d.pemain.length,
      maks: MAKS_SKUAD,
      pasar: (d.pasar || []).map((x) => ({
        id: x.id,
        nama: x.pemain.nama,
        umur: x.pemain.umur,
        pos: x.pemain.pos,
        negara: x.pemain.negara,
        klub: x.klub,
        liga: LIGA_NAMA[String(x.klub_id || "").split("-")[0]] || "",
        ovr: x.ovr,
        nilai: x.nilai,
        gaji: x.gaji,
        grade: x.grade,
        catatan: x.catatan,
        stat: Object.fromEntries(Object.entries(x.pemain.stat).map(([k, v]) => [k, Math.round(v)])),
        skill: Object.entries(x.pemain.skill || {}).map(([k, v]) => ({ nama: MS.STORE.SKILL[k].nama, level: v })),
      })),
    };
  }

  function tawar(b) {
    const d = muat();
    if (!jendelaTerbuka(b)) {
      throw new Error("Jendela transfer sedang TUTUP (buka pekan 1–6 & 18–23, atau aktifkan bebas di Pengaturan).");
    }
    const tid = parseInt(b.id ?? -1, 10);
    const x = d.pasar.find((p) => p.id === tid);
    const nominal = Math.round(Number(b.nominal || 0));
    if (!x) throw new Error("Pemain sudah tidak tersedia.");
    if (d.pemain.length >= MAKS_SKUAD) throw new Error(`Skuad penuh (maksimal ${MAKS_SKUAD} pemain). Jual pemain dulu.`);
    if (nominal <= 0) throw new Error("Nominal tawaran tidak valid.");
    if (nominal > d.kas) throw new Error("Dana transfer tidak mencukupi.");

    const r = x.pemain;
    if (nominal >= x.reserve) {
      d.kas -= nominal;
      r.kontrak = 3;
      r.pinjaman = null;
      d.pemain.push(r);
      _catatUang(d, `Transfer masuk: ${r.nama}`, -nominal, "keluar");
      d.pasar = d.pasar.filter((p) => p !== x);
      if (x.klub_id) {
        const rng = new SeededRNG();
        const pakai = new Set();
        for (const k of SK.semuaKlubIds()) for (const q of _roster(d, k)) pakai.add(q.nama);
        _ubahKlub(d, x.klub_id, (ros) => {
          const filtered = ros.filter((q) => q.nama !== r.nama);
          ros.length = 0;
          ros.push(...filtered, _pengganti(r.pos, x.ovr, rng, pakai));
        });
      }
      _pesan(d, "TRANSFER", `Transfer Selesai: ${r.nama}`, "Direktur Olahraga",
        `${r.nama} (${r.pos}, ${(NEGARA[r.negara] || ["Dunia"])[0]}, ${r.umur} tahun) resmi bergabung dari ${x.klub} dengan biaya ${euro(nominal)}. Gaji mingguan ${euro(x.gaji)}. Sisa dana transfer ${euro(d.kas)}.`);
      SK.simpan(d);
      return { hasil: "diterima", kas: d.kas, nama: r.nama };
    }
    if (nominal >= x.reserve * 0.85) {
      const minta = Math.round(x.reserve / 50_000) * 50_000;
      return { hasil: "balasan", minta, pesan: `${x.klub} menolak, tetapi terbuka untuk ${euro(minta)}.` };
    }
    return { hasil: "ditolak", pesan: `${x.klub} menolak mentah-mentah: tawaran terlalu jauh di bawah valuasi.` };
  }

  function pinjam(b) {
    const d = muat();
    if (!jendelaTerbuka(b)) {
      throw new Error("Jendela transfer sedang TUTUP (buka pekan 1–6 & 18–23, atau ubah di Pengaturan).");
    }
    const tid = parseInt(b.id ?? -1, 10);
    const x = d.pasar.find((p) => p.id === tid);
    if (!x) throw new Error("Pemain sudah tidak tersedia.");
    if (d.pemain.length >= MAKS_SKUAD) throw new Error(`Skuad penuh (maksimal ${MAKS_SKUAD} pemain).`);
    const biayaPinjam = Math.max(100_000, Math.round((x.nilai * 0.16) / 50_000) * 50_000);
    if (biayaPinjam > d.kas) throw new Error(`Dana tidak cukup: biaya peminjaman butuh ${euro(biayaPinjam)}.`);
    const r = JSON.parse(JSON.stringify(x.pemain));
    r.kontrak = 1;
    r.pinjaman = {
      asal_klub: x.klub,
      asal_id: x.klub_id || null,
      biaya: biayaPinjam,
      opsi_beli: Math.round((x.nilai * 0.92) / 50_000) * 50_000,
    };
    d.kas -= biayaPinjam;
    d.pemain.push(r);
    d.pasar = d.pasar.filter((p) => p !== x);
    _catatUang(d, `Pinjam 1 musim: ${r.nama}`, -biayaPinjam, "keluar");
    _pesan(d, "TRANSFER", `Peminjaman Resmi: ${r.nama}`, "Direktur Olahraga",
      `${r.nama} dipinjam selama 1 musim dari ${x.klub} dengan biaya ${euro(biayaPinjam)} (opsi beli permanen ${euro(r.pinjaman.opsi_beli)}).`);
    SK.simpan(d);
    return { ok: true, nama: r.nama, biaya: biayaPinjam, kas: d.kas };
  }

  function tebusPinjaman(b) {
    const d = muat();
    const r = d.pemain.find((p) => p.nama === b.nama);
    if (!r || !r.pinjaman) throw new Error("Pemain bukan pemain pinjaman.");
    const harga = r.pinjaman.opsi_beli || nilaiPasar(_ovr(r), r.umur);
    if (harga > d.kas) throw new Error(`Kas tidak cukup untuk menebus (${euro(harga)}).`);
    d.kas -= harga;
    const asal = r.pinjaman.asal_klub;
    r.pinjaman = null;
    r.kontrak = 3;
    _catatUang(d, `Tebus permanen: ${r.nama}`, -harga, "keluar");
    _pesan(d, "TRANSFER", `Permanen: ${r.nama}`, "Direktur Olahraga",
      `${r.nama} resmi ditebus permanen dari ${asal} senilai ${euro(harga)} dengan kontrak 3 tahun.`);
    SK.simpan(d);
    return { ok: true, kas: d.kas, biaya: harga };
  }

  function perpanjangKontrak(b) {
    const d = muat();
    const r = d.pemain.find((p) => p.nama === b.nama);
    if (!r) throw new Error("Pemain tidak ditemukan.");
    if (r.pinjaman) throw new Error("Pemain pinjaman harus ditebus permanen dulu.");
    const tahun = Math.max(1, Math.min(5, parseInt(b.tahun || 3, 10)));
    const ovr = _ovr(r);
    const gaji = gajiMingguan(ovr);
    const bonusSign = Math.max(50_000, Math.round((gaji * tahun * 2.5) / 10_000) * 10_000);
    if (bonusSign > d.kas) throw new Error(`Dana tidak cukup untuk bonus tanda tangan (${euro(bonusSign)}).`);
    d.kas -= bonusSign;
    r.kontrak = tahun;
    _catatUang(d, `Perpanjang kontrak ${r.nama} (${tahun} th)`, -bonusSign, "keluar");
    _pesan(d, "MANAJEMEN & KEUANGAN", `Kontrak Baru: ${r.nama}`, "Direktur Olahraga",
      `${r.nama} menandatangani perpanjangan kontrak ${tahun} musim dengan gaji ${euro(gaji)}/minggu (bonus ${euro(bonusSign)}).`);
    SK.simpan(d);
    return { ok: true, kontrak: r.kontrak, biaya: bonusSign, kas: d.kas };
  }

  function akademiJson() {
    const d = muat();
    if (!d) return { ada: false, prospek: [] };
    return {
      ada: true,
      kas: d.kas,
      jumlah: d.pemain.length,
      maks: MAKS_SKUAD,
      prospek: (d.akademi || []).map((r, i) => ({
        idx: i,
        nama: r.nama,
        umur: r.umur,
        pos: r.pos,
        negara: r.negara || "ID",
        ovr: _ovr(r),
        bakat: r.bakat || Math.min(94, _ovr(r) + 12),
        skill: Object.entries(r.skill || {}).map(([k, v]) => ({ id: k, nama: (MS.STORE.SKILL[k] || {}).nama || k, level: v })),
      })),
    };
  }

  function promosiAkademi(b) {
    const d = muat();
    if (!d) throw new Error("Skuad belum ada.");
    if (d.pemain.length >= MAKS_SKUAD) throw new Error(`Skuad penuh (maksimal ${MAKS_SKUAD} pemain).`);
    const idx = parseInt(b.idx ?? -1, 10);
    const ak = d.akademi || [];
    if (!(idx >= 0 && idx < ak.length)) throw new Error("Pemain akademi tidak ditemukan.");
    const r = ak.splice(idx, 1)[0];
    r.kontrak = 4;
    r.pinjaman = null;
    d.pemain.push(r);
    _pesan(d, "SKILLING & AKADEMI", `Promosi Akademi: ${r.nama}`, "Kepala Akademi Muda",
      `${r.nama} (${r.pos}, ${r.umur} th, OVR ${_ovr(r)}, potensi ${r.bakat || 82}) dipromosikan dari tim U-18 ke skuad utama!`);
    SK.simpan(d);
    return { ok: true, nama: r.nama, jumlah: d.pemain.length };
  }

  function keuanganJson() {
    const d = muat();
    if (!d) return { ada: false };
    const totalGaji = (d.pemain || []).reduce((s, r) => s + gajiMingguan(_ovr(r)), 0);
    return {
      ada: true,
      kas: d.kas,
      total_gaji: totalGaji,
      jumlah: (d.pemain || []).length,
      log: d.keuangan_log || [],
    };
  }

  function hadiahKompetisi(b) {
    const d = muat();
    if (!d) return { ok: false };
    const nom = Math.round(Number((b && b.nominal) || 0));
    const judul = String((b && b.judul) || "Hadiah Kompetisi");
    if (nom !== 0) {
      d.kas += nom;
      _catatUang(d, judul, nom, nom >= 0 ? "masuk" : "keluar");
      _pesan(d, "MANAJEMEN & KEUANGAN", judul, "Dewan Direksi Klub",
        `${judul}: klub menerima ${euro(nom)}. Kas sekarang ${euro(d.kas)}.`);
      SK.simpan(d);
    }
    return { ok: true, kas: d.kas };
  }

  const FASILITAS_CFG = {
    stadion: { nama: "Stadion Klub", biaya: [0, 2_000_000, 5_000_000, 10_000_000, 18_000_000], desk: "Meningkatkan pendapatan tiket laga +20% per level." },
    latihan: { nama: "Pusat Latihan", biaya: [0, 1_800_000, 4_500_000, 9_000_000, 16_000_000], desk: "Menambah +15% XP skill & +2 pemulihan stamina per level." },
    akademi: { nama: "Akademi Muda U-18", biaya: [0, 1_500_000, 4_000_000, 8_000_000, 14_000_000], desk: "Meningkatkan rating & potensi bibit muda (+2 OVR/level)." },
  };

  function fasilitasJson() {
    const d = muat();
    if (!d) return { ada: false };
    const f = Object.assign({ stadion: 1, latihan: 1, akademi: 1 }, d.fasilitas || {});
    const bonusText = {
      stadion: (lv) => `+${(lv - 1) * 20}% pemasukan tiket laga`,
      latihan: (lv) => `+${(lv - 1) * 15}% XP skill & +${(lv - 1) * 2} stamina pulih`,
      akademi: (lv) => `+${(lv - 1) * 2} OVR bibit muda U-18`,
    };
    return {
      ada: true,
      kas: d.kas,
      fasilitas: f,
      daftar: Object.entries(FASILITAS_CFG).map(([k, cfg]) => {
        const lv = Math.max(1, Math.min(5, f[k] || 1));
        return {
          jenis: k,
          nama: cfg.nama,
          level: lv,
          maks: 5,
          biaya_naik: lv < 5 ? cfg.biaya[lv] : null,
          desk: cfg.desk,
          efek: cfg.desk,
          bonus_teks: lv > 1 ? bonusText[k](lv) : "Standar dasar (Lv 1)",
        };
      }),
    };
  }

  function upgradeFasilitas(b) {
    const d = muat();
    if (!d) throw new Error("Skuad belum ada.");
    const jenis = b && b.jenis;
    const cfg = FASILITAS_CFG[jenis];
    if (!cfg) throw new Error("Jenis fasilitas tidak dikenal.");
    d.fasilitas = Object.assign({ stadion: 1, latihan: 1, akademi: 1 }, d.fasilitas || {});
    const lv = d.fasilitas[jenis] || 1;
    if (lv >= 5) throw new Error(`${cfg.nama} sudah mencapai level maksimal (Lv 5).`);
    const biaya = cfg.biaya[lv];
    if ((d.kas || 0) < biaya) throw new Error(`Kas tidak cukup: butuh ${euro(biaya)}.`);
    d.kas -= biaya;
    d.fasilitas[jenis] = lv + 1;
    _catatUang(d, `Upgrade ${cfg.nama} → Lv ${lv + 1}`, -biaya, "keluar");
    _pesan(d, "MANAJEMEN & KEUANGAN", `Fasilitas Ditingkatkan: ${cfg.nama}`, "Dewan Direksi Klub",
      `${cfg.nama} resmi ditingkatkan ke Level ${lv + 1} dengan biaya ${euro(biaya)}.`);
    if (jenis === "akademi") SK.generateAkademi(d, 4, new SeededRNG());
    SK.simpan(d);
    return { ok: true, jenis, level: lv + 1, kas: d.kas, pesan: `${cfg.nama} resmi ditingkatkan ke Level ${lv + 1}!` };
  }

  function _cekJual(d, r) {
    if (d.pemain.length <= MIN_SKUAD) throw new Error(`Skuad minimal ${MIN_SKUAD} pemain.`);
    if (r.pos === "GK" && d.pemain.filter((p) => p.pos === "GK").length <= 2) {
      throw new Error("Minimal harus ada 2 kiper di skuad.");
    }
  }

  function tawaranJual(b) {
    const d = muat();
    const r = d.pemain.find((p) => p.nama === b.nama);
    if (!r) throw new Error("Pemain tidak ditemukan.");
    _cekJual(d, r);
    const rng = new SeededRNG();
    const ovr = _ovr(r);
    const nilai = nilaiPasar(ovr, r.umur);
    const harga = Math.round((nilai * rng.uniform(0.85, 1.12)) / 50_000) * 50_000;
    const pembeli = SK.semuaKlubIds().filter((k) => k !== d.klub_id && _roster(d, k).length < MAKS_KLUB && Math.abs(_kekuatanKlub(k, d) - ovr) <= 8);
    const kid = pembeli.length ? rng.choice(pembeli) : null;
    const klub = kid ? SK.duniaKlub(kid).nama : rng.choice(ABAD.concat(["Persik Kediri", "Dewa United", "Madura United"]));
    d.tawaran_jual = d.tawaran_jual || {};
    d.tawaran_jual[r.nama] = { klub, klub_id: kid, harga };
    SK.simpan(d);
    return { klub, harga, nilai };
  }

  function jual(b) {
    const d = muat();
    const r = d.pemain.find((p) => p.nama === b.nama);
    const t = d.tawaran_jual && d.tawaran_jual[b.nama];
    if (!r || !t) throw new Error("Tidak ada tawaran untuk pemain ini.");
    _cekJual(d, r);
    const idx = d.pemain.indexOf(r);
    if (idx >= 0) d.pemain.splice(idx, 1);
    if (t.klub_id) {
      const rr = JSON.parse(JSON.stringify(r));
      rr.ea = Math.round(_ovr(rr));
      _ubahKlub(d, t.klub_id, (ros) => {
        ros.push(rr);
        if (ros.length > MAKS_KLUB) {
          const weakest = ros.filter((q) => q !== rr).reduce((mn, q) => ((q.ea || _ovr(q)) < (mn.ea || _ovr(mn)) ? q : mn));
          const wi = ros.indexOf(weakest);
          if (wi >= 0) ros.splice(wi, 1);
        }
      });
    }
    d.kas += t.harga;
    _catatUang(d, `Penjualan pemain: ${r.nama}`, t.harga, "masuk");
    delete d.tawaran_jual[r.nama];
    _pesan(d, "TRANSFER", `Penjualan: ${r.nama}`, "Direktur Olahraga",
      `${r.nama} dijual ke ${t.klub} seharga ${euro(t.harga)}. Dana transfer sekarang ${euro(d.kas)}.`);
    SK.simpan(d);
    return { ok: true, kas: d.kas };
  }

  function inboxJson() {
    const d = muat();
    if (!d) return { ada: false, pesan: [] };
    return { ada: true, pesan: d.inbox || [] };
  }

  function baca(b) {
    const d = muat();
    for (const m of d.inbox || []) {
      if (b.semua || m.id === b.id) m.dibaca = true;
    }
    SK.simpan(d);
    return { ok: true };
  }

  function pasarAi(d, rng, n = 2) {
    const klubs = SK.semuaKlubIds().filter((k) => k !== d.klub_id);
    if (klubs.length < 2) return;
    const pakai = new Set();
    for (const k of klubs) for (const q of _roster(d, k)) pakai.add(q.nama);
    const kabar = [];
    for (let t = 0; t < n; t++) {
      const [a, b] = rng.sample(klubs, 2);
      if (_roster(d, a).length <= MIN_KLUB || Math.abs(_kekuatanKlub(a, d) - _kekuatanKlub(b, d)) > 7) continue;
      const ros = _roster(d, a).filter((q) => q.nama !== ((d.pemain && d.pemain[0] && d.pemain[0].nama) || ""));
      if (!ros.length) continue;
      const topHalf = ros.slice().sort((x, y) => (y.ea || _ovr(y)) - (x.ea || _ovr(x))).slice(0, Math.max(6, Math.floor(ros.length / 2)));
      const pilih = rng.choice(topHalf);
      const pos = pilih.pos, ovr = pilih.ea || _ovr(pilih);
      _ubahKlub(d, a, (r) => {
        const filtered = r.filter((q) => q.nama !== pilih.nama);
        r.length = 0;
        r.push(...filtered, _pengganti(pilih.pos, ovr, rng, pakai));
      });
      _ubahKlub(d, b, (r) => {
        const cp = JSON.parse(JSON.stringify(pilih));
        r.push(cp);
        if (r.length > MAKS_KLUB) {
          const weakest = r.filter((q) => q !== cp).reduce((mn, q) => ((q.ea || _ovr(q)) < (mn.ea || _ovr(mn)) ? q : mn));
          const wi = r.indexOf(weakest);
          if (wi >= 0) r.splice(wi, 1);
        }
      });
      if (ovr >= 84) {
        kabar.push(`${pilih.nama} (${pos}, OVR ${ovr}) pindah dari ${SK.duniaKlub(a).nama} ke ${SK.duniaKlub(b).nama}.`);
      }
    }
    if (kabar.length) {
      _pesan(d, "LAPORAN SCOUTING", "Kabar Bursa Transfer Eropa", "Indra Sjafri (Kepala Pemandu Bakat)", kabar.join(" "));
    }
  }

  function setelahLaga(m, hasil, rng = null, autoLatihOpts = null, opts = null) {
    rng = rng || new SeededRNG();
    const d = muat();
    if (!d) return;
    const isCup = !!((opts && opts.isCup) || (m && m.is_cup));
    const [h, a] = m.skor;
    const res = h > a ? "menang" : h < a ? "kalah" : "seri";
    const stadLv = (d.fasilitas && d.fasilitas.stadion) || 1;
    const stadMult = 1 + (stadLv - 1) * 0.2;
    const pemasukan = Math.round((({ menang: 1_200_000, seri: 700_000, kalah: 450_000 }[res]) + h * 50_000) * stadMult);
    const totalGaji = isCup ? 0 : (d.pemain || []).reduce((s, r) => s + gajiMingguan(_ovr(r)), 0);
    const bersih = pemasukan - totalGaji;
    d.kas += bersih;
    _catatUang(d, `Tiket & Sponsor${isCup ? " (Piala)" : ""} (${m.tim[0].nama} ${h}-${a} ${m.tim[1].nama})`, pemasukan, "masuk");
    if (!isCup) _catatUang(d, `Gaji Mingguan Skuad (${(d.pemain || []).length} pemain)`, -totalGaji, "keluar");
    // Protes pemain yang sering dicadangkan
    const protesList = (d.pemain || []).filter((r) => !r._protes && (r.cadangan_berturut || 0) >= 3 && (r.moral ?? 75) <= 55 && r.cedera === 0);
    if (protesList.length) {
      const pr = protesList[0];
      pr._protes = true;
      _pesan(d, "PERSIAPAN LAGA", `Pemain Kecewa: ${pr.nama}`, "Eko Purdjianto (Asisten Pelatih)",
        `${pr.nama} mulai kecewa karena ${pr.cadangan_berturut} laga berturut-turut hanya duduk di bangku cadangan (moral ${pr.moral}%). Pertimbangkan untuk memberi menit bermain atau rotasi.`);
    }
    const t = hasil.terbaik;
    const terbaik = t ? ` Pemain terbaik: ${t.nama} (skor kontribusi ${t.kon}).` : "";
    const pencetak = m.tim[0].main.concat(m.tim[0].diganti, m.tim[0].keluar).filter((p) => p.gol > 0).sort((x, y) => y.gol - x.gol);
    const cet = pencetak.length ? " Gol: " + pencetak.map((p) => p.nama + (p.gol > 1 ? ` ×${p.gol}` : "")).join(", ") + "." : "";
    const st = m.stat;
    _pesan(d, "LAPORAN LAGA", `${m.tim[0].nama} ${h}-${a} ${m.tim[1].nama}`, "Eko Purdjianto (Asisten Pelatih)",
      `Coach, kita ${res} ${h}-${a} atas ${m.tim[1].nama}. Tembakan ${st[0].tembakan}-${st[1].tembakan}, penguasaan bola ${Math.round(st[0].kuasa)}%-${Math.round(st[1].kuasa)}%.${cet}${terbaik}`);
    if (hasil.cedera && hasil.cedera.length) {
      const c = hasil.cedera.map((x) => `${x.nama} (${x.sisa} laga)`).join(", ");
      _pesan(d, "MEDIS & KEBUGARAN", "Laporan Cedera Pascalaga", "dr. Alfan Nur (Kepala Tim Medis)",
        `Pemain cedera: ${c}. Mereka tidak bisa dipilih sampai pulih; susunan otomatis akan menggantinya.`);
    }
    if (hasil.sembuh && hasil.sembuh.length) {
      _pesan(d, "MEDIS & KEBUGARAN", "Pemain Kembali Bugar", "dr. Alfan Nur (Kepala Tim Medis)",
        "Sudah pulih dari cedera: " + hasil.sembuh.join(", ") + ".");
    }
    const lelah = d.pemain.filter((r) => r.cedera === 0 && r.kondisi < 60).map((r) => r.nama);
    const kondisi = Math.round(d.pemain.reduce((s, r) => s + r.kondisi, 0) / Math.max(1, d.pemain.length));
    _pesan(d, "MANAJEMEN & KEUANGAN", isCup ? "Pendapatan Laga Piala & Kas" : "Pendapatan Laga, Gaji & Posisi Kas", "Dewan Direksi Klub",
      (isCup
        ? `Tiket & sponsor laga Piala (Stadion Lv ${stadLv}): +${euro(pemasukan)}. Gaji mingguan tidak dipotong di tengah pekan.`
        : `Tiket & sponsor (Stadion Lv ${stadLv}): +${euro(pemasukan)}. Potongan gaji mingguan: -${euro(totalGaji)} (bersih ${bersih >= 0 ? "+" : ""}${euro(bersih)}).`)
      + ` Kas saat ini ${euro(d.kas)}.`
      + (d.kas < 0 ? " Peringatan: kas klub minus! Jual pemain atau hemat pengeluaran." : res === "menang" ? " Direksi puas dengan hasil ini." : res === "kalah" ? " Direksi berharap hasil lebih baik di laga berikutnya." : ""));
    _pesan(d, "PERSIAPAN LAGA", "Kondisi Skuad Menjelang Laga Berikutnya", "Eko Purdjianto (Asisten Pelatih)",
      `Rata-rata kebugaran skuad ${kondisi}%.` + (lelah.length ? ` Perlu istirahat: ${lelah.slice(0, 5).join(", ")}.` : " Tidak ada pemain yang terlalu lelah."));
    if (hasil.skill_naik && hasil.skill_naik.length) {
      _pesan(d, "MANAJEMEN & KEUANGAN", "Skill Naik Bintang", "Staf Kepelatihan",
        "Berkat jam terbang di laga ini: " + hasil.skill_naik.map((x) => `${x.nama} — ${x.skill} ★${x.bintang}`).join(", ") + ".");
    }
    if (SK.semuaKlubIds().length && rng.random() < 0.6) {
      pasarAi(d, rng, rng.choice([1, 2, 3]));
    }
    pasarBaru(d, rng);
    const p0 = d.pasar && d.pasar[0];
    if (p0) {
      _pesan(d, "LAPORAN SCOUTING", "Daftar Pemantauan Diperbarui", "Indra Sjafri (Kepala Pemandu Bakat)",
        `Ada 12 target baru di Bursa Transfer. Sorotan: ${p0.pemain.nama} (${p0.pemain.pos}, ${(NEGARA[p0.pemain.negara] || ["Dunia"])[0]}, OVR ${p0.ovr}, nilai ${euro(p0.nilai)}).`);
    }
    SK.simpan(d);

    // Latihan Otomatis Pascalaga (jika diaktifkan manajer)
    if (autoLatihOpts && autoLatihOpts.aktif) {
      try {
        const resLat = SK.latihSemuaOtomatis({
          fokus: autoLatihOpts.fokus || "posisi",
          simpanKasMin: autoLatihOpts.simpanKasMin || 1_000_000,
        });
        if (resLat.dilatih > 0) {
          const d2 = SK.muat();
          const naikTxt = resLat.naik.length
            ? " Naik bintang: " + resLat.naik.map((x) => `${x.nama} (${x.skill} ★${x.bintang})`).join(", ") + "."
            : "";
          _pesan(d2, "MANAJEMEN & KEUANGAN", "Laporan Latihan Otomatis Pascalaga", "Staf Kepelatihan",
            `Sebanyak ${resLat.dilatih} pemain telah menjalani sesi latihan otomatis dengan total biaya ${euro(resLat.totalBiaya)}.${naikTxt}`);
          SK.simpan(d2);
          hasil.auto_latih = resLat;
        }
      } catch (e) { /* abaikan */ }
    }
  }

  function cari(b) {
    const d = muat();
    const f = {};
    for (const k of ["pos", "liga", "min", "q"]) {
      if (b && b[k]) f[k] = b[k];
    }
    pasarBaru(d, null, Object.keys(f).length ? f : null);
    SK.simpan(d);
    return pasarJson();
  }

  const api = {
    KAS_AWAL,
    MAKS_SKUAD,
    MIN_SKUAD,
    NEGARA,
    LIGA_NAMA,
    nilaiPasar,
    gajiMingguan,
    euro,
    pastikan,
    muat,
    pasarBaru,
    pasarJson,
    tawar,
    tawaranJual,
    jual,
    inboxJson,
    baca,
    setelahLaga,
    pasarAi,
    cari,
    _pesan,
    jendelaTerbuka,
    pinjam,
    tebusPinjaman,
    perpanjangKontrak,
    akademiJson,
    promosiAkademi,
    keuanganJson,
    hadiahKompetisi,
    fasilitasJson,
    upgradeFasilitas,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.FM_EKONOMI = api;
})(typeof window !== "undefined" ? window : globalThis);
