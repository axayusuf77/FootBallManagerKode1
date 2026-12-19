/* Mesin simulasi pertandingan Football Manager (100% JavaScript — menggantikan match_sim.py).
   Berjalan di Browser, Capacitor Android WebView, dan Node.js. */
(function (root) {
  "use strict";

  const PRNG = (typeof require === "function" && typeof module !== "undefined" && module.exports)
    ? require("./prng.js")
    : root.FM_PRNG;
  const SeededRNG = PRNG.SeededRNG;

  const STAT = [
    "kecepatan", "stamina", "kekuatan", "lompatan",
    "dribel", "umpan", "tendangan", "kontrol_bola", "sundulan", "bertahan",
    "visi", "penempatan", "ketenangan", "refleks", "penjaga_gawang",
  ];

  const AMBANG_BINTANG = [60, 70, 78, 86, 92];

  const CFG = {
    bonus_kandang: 0.03,
    peluang_cedera: 0.00012,
    tembakan_blok: 0.36,
    tembakan_tepat_sisa: 0.41,
    peluang_pelanggaran: 0.30,
    peluang_kuning: 0.14,
    peluang_merah_langsung: 0.002,
    peluang_sudut: 0.24,
    peluang_sundul: 0.18,
    peluang_anulir: 0.18,
    peluang_direbut: 0.10,
    gol_sundul: 0.08,
    peluang_lemparan: 0.28,
    zona_tbebas: 0.6,
    peluang_tbebas: 0.6,
    zona_penalti: 0.88,
    peluang_penalti: 0.45,
    eksp_rasio: 3.0,
    kompres_rasio: 0.5,
    peluang_dasar: 0.32,
    gol_kotak: 0.19,
    gol_jauh: 0.04,
    gol_tbebas: 0.04,
    penalti_dasar: 0.55,
    capek_min: 0.70,
    drain_dasar: 0.55,
    ganti_mulai: 55,
    ganti_batas_stamina: 70,
    ganti_maks: 5,
    bangku_maks: 10,
    zona_aktif: true,
    umpan_min: 1,
    umpan_maks: 7,
    kuasa_lengket: 0.5,
    zona_maju: 0.05,
    zona_kuat: 0.25,
    zona_acak: 0.11,
    zona_min: 0.15,
    zona_gain: 2.4,
  };

  const MENTALITAS = {
    bertahan: { att: 0.95, def: 1.05, drain: 0.90 },
    seimbang: { att: 1.00, def: 1.00, drain: 1.00 },
    menyerang: { att: 1.05, def: 0.95, drain: 1.15 },
  };

  const FOKUS_SERANG = {
    seimbang: { label: "Seimbang", wing: 1.0, mid: 1.0, cross: 1.0, box: 1.0 },
    sayap: { label: "Lewat Kedua Sayap", wing: 1.35, mid: 0.85, cross: 1.45, box: 1.0 },
    sayap_kiri: { label: "Fokus Sayap Kiri", wing: 1.35, mid: 0.85, cross: 1.35, box: 1.0 },
    sayap_kanan: { label: "Fokus Sayap Kanan", wing: 1.35, mid: 0.85, cross: 1.35, box: 1.0 },
    tengah: { label: "Tembus Tengah", wing: 0.8, mid: 1.35, cross: 0.72, box: 1.22 },
  };

  const GAYA_UMPAN = {
    campuran: { label: "Campuran", npas: 0, acc: 0, zona: 0, drain: 1.0 },
    pendek: { label: "Umpan Pendek", npas: 1.3, acc: 0.045, zona: -0.005, drain: 0.95 },
    langsung: { label: "Bola Langsung", npas: -1.1, acc: -0.02, zona: 0.015, drain: 1.04 },
    bola_panjang: { label: "Umpan Panjang", npas: -1.5, acc: -0.04, zona: 0.022, drain: 1.02 },
  };

  const PRESSING_CFG = {
    rendah: { label: "Blok Rendah", def: 0.97, press: 0.75, foul: 0.85, drain: 0.88 },
    sedang: { label: "Seimbang", def: 1.0, press: 1.0, foul: 1.0, drain: 1.0 },
    tinggi: { label: "Pressing Ketat", def: 1.04, press: 1.38, foul: 1.22, drain: 1.14 },
  };

  const BOBOT_TEMBAK = {
    GK: 0, CB: 0.25, LB: 0.3, RB: 0.3, LWB: 0.6, RWB: 0.6,
    CDM: 0.8, CM: 2, CAM: 5, LM: 4, RM: 4,
    LW: 6, RW: 6, CF: 8, "False Nine": 5, ST: 10,
  };

  const DEKAT = [["LB", "LWB"], ["RB", "RWB"], ["LW", "LM"], ["RW", "RM"], ["ST", "CF"], ["CM", "CDM"], ["CM", "CAM"], ["CAM", "CF"]];
  const SEDANG = [["LM", "LB"], ["RM", "RB"], ["CM", "LM"], ["CM", "RM"], ["CB", "CDM"], ["CAM", "LW"], ["CAM", "RW"]];
  const FALSE_NINE = { CF: 75, CAM: 62, ST: 62, CM: 45, LW: 45, RW: 45 };

  const PT_DASAR = 0.30;
  const TRIG = {
    dribel_lincah: "{p} melewati lawan dengan gocekan lincah!",
    playmaker: "{p} mengatur serangan, rekan-rekannya mendapat ruang!",
    incisive_pass: "{p} melepas umpan terobosan yang membelah pertahanan!",
    pinged_pass: "{p} melepas umpan keras mendatar, serangan melaju cepat!",
    long_ball_pass: "{p} melambungkan bola panjang langsung ke depan!",
    whipped_pass: "{p} melepas umpan silang melengkung ke kotak penalti!",
    tiki_taka: "{p} memulai rangkaian umpan pendek beruntun!",
    inventive: "{p} menemukan celah lewat umpan tak terduga!",
    first_touch: "Sentuhan pertama {p} sempurna, lolos dari tekanan!",
    technical: "{p} mengolah bola dengan teknik tinggi!",
    trickster: "{p} mengelabui bek dengan gocekan trik!",
    rapid: "{p} melesat membawa bola dengan kecepatan tinggi!",
    quick_step: "{p} berakselerasi mendadak, keluar dari tekanan!",
    gamechanger: "{p} mengubah jalannya laga!",
    intercept: "{p} membaca arah umpan dan memotongnya!",
    anticipate: "{p} mengantisipasi serangan sebelum berbahaya!",
    jockey: "{p} menahan penyerang tetap di depannya!",
    press_proven: "{p} tetap tenang di bawah tekanan dan menutup ruang!",
    block: "{p} menutup jalur tembak dan memblok bola!",
    slide_tackle: "{p} menekel meluncur dan merebut bola!",
    bruiser: "{p} tak bisa dijatuhkan, bola tetap di kakinya!",
    enforcer: "{p} menahan bola dengan fisik di bawah tekanan!",
    aerial_fortress: "{p} menguasai bola udara!",
    stamina_super: "{p} menyalakan Stamina Super! Aura kuning aktif, tenaganya bangkit!",
    relentless: "{p} berlari tanpa kenal lelah meski tenaga mulai tipis!",
    finesse_shot: "{p} melepas tembakan melengkung ke sudut gawang!",
    power_shot: "{p} melepas tembakan keras sekuat tenaga!",
    low_driven_shot: "{p} melepas tembakan mendatar yang licin!",
    chip_shot: "{p} menyendok bola dengan halus!",
    acrobatic: "{p} mencoba tendangan akrobatik!",
    precision_header: "{p} menyundul bola dengan terarah!",
    long_shoot: "{p} melepas Long Shoot dari jauh!",
    free_kick: "{p} mengambil tendangan bebas sebagai spesialis!",
    penalti_taker: "{p} maju sebagai eksekutor penalti!",
    dead_ball: "{p} mengeksekusi bola mati dengan tajam!",
    far_reach: "{p} menjangkau bola dengan tangan terentang!",
    deflector: "{p} menepis bola jauh dari gawang!",
    cross_claimer: "{p} keluar menangkap umpan silang!",
    far_throw: "{p} melempar bola jauh, serangan balik dimulai!",
    footwork: "{p} mengalirkan bola dari belakang dengan kaki yang rapi!",
  };

  const DEPAN = [
    "Budi", "Rizky", "Agus", "Dimas", "Fajar", "Bayu", "Eko", "Andi", "Hendra", "Yoga",
    "Rendy", "Arif", "Galih", "Joko", "Wahyu", "Doni", "Reza", "Tegar", "Ilham", "Bagas",
  ];
  const BELAKANG = [
    "Santoso", "Pratama", "Wijaya", "Saputra", "Hidayat", "Kurniawan", "Setiawan",
    "Nugroho", "Permana", "Ramadhan", "Susanto", "Firmansyah", "Lestari", "Maulana",
  ];
  const BANGKU = ["GK", "CB", "LB", "CM", "CAM", "LW", "ST"];

  const POOLS = {
    EN: [["Harry", "Jack", "Oliver", "George", "Tom", "Callum", "Jordan", "Ben", "Declan", "Mason", "Reece", "Kyle", "Ollie", "Jamie", "Luke", "Conor", "Ryan", "Aaron", "Sam", "Josh"],
      ["Smith", "Walker", "Taylor", "Wilson", "Bennett", "Hughes", "Cooper", "Harris", "Clarke", "Turner", "Mitchell", "Foster", "Ward", "Palmer", "Barnes", "Gibson", "Fisher", "Hayes", "Knight", "Webb"],
      ["EN", "EN", "EN", "EN", "ES", "FR", "BR", "NG", "SN", "ES"]],
    ES: [["Alejandro", "Pablo", "Sergio", "Álvaro", "Adrián", "Iker", "Raúl", "Diego", "Marcos", "Dani", "Unai", "Mario", "Hugo", "Rubén", "Jorge", "Iván", "Aitor", "Borja", "Nacho", "Carlos"],
      ["García", "Martínez", "López", "Sánchez", "Pérez", "Gómez", "Ruiz", "Díaz", "Moreno", "Muñoz", "Álvarez", "Romero", "Navarro", "Torres", "Domínguez", "Vega", "Castro", "Ortega", "Rubio", "Molina"],
      ["ES", "ES", "ES", "ES", "AR", "BR", "FR", "AR", "NG", "SN"]],
    IT: [["Marco", "Luca", "Matteo", "Andrea", "Federico", "Davide", "Simone", "Alessandro", "Lorenzo", "Giacomo", "Nicolò", "Riccardo", "Stefano", "Fabio", "Daniele", "Gabriele", "Emanuele", "Tommaso", "Pietro", "Mattia"],
      ["Rossi", "Russo", "Ferrari", "Esposito", "Bianchi", "Romano", "Colombo", "Ricci", "Marino", "Greco", "Bruno", "Gallo", "Conti", "De Luca", "Costa", "Giordano", "Mancini", "Rizzo", "Lombardi", "Moretti"],
      ["IT", "IT", "IT", "IT", "AR", "BR", "FR", "NG", "DE", "ES"]],
    DE: [["Lukas", "Jonas", "Felix", "Leon", "Maximilian", "Tim", "Niklas", "Jan", "Florian", "Moritz", "Fabian", "Kevin", "Dominik", "Sebastian", "Philipp", "Julian", "Marvin", "Tobias", "Patrick", "Robin"],
      ["Müller", "Schmidt", "Schneider", "Fischer", "Weber", "Meyer", "Wagner", "Becker", "Hoffmann", "Schulz", "Koch", "Richter", "Klein", "Wolf", "Neumann", "Schwarz", "Zimmermann", "Braun", "Krüger", "Hartmann"],
      ["DE", "DE", "DE", "DE", "NL", "FR", "BR", "NG", "NL", "NL"]],
    FR: [["Lucas", "Hugo", "Théo", "Mathis", "Enzo", "Nathan", "Maxime", "Antoine", "Kylian", "Rayan", "Yanis", "Baptiste", "Clément", "Romain", "Florian", "Thomas", "Alexis", "Corentin", "Dylan", "Jules"],
      ["Martin", "Bernard", "Dubois", "Thomas", "Robert", "Richard", "Petit", "Durand", "Leroy", "Moreau", "Simon", "Laurent", "Lefebvre", "Michel", "Garcia", "David", "Bertrand", "Roux", "Vincent", "Fournier"],
      ["FR", "FR", "FR", "FR", "SN", "SN", "NG", "GH", "BR"]],
  };

  // Data JSON dimuat lewat initData()
  const STORE = {
    POSISI: {},
    FORMASI: {},
    SKILL: {},
    PERAN: { posisi: {}, peran: {} },
    POOL_AKTIF: null,
  };

  function initData({ posisi, formasi, skill, peran }) {
    if (posisi) STORE.POSISI = posisi;
    if (formasi) STORE.FORMASI = formasi;
    if (skill) {
      STORE.SKILL = {};
      const list = Array.isArray(skill) ? skill : Object.values(skill);
      for (const s of list) STORE.SKILL[s.id] = s;
    }
    if (peran) STORE.PERAN = peran;
  }

  function akrabAwal(utama, lain) {
    if (utama === lain) return 100;
    if ((utama === "GK") !== (lain === "GK")) return 0;
    if (utama === "False Nine") return FALSE_NINE[lain] ?? 30;
    if (lain === "False Nine") return FALSE_NINE[utama] ?? 30;
    const matchPair = (arr) => arr.some(([a, b]) => (a === utama && b === lain) || (a === lain && b === utama));
    if (matchPair(DEKAT)) return 70;
    if (matchPair(SEDANG)) return 50;
    return 30;
  }

  /** Pilih peran terbaik otomatis berdasarkan atribut & skill pemain untuk slot tertentu (bukan sekadar bawaan posisi). */
  function autoPeranPemain(p, slot) {
    slot = slot || p.slot || p.pos;
    const st = p.stat || {};
    const sk = p.skill || {};
    const s = (k) => Number(st[k] || 50);
    const has = (...ids) => ids.reduce((acc, id) => acc + (Number(sk[id] || 0) > 0 ? 1 : 0), 0);
    const roles = STORE.PERAN.peran || {};
    const cocok = (k) => roles[k] && Array.isArray(roles[k].untuk) && roles[k].untuk.includes(slot);
    const pickBest = (scores) => {
      let best = null, bs = -1e9;
      for (const [k, v] of Object.entries(scores)) {
        if (!cocok(k)) continue;
        if (v > bs) { bs = v; best = k; }
      }
      return best || (STORE.PERAN.posisi[slot] && STORE.PERAN.posisi[slot].peran) || null;
    };

    if (slot === "GK") {
      return pickBest({
        kiper_bek: s("umpan") * 0.6 + s("ketenangan") * 0.4 + has("footwork") * 14,
        kiper_sayap: s("visi") * 0.5 + s("umpan") * 0.4 + has("far_throw") * 12,
        kiper_jauh: s("tendangan") * 0.6 + s("kekuatan") * 0.4 + has("far_throw") * 14,
      });
    }
    if (slot === "CB") {
      return pickBest({
        bek_tetap: s("bertahan") * 0.55 + s("kekuatan") * 0.35 + s("penempatan") * 0.2 - s("dribel") * 0.12 + has("block") * 10,
        bek_pengumpan: s("umpan") * 0.45 + s("visi") * 0.35 + s("kontrol_bola") * 0.3 + has("long_ball_pass", "pinged_pass") * 12,
        bek_pengawal: s("bertahan") * 0.45 + s("kecepatan") * 0.3 + s("stamina") * 0.25 + has("jockey", "anticipate", "slide_tackle") * 10,
        bek_libero: s("dribel") * 0.35 + s("umpan") * 0.3 + s("kecepatan") * 0.25 + s("tendangan") * 0.25 - 4,
      });
    }
    if (["LB", "RB", "LWB", "RWB"].includes(slot)) {
      const isWb = slot === "LWB" || slot === "RWB";
      return pickBest({
        bek_jaga: s("bertahan") * 0.5 + s("kekuatan") * 0.3 + s("penempatan") * 0.2 + has("jockey", "block", "intercept") * 10 - (isWb ? 12 : 0),
        bek_naik: s("kecepatan") * 0.38 + s("umpan") * 0.32 + s("stamina") * 0.25 + s("dribel") * 0.15 + has("whipped_pass", "rapid") * 10,
        wingback_serang: s("kecepatan") * 0.35 + s("dribel") * 0.3 + s("tendangan") * 0.25 + s("umpan") * 0.2 + (isWb ? 10 : -5),
        bek_menyempit: s("visi") * 0.4 + s("umpan") * 0.35 + s("kontrol_bola") * 0.3 + has("press_proven", "tiki_taka") * 10,
      });
    }
    if (slot === "CDM") {
      return pickBest({
        jangkar: s("bertahan") * 0.45 + s("penempatan") * 0.3 + s("ketenangan") * 0.25 + has("anticipate") * 10,
        perebut_bola: s("bertahan") * 0.4 + s("stamina") * 0.3 + s("kekuatan") * 0.3 + has("slide_tackle", "intercept", "bruiser") * 12,
        regista: s("visi") * 0.45 + s("umpan") * 0.4 + s("kontrol_bola") * 0.25 + has("playmaker", "incisive_pass", "long_ball_pass") * 14,
        box_to_box: s("stamina") * 0.4 + s("tendangan") * 0.25 + s("dribel") * 0.25 + s("bertahan") * 0.2 + has("relentless") * 10,
      });
    }
    if (slot === "CM") {
      return pickBest({
        box_to_box: s("stamina") * 0.35 + s("bertahan") * 0.25 + s("tendangan") * 0.2 + s("umpan") * 0.2 + has("relentless", "stamina_super") * 12,
        regista: s("visi") * 0.42 + s("umpan") * 0.38 + s("kontrol_bola") * 0.2 + has("playmaker", "incisive_pass", "tiki_taka") * 12,
        perebut_bola: s("bertahan") * 0.45 + s("kekuatan") * 0.3 + s("stamina") * 0.25 + has("intercept", "slide_tackle") * 12,
        penyusup_kotak: s("tendangan") * 0.45 + s("penempatan") * 0.35 + s("dribel") * 0.2 + has("finesse_shot", "power_shot", "low_driven_shot") * 12,
      });
    }
    if (slot === "CAM") {
      return pickBest({
        regista: s("visi") * 0.45 + s("umpan") * 0.35 + s("kontrol_bola") * 0.2 + has("playmaker", "incisive_pass", "inventive") * 12,
        penyusup_kotak: s("tendangan") * 0.42 + s("penempatan") * 0.35 + s("dribel") * 0.25 + has("finesse_shot", "low_driven_shot", "gamechanger") * 12,
        box_to_box: s("stamina") * 0.4 + s("bertahan") * 0.35 + s("kekuatan") * 0.25 + has("relentless") * 10,
      });
    }
    if (["LW", "RW", "LM", "RM"].includes(slot)) {
      return pickBest({
        sayap_dalam: s("tendangan") * 0.42 + s("dribel") * 0.35 + s("penempatan") * 0.25 + has("finesse_shot", "low_driven_shot", "trickster") * 12,
        sayap_lebar: s("umpan") * 0.42 + s("kecepatan") * 0.35 + s("visi") * 0.2 + has("whipped_pass", "rapid") * 12,
        sayap_pekerja: s("bertahan") * 0.45 + s("stamina") * 0.35 + s("kekuatan") * 0.2 + has("relentless", "press_proven") * 12,
      });
    }
    if (["ST", "CF", "False Nine"].includes(slot)) {
      return pickBest({
        pemburu_gol: s("tendangan") * 0.42 + s("penempatan") * 0.35 + s("kecepatan") * 0.25 + has("low_driven_shot", "finesse_shot", "power_shot") * 10,
        target_man: s("kekuatan") * 0.42 + s("sundulan") * 0.38 + s("lompatan") * 0.2 - s("kecepatan") * 0.1 + has("aerial_fortress", "enforcer", "precision_header") * 12,
        penyerang_turun: s("visi") * 0.38 + s("umpan") * 0.35 + s("dribel") * 0.27 + (slot === "False Nine" ? 18 : 0) + has("playmaker", "inventive", "first_touch") * 12,
        penyerang_pressing: s("stamina") * 0.4 + s("bertahan") * 0.35 + s("kecepatan") * 0.2 + has("relentless", "press_proven") * 12,
      });
    }
    return (STORE.PERAN.posisi[slot] && STORE.PERAN.posisi[slot].peran) || null;
  }

  class Pemain {
    constructor(nama, umur, pos, stat, skill = {}, akrab = null) {
      this.nama = nama;
      this.umur = umur;
      this.pos = pos;
      this.stat = { ...stat };
      this.skill = { ...skill };
      this.akrab = akrab ? { ...akrab } : { [pos]: 100 };
      this.stamina = 100.0;
      this.slot = pos;
      this.gol = 0;
      this.blok = 0;
      this.save = 0;
      this.assist = 0;
      this.kuning = 0;
      this.tembak = 0;
      this.tepat = 0;
      this.menit = 0;
      this.cedera = false;
      this.cedera_sisa = 0;
      this.badan = null;
      this.peran = null;
      this.peran_auto = null;
      this.instruksi = { tembak_mode: "normal", gerak_mode: "normal", target_utama: false };
      this.pakai = {};
      this.negara = "ID";
      this._secondWindUsed = false;
      this._akt = {};
    }

    akrabDi(pos) {
      if (this.akrab[pos] !== undefined) return this.akrab[pos];
      return akrabAwal(this.pos, pos);
    }

    rating(pos = null) {
      pos = pos || this.slot;
      const bobot = (STORE.POSISI[pos] && STORE.POSISI[pos].bobot) || {};
      let dasar = 0;
      for (const [k, w] of Object.entries(bobot)) {
        dasar += (this.stat[k] || 0) * (w / 100);
      }
      return dasar - 0.15 * (100 - this.akrabDi(pos));
    }

    /** Pasif Kondisi: Stamina Super (<= 45%) & Relentless (<= 55%) menahan penurunan rating saat lelah. */
    staminaSuperAktif() {
      return this.levelSkill("stamina_super") > 0 && this.stamina <= 45;
    }

    relentlessAktif() {
      return this.levelSkill("relentless") > 0 && this.stamina <= 55;
    }

    faktorCapek() {
      let base = CFG.capek_min + (1 - CFG.capek_min) * (this.stamina / 100);
      if (this.staminaSuperAktif()) {
        const lv = this.levelSkill("stamina_super");
        const resist = 0.45 + 0.08 * lv;
        base = base + (1 - base) * Math.min(0.85, resist);
      } else if (this.relentlessAktif()) {
        const lv = this.levelSkill("relentless");
        base = base + (1 - base) * Math.min(0.6, 0.28 + 0.05 * lv);
      }
      return base;
    }

    batasSkill(sid) {
      const sd = STORE.SKILL[sid];
      if (!sd) return 1;
      const acuan = sd.stat_acuan || [];
      if (!acuan.length) return 1;
      const nilai = acuan.reduce((sum, k) => sum + (this.stat[k] || 0), 0) / acuan.length;
      const count = AMBANG_BINTANG.reduce((acc, t) => acc + (nilai >= t ? 1 : 0), 0);
      return Math.max(1, count);
    }

    levelSkill(sid) {
      const lv = this.skill[sid] || 0;
      if (!lv) return 0;
      return Math.min(lv, this.batasSkill(sid));
    }

    efek(sid) {
      const lv = this.levelSkill(sid);
      return lv ? STORE.SKILL[sid].efek[lv - 1] : null;
    }

    skillHook(hook) {
      const out = [];
      for (const sid of Object.keys(this.skill)) {
        const sd = STORE.SKILL[sid];
        if (sd && sd.hook === hook) {
          const e = this.efek(sid);
          if (e !== null && e !== undefined) out.push([sid, e]);
        }
      }
      return out;
    }
  }

  class Tim {
    constructor(nama, formasi, pemain, bangku, mentalitas = "seimbang") {
      const slot = STORE.FORMASI[formasi];
      if (!slot || pemain.length !== 11 || slot.filter((s) => s === "GK").length !== 1) {
        throw new Error("Formasi harus 11 posisi dengan tepat 1 GK");
      }
      this.nama = nama;
      this.formasi = formasi;
      this.mentalitas = mentalitas;
      this.tempo = 3;
      this.garis = 3;
      this.fokus_serang = "seimbang";
      this.gaya_umpan = "campuran";
      this.pressing = "sedang";
      this.target_pemain = "";
      this.eksekutor = { penalti: "", bebas: "", sudut: "" };
      this.team_talk = null;
      this.kemistri_xi = 60;
      this.main = listCopy(pemain);
      this.bangku = listCopy(bangku).slice(0, CFG.bangku_maks);
      this.ganti = 0;
      this.keluar = [];
      this.diganti = [];
      for (let k = 0; k < this.main.length; k++) {
        const s = slot[k];
        const p = this.main[k];
        p.slot = s;
        p.badan = k;
        p.peran_auto = autoPeranPemain(p, s);
      }
    }

    kekuatan(lini) {
      const ps = this.main.filter((p) => (STORE.POSISI[p.slot] || {}).lini === lini);
      if (!ps.length) return 1.0;
      const rata = ps.reduce((sum, p) => sum + p.rating() * p.faktorCapek(), 0) / ps.length;
      const mCfg = MENTALITAS[this.mentalitas] || MENTALITAS.seimbang;
      let mult = mCfg[lini] ?? 1.0;
      if (lini === "def") {
        const pr = PRESSING_CFG[this.pressing] || PRESSING_CFG.sedang;
        mult *= pr.def;
      }
      if (this.team_talk) {
        if (lini === "att") mult *= this.team_talk.boost || 1.0;
        else if (lini === "def") mult *= this.team_talk.def || 1.0;
        else mult *= ((this.team_talk.boost || 1.0) + (this.team_talk.def || 1.0)) / 2;
      }
      const chem = this.kemistri_xi != null ? this.kemistri_xi : 60;
      mult *= 0.98 + (Math.max(0, Math.min(100, chem)) / 100) * 0.06;
      return rata * mult * (this.main.length / 11);
    }

    gantiPemain(keluar, masuk) {
      masuk.slot = keluar.slot;
      masuk.peran = null;
      masuk.peran_auto = autoPeranPemain(masuk, keluar.slot);
      masuk.badan = keluar.badan;
      const idx = this.main.indexOf(keluar);
      if (idx >= 0) this.main[idx] = masuk;
      const bi = this.bangku.indexOf(masuk);
      if (bi >= 0) this.bangku.splice(bi, 1);
      this.diganti.push(keluar);
      this.ganti += 1;
    }
  }

  function listCopy(arr) {
    return Array.isArray(arr) ? arr.slice() : [];
  }

  class Pertandingan {
    constructor(tuan, tamu, rng = null) {
      this.tim = [tuan, tamu];
      this.rng = rng || new SeededRNG();
      this.skor = [0, 0];
      this.stat = [
        { kuasa: 0, tembakan: 0, tepat: 0, pelanggaran: 0, kuning: 0, merah: 0, sudut: 0, lemparan: 0, umpan: 0, umpan_ok: 0 },
        { kuasa: 0, tembakan: 0, tepat: 0, pelanggaran: 0, kuning: 0, merah: 0, sudut: 0, lemparan: 0, umpan: 0, umpan_ok: 0 },
      ];
      this.log = [];
      this.menit = 0;
      this.auto_ganti = [true, true];
      this.zona = 0.45;
      this.pemegang = null;
      this._cache_aktif = {};
      this._sk_menit = [-9, -9];
      this._sk_tampil = {};
      this.kandang = 1;
      this._trig_serang = [];
      this._trig_bertahan = [];
      this._sk_tembak = [];
      this._sk_gk = [];
      this.disimpan = false;
    }

    _kumpul(i, hook, gk = false) {
      const out = [];
      for (const p of this.tim[i].main) {
        if ((p.slot === "GK") !== gk) continue;
        for (const [sid, e] of p.skillHook(hook)) {
          out.push([p, sid, e]);
        }
      }
      return out;
    }

    static _jenuh(x, batas, k) {
      return batas * (1 - Math.exp(-x / k));
    }

    /* Kotak penalti (Law 1): 16,5 m dari garis gawang, 40,32 m lebar di lapangan 105 x 68 m.
       x = kedalaman ternormalisasi menuju gawang lawan, y = posisi lebar ternormalisasi. */
    static dalamKotakPenalti(x, y) {
      const minX = 1 - 16.5 / 105;
      const halfW = 40.32 / 2 / 68;
      return x >= minX && x <= 1 && Math.abs(y - 0.5) <= halfW;
    }

    static _pakai(p, sid, n = 1) {
      p.pakai[sid] = (p.pakai[sid] || 0) + n;
    }

    catat(jenis, i, teks, pemain = null) {
      const e = {
        menit: this.menit,
        jenis,
        ti: i,
        tim: this.tim[i].nama,
        pemain: pemain ? pemain.nama : null,
        teks,
      };
      this.log.push(e);
      return e;
    }

    pt(p, sid) {
      const base = PT_DASAR + 0.05 * (p.levelSkill(sid) - 1);
      const last = (p._akt && p._akt[sid]) || 0;
      const sepi = Math.max(0, this.menit - last - 18);
      return Math.min(0.65, base + Math.min(0.25, 0.012 * sepi));
    }

    _aktif(i, hook, gk = false) {
      const kunci = `${i}|${hook}|${gk ? 1 : 0}`;
      if (!this._cache_aktif[kunci]) {
        const out = [];
        for (const [p, sid, e] of this._kumpul(i, hook, gk)) {
          const q = this.pt(p, sid);
          if (this.rng.random() < q) {
            out.push([p, sid, e / q]);
          }
        }
        this._cache_aktif[kunci] = out;
      }
      return this._cache_aktif[kunci];
    }

    _sk(i, p, sid, teks = null) {
      const tpl = teks || TRIG[sid] || "{p} mengaktifkan skill!";
      const t = tpl.replace(/\{p\}/g, p.nama).replace(/\{k\}/g, p.nama);
      const e = this.catat("skill", i, t, p);
      e.sid = sid;
      Pertandingan._pakai(p, sid, 3);
      this._sk_menit[i] = this.menit;
      if (!p._akt) p._akt = {};
      p._akt[sid] = this.menit;
      this._sk_tampil[sid] = this.menit;
      return e;
    }

    _peranKey(p) {
      return p.peran || p.peran_auto || (STORE.PERAN.posisi[p.slot] && STORE.PERAN.posisi[p.slot].peran);
    }

    _peran(p) {
      const key = this._peranKey(p);
      return (STORE.PERAN.peran && STORE.PERAN.peran[key]) || { drain: 1.0, tembak: 1.0 };
    }

    gantiPeran(i, idx, kunci) {
      const p = this.tim[i].main[idx];
      if (!p) return "Pemain tidak ditemukan.";
      if (!kunci || kunci === "default" || kunci === "auto") {
        p.peran = null;
        p.peran_auto = autoPeranPemain(p, p.slot);
        const rAuto = this._peran(p);
        return this.catat("taktik", i, `${p.nama} kembali ke peran otomatis (${rAuto.nama || p.slot}).`, p);
      }
      const r = STORE.PERAN.peran[kunci];
      if (!r || !(r.untuk || []).includes(p.slot)) {
        return "Peran tidak cocok untuk posisi ini.";
      }
      p.peran = kunci;
      return this.catat("taktik", i, `${p.nama} diberi peran ${r.nama}.`, p);
    }

    setInstruksi(i, idx, inst) {
      const p = this.tim[i].main[idx];
      if (!p) return "Pemain tidak ditemukan.";
      p.instruksi = {
        tembak_mode: inst.tembak_mode || "normal",
        gerak_mode: inst.gerak_mode || "normal",
        target_utama: !!inst.target_utama,
      };
      if (inst.target_utama) {
        for (const q of this.tim[i].main) {
          if (q !== p && q.instruksi) q.instruksi.target_utama = false;
        }
        this.tim[i].target_pemain = p.nama;
      } else if (this.tim[i].target_pemain === p.nama) {
        this.tim[i].target_pemain = "";
      }
      const parts = [];
      if (p.instruksi.tembak_mode === "tembak_kotak") parts.push("tembak di kotak");
      else if (p.instruksi.tembak_mode === "tembak_bebas") parts.push("sering menembak");
      else if (p.instruksi.tembak_mode === "umpan_dulu") parts.push("utamakan umpan");
      if (p.instruksi.gerak_mode === "tetap_belakang") parts.push("menetap di pertahanan");
      else if (p.instruksi.gerak_mode === "ikut_serang") parts.push("ikut menyerang");
      else if (p.instruksi.gerak_mode === "tekan_ketat") parts.push("tekan ketat");
      if (p.instruksi.target_utama) parts.push("Target Utama Umpan");
      return this.catat("taktik", i, `Instruksi ${p.nama}: ${parts.length ? parts.join(", ") : "normal"}.`, p);
    }

    langkah() {
      const r = this.rng;
      const n0 = this.log.length;
      this.menit += 1;
      this._cache_aktif = {};
      for (const _t of this.tim) {
        for (const _p of _t.main) _p.menit += 1;
      }

      const mh = this.tim[0].kekuatan("mid");
      const ma = this.tim[1].kekuatan("mid");
      const ph = Math.min(Math.max(Math.pow(mh, 3) / (Math.pow(mh, 3) + Math.pow(ma, 3)) + CFG.bonus_kandang * this.kandang, 0.02), 0.98);
      let a;
      if (CFG.zona_aktif && this.pemegang !== null) {
        const rho = CFG.kuasa_lengket;
        const tetap = this.pemegang === 0 ? ph + (1 - ph) * rho : (1 - ph) + ph * rho;
        a = r.random() < tetap ? this.pemegang : 1 - this.pemegang;
      } else {
        a = r.random() < ph ? 0 : 1;
      }
      const b = 1 - a;
      this.stat[a].kuasa += 1;
      const pen = this.tim[a], bek = this.tim[b];

      let rasio = pen.kekuatan("att") / bek.kekuatan("def");
      rasio = 1 + (rasio - 1) * CFG.kompres_rasio;
      let zf = 1.0;
      const z0 = this.zona;
      if (CFG.zona_aktif) {
        this._geserZona(a, rasio);
        const x = Math.min(Math.max((this.zona - 0.35) / 0.5, 0.0), 1.0);
        zf = CFG.zona_min + CFG.zona_gain * x * x * (3 - 2 * x);
      }
      const zona_pakai = this.zona;
      let p = CFG.peluang_dasar * Math.pow(rasio, CFG.eksp_rasio) * zf;
      p *= this._bonusSerang(a) / this._bonusBertahan(b);
      p *= (1 + 0.06 * (pen.tempo - 3)) * (1 + 0.03 * (pen.garis - 3)) * (1 + 0.07 * (bek.garis - 3));
      const pCfg = PRESSING_CFG[bek.pressing] || PRESSING_CFG.sedang;
      p *= 2 - pCfg.def;
      p = Math.min(Math.max(p, 0.03), 0.46);

      if (r.random() < p) {
        this._tembakan(a, b);
        if (CFG.zona_aktif) this.zona = 0.42;
      } else {
        this._bolaMati(a, b, zona_pakai);
      }

      const npas = this._umpanFase(a, z0, zona_pakai);
      this._narasi(a, b, n0);
      this._tandaiSkill(n0);
      this._stamina();
      this._cedera();
      this._gantiOtomatis();
      return { menit: this.menit, kuasa: a, zona: Number(zona_pakai.toFixed(3)), z0: Number(z0.toFixed(3)), npas, events: this.log.slice(n0) };
    }

    _umpanFase(a, z0, z1) {
      const r = this.rng;
      const pen = this.tim[a];
      const mid = pen.main.filter((p) => p.slot !== "GK");
      const kual = mid.reduce((s, p) => s + p.stat.umpan, 0) / Math.max(1, mid.length);
      const gu = GAYA_UMPAN[pen.gaya_umpan] || GAYA_UMPAN.campuran;
      let n = 2.0 + 0.45 * (pen.tempo - 3) + (kual - 55) / 40.0 + Math.max(0.0, z1 - z0) * 7 + r.gauss(0, 1.1) + gu.npas;
      n += ({ bertahan: 0.6, seimbang: 0.0, menyerang: -0.4 }[pen.mentalitas] || 0.0);
      const sk_n = 12 * this._aktif(a, "serang").filter((x) => x[1] === "tiki_taka").reduce((s, x) => s + x[2], 0)
        - 9 * this._aktif(a, "serang").filter((x) => x[1] === "long_ball_pass" || x[1] === "pinged_pass").reduce((s, x) => s + x[2], 0);
      n += Math.max(-1.5, Math.min(1.5, sk_n));
      const gkok = this._kumpul(a, "kiper_kaki", true).reduce((s, x) => s + x[2], 0);
      n = Math.round(Math.min(Math.max(n, CFG.umpan_min), CFG.umpan_maks));
      let ok = 0;
      const pOk = Math.min(0.97, 0.62 + kual / 300 + gkok + (pen.mentalitas === "bertahan" ? 0.04 : 0) + gu.acc);
      for (let i = 0; i < n; i++) if (r.random() < pOk) ok++;
      this.stat[a].umpan += n;
      this.stat[a].umpan_ok += ok;
      return n;
    }

    _bolaMati(a, b, zona) {
      const r = this.rng;
      const pCfg = PRESSING_CFG[this.tim[b].pressing] || PRESSING_CFG.sedang;
      if (r.random() < CFG.peluang_pelanggaran * pCfg.foul) {
        const bek = this.tim[b].main.filter((p) => p.slot !== "GK");
        if (!bek.length) return;
        const bobot = bek.map((p) => ((STORE.POSISI[p.slot] || {}).lini === "def" ? 1.4 : 1.0) * (p.instruksi?.gerak_mode === "tekan_ketat" ? 1.25 : 1.0));
        const fp = r.choices(bek, bobot)[0];
        this.stat[b].pelanggaran += 1;
        const e = this.catat("pelanggaran", b, `Pelanggaran oleh ${fp.nama} (${this.tim[b].nama}).`, fp);
        let kartu = null;
        if (r.random() < CFG.peluang_merah_langsung) {
          kartu = "merah";
        } else if (r.random() < CFG.peluang_kuning) {
          fp.kuning += 1;
          kartu = fp.kuning >= 2 ? "merah" : "kuning";
          this.stat[b].kuning += 1;
          if (kartu === "merah") { e.teks += " Kartu kuning kedua!"; e.kuning2 = true; }
        }
        if (kartu === "kuning") e.teks += " Kartu kuning!";
        else if (kartu === "merah") {
          e.teks += ` KARTU MERAH! ${fp.nama} dikeluarkan, ${this.tim[b].nama} bermain dengan ${this.tim[b].main.length - 1} pemain.`;
          this.stat[b].merah += 1;
          const t = this.tim[b];
          const idx = t.main.indexOf(fp);
          if (idx >= 0) t.main.splice(idx, 1);
          t.keluar.push(fp);
        }
        e.kartu = kartu;
        // Koordinat nyata pelanggaran (x: kedalaman 0..1 menuju gawang lawan, y: lebar 0..1).
        // Penalti HANYA bila titik ini benar-benar di dalam kotak penalti lawan; selain itu tendangan bebas.
        let fx = Math.min(0.995, Math.max(0, zona + r.gauss(0, 0.035)));
        const fy = Math.min(0.97, Math.max(0.03, 0.5 + r.gauss(0, 0.2)));
        let dalam = Pertandingan.dalamKotakPenalti(fx, fy);
        const beriPenalti = dalam && zona > CFG.zona_penalti && r.random() < CFG.peluang_penalti;
        if (dalam && !beriPenalti) {
          // Kontak terjadi tepat sebelum kotak: titik pelanggaran di luar garis kotak → tendangan bebas.
          fx = 1 - 16.5 / 105 - 0.01 - r.random() * 0.03;
          dalam = false;
        }
        e.lokasi = { x: Number(fx.toFixed(3)), y: Number(fy.toFixed(3)) };
        e.dalam_kotak = dalam;
        if (beriPenalti) {
          e.teks = e.teks.replace("Pelanggaran oleh", "Pelanggaran di kotak penalti oleh");
          this._tembakan(a, b, "penalti");
          this.zona = 0.42;
        } else if (zona > CFG.zona_tbebas && r.random() < CFG.peluang_tbebas) {
          this._tembakan(a, b, "tbebas");
          this.zona = 0.42;
        } else {
          e.restart = { kind: "foul", team: a };
        }
      } else if (zona > 0.55 && r.random() < CFG.peluang_sudut) {
        this.stat[a].sudut += 1;
        const e = this.catat("sudut", a, `Tendangan sudut untuk ${this.tim[a].nama}.`);
        if (r.random() < CFG.peluang_sundul) {
          this._tembakan(a, b, "sundul");
        } else {
          e.restart = { kind: "corner", team: a };
        }
      } else if (r.random() < CFG.peluang_lemparan) {
        const k = r.randrange(2);
        this.stat[k].lemparan += 1;
        const zk = k === a ? this.zona : 1 - this.zona;
        const pel = this._kumpul(k, "lempar").map(([p, , e_]) => [p, e_]);
        if (pel.length && zk > 0.58) {
          const [th, e_] = pel.reduce((mx, cur) => (cur[1] > mx[1] ? cur : mx), pel[0]);
          Pertandingan._pakai(th, "long_throw", 10);
          if (r.random() < Math.min(0.92, 0.35 + e_ * 1.1)) {
            const e = this.catat("lemparan", k, `Lemparan jauh ${th.nama} ke kotak penalti!`, th);
            e.sid = "long_throw";
            if (r.random() < 0.40 + 0.55 * e_) {
              this._tembakan(k, 1 - k, "sundul", "lempar", th);
              this.log[this.log.length - 1].pelempar = th.nama;
              this.zona = 0.42;
            } else {
              e.restart = { kind: "lempar", team: k, long: true, pelempar: th.nama };
            }
            return;
          }
        }
        const e = this.catat("lemparan", k, `Lemparan ke dalam untuk ${this.tim[k].nama}.`);
        e.restart = { kind: "lempar", team: k };
      }
    }

    _geserZona(a, rasio) {
      const r = this.rng;
      if (this.pemegang !== null && this.pemegang !== a) {
        this.zona = Math.min(Math.max(1 - this.zona + r.gauss(0, 0.08), 0.12), 0.88);
        const akt = this._aktif(a, "kiper_lempar", true);
        const ft = akt.reduce((s, x) => s + x[2], 0);
        if (akt.length && this.menit - this._sk_menit[a] >= 2 && r.random() < 0.7) {
          this._sk(a, akt[0][0], "far_throw");
        }
        const fk = this._aktif(a, "kiper_kaki", true);
        if (fk.length && this.menit - this._sk_menit[a] >= 2 && r.random() < 0.5) {
          this._sk(a, fk[0][0], "footwork");
          this.zona = Math.min(this.zona + 0.03, 0.92);
        }
        const lb = this._aktif(a, "serang")
          .filter((x) => ["long_ball_pass", "pinged_pass", "rapid", "quick_step"].includes(x[1]))
          .reduce((s, x) => s + x[2], 0);
        this.zona = Math.min(this.zona + 0.25 * ft + 0.35 * Math.min(lb, 0.25), 0.92);
      }
      this.pemegang = a;
      const gu = GAYA_UMPAN[this.tim[a].gaya_umpan] || GAYA_UMPAN.campuran;
      const maju = CFG.zona_maju + gu.zona + CFG.zona_kuat * (rasio - 1) + r.gauss(0, CFG.zona_acak);
      this.zona = Math.min(Math.max(this.zona + maju, 0.06), 0.97);
    }

    gantiManual(i, idxKeluar, idxMasuk) {
      const t = this.tim[i];
      if (t.ganti >= CFG.ganti_maks) return `Pergantian sudah habis (maksimal ${CFG.ganti_maks}).`;
      if (!(idxKeluar >= 0 && idxKeluar < t.main.length) || !(idxMasuk >= 0 && idxMasuk < t.bangku.length)) {
        return "Pilihan pemain tidak valid.";
      }
      const keluar = t.main[idxKeluar], masuk = t.bangku[idxMasuk];
      if ((keluar.slot === "GK") !== (masuk.pos === "GK")) return "Kiper hanya bisa diganti dengan kiper.";
      t.gantiPemain(keluar, masuk);
      const e = this.catat("ganti", i, `Pergantian: ${masuk.nama} masuk, ${keluar.nama} keluar.`);
      Object.assign(e, { masuk: masuk.nama, keluar: keluar.nama });
      return e;
    }

    setMentalitas(i, mentalitas) {
      if (!MENTALITAS[mentalitas]) return "Mentalitas tidak dikenal.";
      if (this.tim[i].mentalitas === mentalitas) return null;
      this.tim[i].mentalitas = mentalitas;
      return this.catat("taktik", i, `${this.tim[i].nama} mengubah mentalitas menjadi ${mentalitas}.`);
    }

    setTaktik(i, tempo, garis, extra = {}) {
      const t = this.tim[i];
      tempo = Math.max(1, Math.min(5, parseInt(tempo, 10) || 3));
      garis = Math.max(1, Math.min(5, parseInt(garis, 10) || 3));
      const pesan = [];
      if (tempo !== t.tempo) pesan.push("tempo " + (tempo > t.tempo ? "dinaikkan" : "diturunkan"));
      if (garis !== t.garis) pesan.push("garis pertahanan " + (garis > t.garis ? "dinaikkan" : "diturunkan"));
      t.tempo = tempo;
      t.garis = garis;
      if (extra.fokus_serang && FOKUS_SERANG[extra.fokus_serang] && extra.fokus_serang !== t.fokus_serang) {
        t.fokus_serang = extra.fokus_serang;
        pesan.push("arah serangan: " + FOKUS_SERANG[t.fokus_serang].label);
      }
      if (extra.gaya_umpan && GAYA_UMPAN[extra.gaya_umpan] && extra.gaya_umpan !== t.gaya_umpan) {
        t.gaya_umpan = extra.gaya_umpan;
        pesan.push("gaya umpan: " + GAYA_UMPAN[t.gaya_umpan].label);
      }
      if (extra.pressing && PRESSING_CFG[extra.pressing] && extra.pressing !== t.pressing) {
        t.pressing = extra.pressing;
        pesan.push("pressing: " + PRESSING_CFG[t.pressing].label);
      }
      if (extra.target_pemain !== undefined && extra.target_pemain !== t.target_pemain) {
        t.target_pemain = extra.target_pemain || "";
        for (const p of t.main) {
          if (p.instruksi) p.instruksi.target_utama = (p.nama === t.target_pemain);
        }
        pesan.push(t.target_pemain ? `fokus umpan ke ${t.target_pemain}` : "fokus umpan bebas");
      }
      if (extra.eksekutor && typeof extra.eksekutor === "object") {
        t.eksekutor = {
          penalti: extra.eksekutor.penalti || "",
          bebas: extra.eksekutor.bebas || "",
          sudut: extra.eksekutor.sudut || "",
        };
      }
      if (!pesan.length) return null;
      return this.catat("taktik", i, `${t.nama}: ${pesan.join(" · ")}.`);
    }

    setTeamTalk(i, mode) {
      const t = this.tim[i];
      if (!t) return "Tim tidak dikenal.";
      const cfg = {
        semangati: { label: "Membakar semangat bertanding (+6 stamina & dorongan serangan)", boost: 1.06, def: 1.01, stamina: 6 },
        tegur: { label: "Menegur keras & menuntut fokus (+3 stamina & pressing disiplin)", boost: 1.02, def: 1.06, stamina: 3 },
        tenang: { label: "Menjaga ketenangan & penguasaan bola (+7 stamina)", boost: 1.01, def: 1.03, stamina: 7 },
      }[mode] || { label: "Tetap fokus", boost: 1.02, def: 1.02, stamina: 4 };
      t.team_talk = { mode: mode || "semangati", boost: cfg.boost, def: cfg.def };
      for (const p of t.main) {
        p.stamina = Math.min(100, Number((p.stamina + cfg.stamina).toFixed(1)));
      }
      if (mode === "tegur" && t.pressing === "rendah") t.pressing = "sedang";
      return this.catat("taktik", i, `Team Talk Jeda Babak 1 — ${t.nama}: ${cfg.label}.`);
    }

    snapshot() {
      const pem = (p, idx) => ({
        idx,
        nama: p.nama,
        umur: p.umur,
        negara: p.negara || "ID",
        pos: p.pos,
        slot: p.slot,
        rating: Number((p.rating() * p.faktorCapek()).toFixed(1)),
        rating_dasar: Number(p.rating().toFixed(1)),
        stamina: Math.round(p.stamina),
        stamina_super_aktif: p.staminaSuperAktif(),
        relentless_aktif: p.relentlessAktif(),
        blok: p.blok,
        save: p.save,
        gol: p.gol,
        assist: p.assist,
        kec: p.stat.kecepatan,
        peran: p.peran,
        peran_auto: p.peran_auto,
        peran_efektif: this._peranKey(p),
        instruksi: p.instruksi || { tembak_mode: "normal", gerak_mode: "normal", target_utama: false },
        kuning: p.kuning,
        badan: p.badan,
        cedera: p.cedera,
        tembak: p.tembak,
        tepat: p.tepat,
        menit: p.menit,
        stat: Object.fromEntries(Object.entries(p.stat || {}).map(([k, v]) => [k, Math.round(v)])),
        skill: Object.keys(p.skill)
          .filter((k) => p.levelSkill(k) > 0)
          .map((k) => ({ id: k, nama: STORE.SKILL[k].nama, level: p.levelSkill(k), desk: STORE.SKILL[k].desk || "" })),
      });

      const tim = this.tim.map((t) => {
        const slots = [...new Set(t.main.map((p) => p.slot))].sort();
        return {
          nama: t.nama,
          formasi: t.formasi,
          mentalitas: t.mentalitas,
          tempo: t.tempo,
          garis: t.garis,
          fokus_serang: t.fokus_serang || "seimbang",
          gaya_umpan: t.gaya_umpan || "campuran",
          pressing: t.pressing || "sedang",
          target_pemain: t.target_pemain || "",
          eksekutor: t.eksekutor || { penalti: "", bebas: "", sudut: "" },
          team_talk: t.team_talk ? t.team_talk.mode : null,
          kemistri_xi: Number((t.kemistri_xi ?? 60).toFixed(1)),
          ganti: t.ganti,
          ganti_maks: CFG.ganti_maks,
          main: t.main.map((p, i) => pem(p, i)),
          keluar: t.keluar.map((p) => pem(p, -1)),
          diganti: t.diganti.map((p) => pem(p, -1)),
          bangku: t.bangku.map((p, i) => {
            const obj = pem(p, i);
            obj.ratings = {};
            for (const s of slots) obj.ratings[s] = Number(p.rating(s).toFixed(1));
            return obj;
          }),
          kekuatan: {
            att: Number(t.kekuatan("att").toFixed(1)),
            mid: Number(t.kekuatan("mid").toFixed(1)),
            def: Number(t.kekuatan("def").toFixed(1)),
          },
        };
      });

      return {
        menit: this.menit,
        skor: this.skor.slice(),
        stat: this.stat,
        tim,
        selesai: this.menit >= 90,
        // Kejadian penting untuk layar ringkasan pasca-laga (hanya dikirim saat laga selesai)
        kejadian: this.menit >= 90 ? this.kejadianPenting() : undefined,
      };
    }

    kejadianPenting() {
      return this.log
        .filter((e) => e.jenis === "gol" || e.jenis === "ganti" || e.jenis === "cedera" || (e.jenis === "pelanggaran" && e.kartu))
        .map(({ menit, jenis, ti, pemain, assist, tipe, kartu, kuning2, masuk, keluar }) =>
          ({ menit, jenis, ti, pemain, assist, tipe, kartu, kuning2, masuk, keluar }));
    }

    _bonusSerang(i) {
      const r = this.rng;
      const pen = this.tim[i];
      let mult = 1.0;
      this._trig_serang = [];
      let ada_dribel = false, ada_play = false;
      for (const p of pen.main) {
        if ((STORE.POSISI[p.slot] || {}).lini === "def") continue;
        let e = p.efek("dribel_lincah");
        if (e !== null) {
          ada_dribel = true;
          if (r.random() < STORE.SKILL.dribel_lincah.pemicu) {
            mult *= 1 + e * p.faktorCapek() * 0.5;
            p.stamina = Math.max(0, p.stamina - STORE.SKILL.dribel_lincah.stamina);
            this._trig_serang.push([p, "dribel_lincah", e]);
          }
        }
        e = p.efek("playmaker");
        if (e !== null) {
          const q = this.pt(p, "playmaker");
          if (r.random() < q) {
            ada_play = true;
            mult *= 1 + (e / q) * p.faktorCapek() * 0.5;
            this._trig_serang.push([p, "playmaker", e / q]);
          }
        }
      }
      if (ada_dribel && ada_play) mult *= 1.05;
      const tertinggal = this.skor[i] < this.skor[1 - i];
      const clutchSeri = this.skor[i] === this.skor[1 - i] && this.menit >= 70;
      let tot = 0.0;
      for (const [p, sid, e] of this._aktif(i, "serang")) {
        this._trig_serang.push([p, sid, e]);
        const gcFactor = sid === "gamechanger" ? ((tertinggal || clutchSeri) ? 2.15 : 0.6) : 1.0;
        tot += e * p.faktorCapek() * gcFactor;
        Pertandingan._pakai(p, sid);
      }
      mult *= 1 + Pertandingan._jenuh(tot, 0.18, 0.20);
      return mult;
    }

    _bonusBertahan(b) {
      let tot = 0.0;
      this._trig_bertahan = [];
      for (const [p, sid, e] of this._aktif(b, "bertahan")) {
        tot += e * p.faktorCapek();
        this._trig_bertahan.push([p, sid, e]);
        Pertandingan._pakai(p, sid);
      }
      for (const hk of ["rebut", "udara"]) {
        for (const x of this._aktif(b, hk)) this._trig_bertahan.push(x);
      }
      return 1 + Pertandingan._jenuh(tot, 0.15, 0.15);
    }

    _skillTembak(p, jenis, pakai = true) {
      let tot = 0.0;
      for (const [sid, e] of p.skillHook("tembak")) {
        if ((STORE.SKILL[sid].untuk || []).includes(jenis)) {
          if (!pakai) {
            tot += e;
            continue;
          }
          const q = this.pt(p, sid);
          if (this.rng.random() < q) {
            tot += e / q;
            Pertandingan._pakai(p, sid, 4);
            this._sk_tembak.push([p, sid, e / q]);
          }
        }
      }
      if (jenis === "sundul") {
        for (const [sid, e] of p.skillHook("udara")) {
          tot += e * 0.5;
          if (pakai) Pertandingan._pakai(p, sid, 2);
        }
      }
      return Math.min(tot, 0.45) * p.faktorCapek();
    }

    _shooterWeight(p, pen, jenis) {
      let w = (BOBOT_TEMBAK[p.slot] ?? 1) * (this._peran(p).tembak ?? 1.0);
      const fokus = FOKUS_SERANG[pen.fokus_serang] || FOKUS_SERANG.seimbang;
      const isLeft = ["LW", "LM", "LB", "LWB"].includes(p.slot);
      const isRight = ["RW", "RM", "RB", "RWB"].includes(p.slot);
      const isMid = ["CAM", "CM", "CDM", "CF", "False Nine", "ST"].includes(p.slot);
      if (pen.fokus_serang === "sayap" && (isLeft || isRight)) w *= fokus.wing;
      else if (pen.fokus_serang === "sayap_kiri" && isLeft) w *= 1.55;
      else if (pen.fokus_serang === "sayap_kanan" && isRight) w *= 1.55;
      else if (pen.fokus_serang === "tengah" && isMid) w *= fokus.mid;

      const inst = p.instruksi || {};
      if (inst.tembak_mode === "tembak_kotak") w *= jenis === "kotak" || jenis === "sundul" ? 1.75 : 1.15;
      else if (inst.tembak_mode === "tembak_bebas") w *= 1.55;
      else if (inst.tembak_mode === "umpan_dulu") w *= 0.42;

      if (inst.gerak_mode === "tetap_belakang") w *= 0.38;
      else if (inst.gerak_mode === "ikut_serang") w *= 1.35;

      // Target utama umpan (mis. Haaland): rekan fokus memberi bola kepadanya
      if (inst.target_utama || (pen.target_pemain && pen.target_pemain === p.nama)) {
        const umpanBiasCount = pen.main.filter((q) => q !== p && q.instruksi?.tembak_mode === "umpan_dulu").length;
        w *= 2.15 + Math.min(0.8, umpanBiasCount * 0.15);
      }
      return w;
    }

    _tembakan(a, b, jenis = null, sumber_paksa = null, pembuat = null) {
      const r = this.rng;
      const pen = this.tim[a], bek = this.tim[b];
      this._sk_tembak = [];
      this._sk_gk = [];
      let sumber = jenis === "sundul" ? "sudut" : null;
      if (sumber_paksa) sumber = sumber_paksa;
      if (jenis === null) {
        const fokus = FOKUS_SERANG[pen.fokus_serang] || FOKUS_SERANG.seimbang;
        const wp = Math.min(0.8, 6 * this._aktif(a, "serang").filter((x) => x[1] === "whipped_pass").reduce((s, x) => s + x[2], 0));
        const hasShootBox = pen.main.some((p) => p.instruksi?.tembak_mode === "tembak_kotak" || p.instruksi?.target_utama);
        const hasLongShooter = pen.main.some((p) => p.instruksi?.tembak_mode === "tembak_bebas");
        const wKotak = 64 * fokus.box * (hasShootBox ? 1.18 : 1.0);
        const wJauh = 17 * (hasLongShooter ? 1.25 : 1.0);
        const wSundul = 11 * (1 + wp) * fokus.cross;
        jenis = r.choices(["kotak", "jauh", "sundul"], [wKotak, wJauh, wSundul])[0];
        if (jenis === "sundul") sumber = "silang";
      }
      let salto = jenis === "sundul" && r.random() < 0.08;
      const kiper = bek.main.find((p) => p.slot === "GK") || bek.main.reduce((mx, cur) => (cur.stat.refleks > mx.stat.refleks ? cur : mx), bek.main[0]);
      let gk_q = Math.max(((kiper.stat.refleks + kiper.stat.penjaga_gawang) / 2) * kiper.faktorCapek(), 1);
      const e_jangkau = kiper.slot === "GK" ? kiper.skillHook("kiper_jangkau").reduce((s, x) => s + x[1], 0) : 0;
      if (e_jangkau) {
        const q = this.pt(kiper, "far_reach");
        if (r.random() < q) {
          gk_q *= 1 + e_jangkau / q;
          this._sk_gk.push("far_reach");
          Pertandingan._pakai(kiper, "far_reach");
        }
      }
      const lapangan = pen.main.filter((p) => p.slot !== "GK");
      let tp, q;
      if (jenis === "tbebas" || jenis === "penalti") {
        const sid = jenis === "tbebas" ? "free_kick" : "penalti_taker";
        const ekNama = pen.eksekutor && (jenis === "penalti" ? pen.eksekutor.penalti : pen.eksekutor.bebas);
        const ekPemain = ekNama ? lapangan.find((p) => p.nama === ekNama) : null;
        tp = ekPemain || lapangan.reduce((mx, p) => {
          const val = (p.stat.tendangan + p.stat.ketenangan) / 2 + (p.levelSkill(sid) ? 15 : 0);
          const mval = (mx.stat.tendangan + mx.stat.ketenangan) / 2 + (mx.levelSkill(sid) ? 15 : 0);
          return val > mval ? p : mx;
        }, lapangan[0]);
        q = ((tp.stat.tendangan + tp.stat.ketenangan) / 2) * tp.faktorCapek();
        if (jenis === "tbebas") {
          const db = tp.skillHook("bolamati").reduce((s, x) => s + x[1], 0);
          if (db) {
            q *= 1 + db;
            Pertandingan._pakai(tp, "dead_ball", 8);
            this._sk_tembak.push([tp, "dead_ball", 2]);
          } else if (tp.levelSkill("free_kick")) {
            this._sk_tembak.push([tp, "free_kick", 1.0]);
          }
        } else if (tp.levelSkill("penalti_taker")) {
          this._sk_tembak.push([tp, "penalti_taker", 1]);
        }
      } else if (jenis === "sundul") {
        const bobot = lapangan.map((p) => {
          const tMult = (p.instruksi?.target_utama || (pen.target_pemain && pen.target_pemain === p.nama)) ? 2.0 : 1.0;
          return ((BOBOT_TEMBAK[p.slot] || 0) + 0.35) * tMult * Math.pow(p.stat.sundulan / 50, 2) * (p.stat.lompatan / 50) * (1 + 1.5 * this._skillTembak(p, "sundul", false)) + 0.01;
        });
        tp = r.choices(lapangan, bobot)[0];
        q = (0.6 * tp.stat.sundulan + 0.4 * tp.stat.penempatan) * tp.faktorCapek() * (1 + this._skillTembak(tp, "sundul"));
        const ac = tp.skillHook("tembak").filter((x) => x[0] === "acrobatic").reduce((s, x) => s + x[1], 0);
        if (ac && !salto && r.random() < ac * 0.6) {
          salto = true;
          Pertandingan._pakai(tp, "acrobatic", 8);
          this._sk_tembak.push([tp, "acrobatic", 9]);
        }
      } else {
        const bobot = lapangan.map((p) => {
          const bw = this._shooterWeight(p, pen, jenis);
          return bw * Math.pow(p.stat.tendangan / 50, 2) * (1 + 1.5 * this._skillTembak(p, jenis, false)) + 0.01;
        });
        tp = r.choices(lapangan, bobot)[0];
        q = (0.7 * tp.stat.tendangan + 0.3 * tp.stat.penempatan) * tp.faktorCapek() * (1 + this._skillTembak(tp, jenis));
      }
      const ratio = Math.min(Math.max(q / gk_q, 0.5), 1.8);

      let pd = CFG.peluang_direbut;
      let th_ok_sid = null;
      if (jenis === "kotak" || jenis === "jauh") {
        const st = this._aktif(b, "rebut").reduce((s, [p, , e]) => s + e * p.faktorCapek(), 0);
        const thList = tp.skillHook("tahan");
        let th = thList.length ? Math.max(...thList.map((x) => x[1])) : 0;
        const th_sid = th ? thList.reduce((mx, cur) => (cur[1] > mx[1] ? cur : mx), thList[0])[0] : null;
        if (th && th_sid) {
          const qth = this.pt(tp, th_sid);
          th = r.random() < qth ? Math.min(0.5, th / qth) : 0;
          if (th) {
            Pertandingan._pakai(tp, th_sid, 1);
            th_ok_sid = th_sid;
          }
        }
        pd = pd * (1 + Math.min(0.9, st)) * (1 - Math.min(0.5, th));
      }

      if ((jenis === "kotak" || jenis === "jauh") && r.random() < pd) {
        const cand = bek.main.filter((p) => p.slot !== "GK");
        if (cand.length) {
          const bw = cand.map((p) =>
            Math.pow(p.stat.bertahan / 50, 2)
            * ((STORE.POSISI[p.slot] || {}).lini === "def" ? 1.4 : 1.0)
            * (1 + 3 * p.skillHook("rebut").reduce((s, x) => s + x[1], 0)));
          const bk = r.choices(cand, bw)[0];
          for (const [sid] of bk.skillHook("rebut")) {
            Pertandingan._pakai(bk, sid, 8);
            this._sk(b, bk, sid);
          }
          const e = this.catat("tembakan", a, `${bk.nama} merebut bola dari ${tp.nama} sebelum sempat menembak.`, tp);
          Object.assign(e, { sumber, salto: false, tipe: jenis, hasil: "direbut", kiper: kiper.nama, assist: null, bek: bk.nama });
          return;
        }
      }

      if (th_ok_sid && (jenis === "kotak" || jenis === "jauh") && r.random() < 0.5) {
        this._sk(a, tp, th_ok_sid);
      }

      let pg, ket;
      if (jenis === "kotak") {
        pg = CFG.gol_kotak * Math.pow(ratio, 1.5);
        if (tp.instruksi?.tembak_mode === "tembak_kotak") pg *= 1.08;
        ket = "dalam kotak";
      } else if (jenis === "sundul") {
        pg = CFG.gol_sundul * Math.pow(ratio, 1.5);
        ket = salto ? "tendangan salto" : "sundulan";
      } else if (jenis === "jauh") {
        let base = CFG.gol_jauh;
        const e = tp.efek("long_shoot");
        if (e !== null && r.random() < STORE.SKILL.long_shoot.pemicu) {
          base += (e - base) * tp.faktorCapek();
          tp.stamina = Math.max(0, tp.stamina - STORE.SKILL.long_shoot.stamina);
          this._sk(a, tp, "long_shoot");
        }
        pg = base * Math.pow(ratio, 1.5);
        ket = "jarak jauh";
      } else if (jenis === "tbebas") {
        let base = CFG.gol_tbebas;
        const e = tp.efek("free_kick");
        if (e !== null) {
          base += (e - base) * tp.faktorCapek();
          tp.stamina = Math.max(0, tp.stamina - STORE.SKILL.free_kick.stamina);
        }
        pg = base * Math.pow(ratio, 1.5);
        ket = "tendangan bebas";
      } else {
        let base = CFG.penalti_dasar + (0.30 * q) / 100;
        const e = tp.efek("penalti_taker");
        if (e !== null) base = base + (e - base) * tp.faktorCapek();
        pg = base * (1 - (gk_q - 50) / 500);
        ket = "penalti";
      }

      if ((jenis === "kotak" || jenis === "jauh" || jenis === "sundul") && kiper.slot === "GK") {
        if (jenis === "sundul") {
          let cc = kiper.skillHook("kiper_silang").reduce((s, x) => s + x[1], 0);
          if (cc) {
            const qcc = this.pt(kiper, "cross_claimer");
            if (r.random() < qcc) {
              cc = Math.min(0.6, cc / qcc);
              this._sk_gk.push("cross_claimer");
            } else {
              cc = 0;
            }
          }
          const akt_ud = this._aktif(b, "udara");
          const ud = Math.min(0.35, 0.9 * akt_ud.reduce((s, [p, , e]) => s + e * p.faktorCapek(), 0));
          pg *= 1 - Math.min(0.6, cc + ud);
          if (cc) Pertandingan._pakai(kiper, "cross_claimer", 4);
          if (sumber === "sudut" || sumber === "lempar") {
            const bm = this._aktif(a, "bolamati").map((x) => x[2]);
            const dbl = bm.length ? Math.max(...bm) : 0;
            pg *= 1 + 0.5 * dbl;
          }
        }
        const tp_ = kiper.skillHook("kiper_tepis").reduce((s, x) => s + x[1], 0);
        if (tp_) {
          const qtp = this.pt(kiper, "deflector");
          if (r.random() < qtp) {
            pg *= 1 - Math.min(0.85, (0.6 * tp_) / qtp);
            this._sk_gk.push("deflector");
            Pertandingan._pakai(kiper, "deflector", 2);
          }
        }
      }

      const roList = kiper.slot === "GK" ? kiper.skillHook("kiper_keluar").map((x) => x[1]) : [];
      const ro = roList.length ? Math.max(...roList) : 0;
      let sergap = false;
      if (ro && jenis === "kotak") {
        const chipList = tp.skillHook("tembak").filter((x) => x[0] === "chip_shot").map((x) => x[1]);
        const chip = chipList.length ? Math.max(...chipList) : 0;
        Pertandingan._pakai(kiper, "rush_out", 8);
        if (chip && r.random() < 0.05 + chip * 1.4 * ro * 3) {
          pg = 0.9;
          Pertandingan._pakai(tp, "chip_shot", 12);
          this._sk(a, tp, "chip_shot", `${tp.nama} menyendok bola melewati ${kiper.nama} yang terlalu maju!`);
        } else if (r.random() < ro * 0.35 && !(pg > 0.9)) {
          sergap = true;
        } else {
          pg *= 1 - ro * 0.15;
        }
      }

      pg = Math.min(Math.max(pg, 0.01), 0.97);
      if (this._sk_tembak.length) {
        const [_p, _sid] = this._sk_tembak.reduce((mx, cur) => (cur[2] > mx[2] ? cur : mx), this._sk_tembak[0]);
        if (_sid !== "long_shoot") this._sk(a, _p, _sid);
      }

      this.stat[a].tembakan += 1;
      tp.tembak += 1;

      if (sergap) {
        this.stat[a].tepat += 1;
        tp.tepat += 1;
        kiper.save += 1;
        this._sk(b, kiper, "rush_out", `${kiper.nama} maju menyergap bola dari kaki ${tp.nama}!`);
        const e = this.catat("tembakan", a, `${kiper.nama} maju menyergap bola dari kaki ${tp.nama}!`, tp);
        Object.assign(e, { sumber, salto: false, tipe: jenis, hasil: "selamat", kiper: kiper.nama, assist: null, sudut: false, sergap: true });
        Pertandingan._pakai(kiper, "rush_out", 12);
        return;
      }

      if (r.random() < pg) {
        this.stat[a].tepat += 1;
        tp.tepat += 1;
        let ap = null;
        if (["kotak", "jauh", "sundul"].includes(jenis) && r.random() < 0.65) {
          const kandidat = lapangan.filter((p) => p !== tp && (STORE.POSISI[p.slot] || {}).lini !== "def");
          if (kandidat.length) {
            const wAp = kandidat.map((p) => Math.pow(p.stat.umpan, 2) * (p.instruksi?.tembak_mode === "umpan_dulu" ? 1.5 : 1.0));
            ap = r.choices(kandidat, wAp)[0];
          }
        }
        if (pembuat && pembuat !== tp) ap = pembuat;
        if (ap && r.random() < CFG.peluang_anulir * (1 + 0.18 * (bek.garis - 3))) {
          const e = this.catat("tembakan", a, `Gol ${tp.nama} dianulir VAR! (${ket})`, tp);
          Object.assign(e, { sumber, salto, tipe: jenis, hasil: "anulir", kiper: kiper.nama, assist: ap.nama });
          return;
        }
        this.skor[a] += 1;
        tp.gol += 1;
        let teks = `GOL! ${tp.nama} (${ket}). ${this.tim[0].nama} ${this.skor[0]}-${this.skor[1]} ${this.tim[1].nama}`;
        let nama_assist = null;
        if (ap) {
          ap.assist += 1;
          nama_assist = ap.nama;
          teks += ` (assist ${ap.nama})`;
        }
        const e = this.catat("gol", a, teks, tp);
        Object.assign(e, { sumber, salto, tipe: jenis, hasil: "gol", kiper: kiper.nama, assist: nama_assist });
      } else if (jenis !== "penalti" && r.random() < CFG.tembakan_blok * (1 + Math.min(0.6, this._aktif(b, "blok").reduce((s, [p, , e]) => s + e * p.faktorCapek(), 0)))) {
        const poolBl = bek.main.filter((p) => p.slot !== "GK" && (STORE.POSISI[p.slot] || {}).lini !== "att");
        let bl = poolBl.length ? r.choice(poolBl) : kiper;
        const akt_b = this._aktif(b, "blok");
        if (akt_b.length) {
          bl = akt_b[0][0];
          this._sk(b, bl, "block");
        }
        this._skBertahan(b, "blok", jenis, kiper);
        bl.blok += 1;
        const e = this.catat("tembakan", a, `Tembakan ${tp.nama} (${ket}) diblok ${bl.nama}.`, tp);
        Object.assign(e, { sumber, salto, tipe: jenis, hasil: "blok", kiper: kiper.nama, assist: null, sudut: false, pemblok: bl.nama });
        if (r.random() < 0.4) {
          e.sudut = true;
          this.stat[a].sudut += 1;
          e.teks += " Berbuah tendangan sudut.";
        }
      } else if (r.random() < CFG.tembakan_tepat_sisa) {
        this.stat[a].tepat += 1;
        tp.tepat += 1;
        kiper.save += 1;
        this._skBertahan(b, "selamat", jenis, kiper);
        const e = this.catat("tembakan", a, `${tp.nama} menembak (${ket}), diselamatkan ${kiper.nama}.`, tp);
        Object.assign(e, { sumber, salto, tipe: jenis, hasil: "selamat", kiper: kiper.nama, assist: null, sudut: false });
        if ((jenis === "kotak" || jenis === "jauh") && r.random() < 0.45) {
          e.sudut = true;
          this.stat[a].sudut += 1;
          e.teks += " Berbuah tendangan sudut.";
        }
      } else {
        this._skBertahan(b, "melenceng", jenis, kiper);
        const e = this.catat("tembakan", a, `${tp.nama} menembak (${ket}), melenceng.`, tp);
        Object.assign(e, { sumber, salto, tipe: jenis, hasil: "melenceng", kiper: kiper.nama, assist: null });
      }
    }

    _skBertahan(b, hasil, jenis, kiper) {
      if (hasil === "selamat") {
        for (const sid of ["deflector", "cross_claimer", "far_reach"]) {
          if (this._sk_gk.includes(sid)) {
            this._sk(b, kiper, sid);
            return;
          }
        }
      }
      if (jenis === "sundul" && (hasil === "selamat" || hasil === "melenceng")) {
        const akt = this._aktif(b, "udara");
        if (akt.length) this._sk(b, akt[0][0], "aerial_fortress");
      }
    }

    _tandaiSkill(n0) {
      const SK_TEMBAK = new Set(["finesse_shot", "power_shot", "low_driven_shot", "chip_shot", "acrobatic", "precision_header", "long_shoot", "free_kick", "penalti_taker", "dead_ball"]);
      const SK_KIPER = new Set(["far_reach", "deflector", "cross_claimer"]);
      const ev = this.log.slice(n0);
      const tem = ev.find((e) => e.tipe);
      if (!tem) return;
      for (const e of ev) {
        const sid = e.sid;
        if (SK_TEMBAK.has(sid) && e.ti === tem.ti) tem.sk = sid;
        else if (SK_KIPER.has(sid)) tem.skk = sid;
      }
    }

    _narasi(a, b, n0) {
      const r = this.rng;
      const ev = this.log.slice(n0);
      let pool, tim;
      if (ev.some((e) => e.jenis === "tembakan" || e.jenis === "gol")) {
        if (this._sk_menit[a] === this.menit || !this._trig_serang.length || r.random() > 0.5) return;
        pool = this._trig_serang;
        tim = a;
      } else {
        const opsi = [];
        if (this._trig_serang.length && this.menit - this._sk_menit[a] >= 2) opsi.push([a, this._trig_serang, 0.18]);
        if (this._trig_bertahan.length && this.menit - this._sk_menit[b] >= 2) opsi.push([b, this._trig_bertahan, 0.35]);
        if (!opsi.length) return;
        const [tm, pl, pr] = r.choice(opsi);
        if (r.random() > pr) return;
        tim = tm;
        pool = pl;
      }
      pool = pool.filter((x) => this.menit - ((x[0]._akt && x[0]._akt[x[1]]) || -99) >= 8);
      if (!pool.length) return;
      const w = pool.map((x) => Math.max(x[2], 0.01) * (1 + Math.min(3.0, (this.menit - (this._sk_tampil[x[1]] || 0)) / 15)));
      const [p, sid] = r.choices(pool, w)[0];
      this._sk(tim, p, sid);
      const popped = this.log.pop();
      this.log.splice(n0, 0, popped);
    }

    _cedera() {
      const r = this.rng;
      for (let i = 0; i < this.tim.length; i++) {
        const t = this.tim[i];
        for (const p of t.main.slice()) {
          if (r.random() >= CFG.peluang_cedera * (1 + (100 - p.stamina) / 100)) continue;
          if (p.slot === "GK" && !t.bangku.some((x) => x.pos === "GK")) continue;
          p.cedera = true;
          p.cedera_sisa = r.choices([1, 2, 3, 4], [40, 30, 20, 10])[0];
          const e = this.catat("cedera", i, `CEDERA! ${p.nama} (${t.nama}) tidak bisa melanjutkan, absen ${p.cedera_sisa} laga.`, p);
          const pil = t.bangku.filter((x) => (x.pos === "GK") === (p.slot === "GK"));
          if (pil.length && t.ganti < CFG.ganti_maks) {
            const masuk = pil.reduce((mx, x) => (x.rating(p.slot) > mx.rating(p.slot) ? x : mx), pil[0]);
            t.gantiPemain(p, masuk);
            e.teks += ` Digantikan ${masuk.nama}.`;
            e.masuk = masuk.nama;
          } else {
            const idx = t.main.indexOf(p);
            if (idx >= 0) t.main.splice(idx, 1);
            t.keluar.push(p);
            e.teks += ` ${t.nama} bermain dengan ${t.main.length} pemain.`;
          }
          e.cedera = true;
          e.keluar = p.nama;
          this.stat[i].cedera = (this.stat[i].cedera || 0) + 1;
        }
      }
    }

    _stamina() {
      for (let ti = 0; ti < this.tim.length; ti++) {
        const t = this.tim[ti];
        const gu = GAYA_UMPAN[t.gaya_umpan] || GAYA_UMPAN.campuran;
        const pr = PRESSING_CFG[t.pressing] || PRESSING_CFG.sedang;
        const m = (MENTALITAS[t.mentalitas] || MENTALITAS.seimbang).drain
          * (1 + 0.05 * (t.tempo - 3))
          * (1 + 0.03 * (t.garis - 3))
          * gu.drain
          * pr.drain;
        for (const p of t.main) {
          let d = CFG.drain_dasar * (1 - p.stat.stamina / 200) * m * (this._peran(p).drain ?? 1.0);
          if (p.instruksi?.gerak_mode === "tetap_belakang") d *= 0.88;
          else if (p.instruksi?.gerak_mode === "tekan_ketat" || p.instruksi?.gerak_mode === "ikut_serang") d *= 1.12;
          if (p.slot === "GK") d *= 0.4;
          const hms = p.skillHook("hemat");
          const hm = hms.reduce((s, x) => s + x[1], 0);
          if (hm) {
            // Pasif Kondisi: di bawah 45% (Stamina Super) / 55% (Relentless), pengurangan stamina jauh lebih kecil!
            const activeCond = p.staminaSuperAktif() || p.relentlessAktif();
            d *= 1 - Math.min(activeCond ? 0.72 : 0.45, hm * (activeCond ? 1.5 : 0.9));
            if (p.levelSkill("stamina_super") && p.stamina <= 38 && !p._secondWindUsed) {
              p._secondWindUsed = true;
              const lv = p.levelSkill("stamina_super");
              p.stamina = Math.min(100.0, p.stamina + 7 + lv * 1.5);
              this._sk(ti, p, "stamina_super");
            } else if (this.menit >= 30 && p.stamina <= 45 && this.rng.random() < 0.04) {
              const sid_h = hms.reduce((mx, cur) => (cur[1] > mx[1] ? cur : mx), hms[0])[0];
              p.stamina = Math.min(100.0, p.stamina + 4 + 4 * hm);
              this._sk(ti, p, sid_h);
            }
          }
          p.stamina = Math.max(0.0, p.stamina - d);
        }
      }
    }

    _gantiOtomatis() {
      if (this.menit < CFG.ganti_mulai || this.menit % 5 !== 0) return;
      for (let i = 0; i < this.tim.length; i++) {
        if (!this.auto_ganti[i]) continue;
        const t = this.tim[i];
        const capek = t.main
          .filter((p) => p.slot !== "GK" && p.stamina < CFG.ganti_batas_stamina && !p.staminaSuperAktif())
          .sort((a, b) => a.stamina - b.stamina);
        for (const keluar of capek) {
          if (t.ganti >= CFG.ganti_maks) break;
          const pilihan = t.bangku.filter((x) => x.pos !== "GK");
          if (!pilihan.length) break;
          const masuk = pilihan.reduce((mx, x) => (x.rating(keluar.slot) > mx.rating(keluar.slot) ? x : mx), pilihan[0]);
          if (masuk.rating(keluar.slot) >= keluar.rating() * keluar.faktorCapek()) {
            t.gantiPemain(keluar, masuk);
            const e = this.catat("ganti", i, `Pergantian: ${masuk.nama} masuk, ${keluar.nama} keluar.`);
            Object.assign(e, { masuk: masuk.nama, keluar: keluar.nama });
          }
        }
      }
    }

    mainPenuh() {
      for (let m = 0; m < 90; m++) this.langkah();
      return this.skor;
    }
  }

  function klem(x, lo = 1, hi = 99) {
    return Math.max(lo, Math.min(hi, x));
  }

  function buatPemain(pos, rata, rng, dipakai, pool = null) {
    const pObj = POOLS[pool || STORE.POOL_AKTIF];
    const depan = pObj ? pObj[0] : DEPAN;
    const belakang = pObj ? pObj[1] : BELAKANG;
    let nama;
    let guard = 0;
    do {
      nama = `${rng.choice(depan)} ${rng.choice(belakang)}`;
      guard++;
    } while (dipakai.has(nama) && guard < 100);
    dipakai.add(nama);

    const bobot = (STORE.POSISI[pos] && STORE.POSISI[pos].bobot) || {};
    const stat = {};
    for (const k of STAT) {
      let m;
      if (pos === "GK") m = (k === "refleks" || k === "penjaga_gawang") ? rata + 12 : rata - 25;
      else if (k === "refleks" || k === "penjaga_gawang") m = 20;
      else m = rata + 0.35 * (bobot[k] || 0) - 6;
      stat[k] = Math.round(klem(rng.gauss(m, 7)));
    }
    const skill = {};
    if (rng.random() < 0.15) {
      const pil = Object.keys(STORE.SKILL).filter((k) => STORE.SKILL[k].gk === (pos === "GK"));
      if (pil.length) skill[rng.choice(pil)] = rng.choice([1, 1, 2, 3]);
    }
    const p = new Pemain(nama, rng.randint(18, 35), pos, stat, skill);
    p.negara = rng.choice(pObj ? pObj[2] : ["ID", "ID", "ID", "ID", "BR", "NG", "EN", "JP", "ES", "AR", "NL", "SN"]);
    return p;
  }

  function buatTim(nama, formasi, rata, rng, mentalitas = "seimbang", pool = null) {
    const dipakai = new Set();
    const slots = STORE.FORMASI[formasi] || STORE.FORMASI["4-4-2"];
    const main = slots.map((s) => buatPemain(s, rata, rng, dipakai, pool));
    const bangku = BANGKU.map((s) => buatPemain(s, rata - 4, rng, dipakai, pool));
    return new Tim(nama, formasi, main, bangku, mentalitas);
  }

  const api = {
    STAT,
    AMBANG_BINTANG,
    CFG,
    MENTALITAS,
    FOKUS_SERANG,
    GAYA_UMPAN,
    PRESSING_CFG,
    BOBOT_TEMBAK,
    TRIG,
    DEPAN,
    BELAKANG,
    POOLS,
    STORE,
    initData,
    akrabAwal,
    autoPeranPemain,
    Pemain,
    Tim,
    Pertandingan,
    klem,
    buatPemain,
    buatTim,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.FM_SIM = api;
})(typeof window !== "undefined" ? window : globalThis);
