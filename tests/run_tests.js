#!/usr/bin/env node
"use strict";
/**
 * Suite Pengujian Otomatis Pixel Pitch Manager (100% JavaScript + OTA + Anti-Freeze Choreo).
 * Menguji mesin pertandingan, taktik lanjutan, peran otomatis & bek baru, pasif Stamina Super,
 * instruksi pemain, fisika gravitasi bola 3D, latihan massal, top skor/assist liga, OTA ZIP/SW/Capacitor,
 * dan server HTTP lokal.
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const http = require("http");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..");
const WWW = path.join(ROOT, "www");

const loadJson = (rel) => JSON.parse(fs.readFileSync(path.join(WWW, rel), "utf8"));

const posisi = loadJson("data/posisi.json");
const formasi = loadJson("data/formasi.json");
const skill = loadJson("data/skill.json");
const peran = loadJson("data/peran.json");
const dunia = loadJson("data/dunia_pemain.json");
const seedSkuad = loadJson("data/skuad.json");
const seedSimp = loadJson("data/simpanan.json");

const { SeededRNG } = require(path.join(WWW, "js/engine/prng.js"));
const { storage } = require(path.join(WWW, "js/engine/storage.js"));
const MS = require(path.join(WWW, "js/engine/match_sim.js"));
const SKUAD = require(path.join(WWW, "js/engine/skuad.js"));
const EK = require(path.join(WWW, "js/engine/ekonomi.js"));
const GameAPI = require(path.join(WWW, "js/engine/api.js"));
const OTA = require(path.join(WWW, "js/engine/ota.js"));
const { Choreo } = require(path.join(WWW, "choreo.js"));
const { buildOta } = require(path.join(ROOT, "scripts/build-ota.js"));
const { createServer } = require(path.join(ROOT, "server.js"));

MS.initData({ posisi, formasi, skill, peran });
GameAPI.initNode({ posisi, formasi, skill, peran, dunia });

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    console.error(`  [FAIL] ${name}:`, err && err.stack ? err.stack : err);
    process.exitCode = 1;
  }
}

function makeStat(overrides = {}) {
  return {
    kecepatan: 72, stamina: 78, kekuatan: 74, lompatan: 74,
    dribel: 70, umpan: 70, tendangan: 65, kontrol_bola: 72,
    sundulan: 70, bertahan: 70, visi: 70, penempatan: 72,
    ketenangan: 72, refleks: 15, penjaga_gawang: 15,
    ...overrides,
  };
}

async function main() {
  console.log("=== Pixel Pitch Manager — Verifikasi Sistem JS, 3D Physics, & OTA ===\n");

  await test("1. Data peran & skill baru (bek & pasif bersyarat) valid", () => {
    for (const k of ["bek_tetap", "bek_pengumpan", "bek_libero", "wingback_serang"]) {
      assert.ok(peran.peran[k], `Peran ${k} harus ada di peran.json`);
      assert.ok(Array.isArray(peran.peran[k].untuk) && peran.peran[k].untuk.length > 0);
    }
    const skillById = Object.fromEntries(skill.map((s) => [s.id, s]));
    assert.ok(skillById.stamina_super, "stamina_super harus ada di skill.json");
    assert.ok(skillById.stamina_super.desk.includes("45%"), "Deskripsi stamina_super menyebut <= 45%");
    assert.ok(skillById.relentless, "relentless harus ada di skill.json");
  });

  await test("2. Peran pemain otomatis memilih peran sesuai statistik (bukan statis)", () => {
    const defMurni = new MS.Pemain(
      "Bek Murni", 26, "CB",
      makeStat({ bertahan: 90, kekuatan: 88, penempatan: 86, kecepatan: 66, umpan: 52, visi: 50, dribel: 48, kontrol_bola: 54 }),
      { block: 4, intercept: 3 }
    );
    const ballPlayer = new MS.Pemain(
      "Bek Kreatif", 24, "CB",
      makeStat({ bertahan: 78, kekuatan: 74, penempatan: 76, umpan: 90, visi: 89, kontrol_bola: 86, dribel: 82 }),
      { long_ball_pass: 4, pinged_pass: 3 }
    );
    const wbAtt = new MS.Pemain(
      "Wing-Back Kilat", 23, "RB",
      makeStat({ kecepatan: 92, dribel: 88, tendangan: 80, umpan: 82, bertahan: 70 }),
      { rapid: 4 }
    );
    const rDef = MS.autoPeranPemain(defMurni, "CB");
    const rPlay = MS.autoPeranPemain(ballPlayer, "CB");
    const rWb = MS.autoPeranPemain(wbAtt, "RWB");
    assert.strictEqual(rDef, "bek_tetap", `Bek bertahan murni seharusnya bek_tetap, dapat ${rDef}`);
    assert.strictEqual(rPlay, "bek_pengumpan", `Bek pengumpan seharusnya bek_pengumpan, dapat ${rPlay}`);
    assert.strictEqual(rWb, "wingback_serang", `Wing-back agresif seharusnya wingback_serang, dapat ${rWb}`);
  });

  await test("3. Pasif Stamina Super aktif saat stamina <= 45% dengan efek kuning", () => {
    const p = new MS.Pemain(
      "Gelandang Mesin", 25, "CM",
      makeStat({ stamina: 92, kekuatan: 88, bertahan: 78, kecepatan: 82 }),
      { stamina_super: 4, relentless: 3 }
    );
    p.stamina = 90;
    assert.strictEqual(p.staminaSuperAktif(), false);
    assert.strictEqual(p.relentlessAktif(), false);
    p.stamina = 42;
    assert.strictEqual(p.staminaSuperAktif(), true, "Stamina 42% harus memicu Stamina Super");
    assert.strictEqual(p.relentlessAktif(), true, "Stamina 42% harus memicu Relentless");
    assert.ok(p.faktorCapek() >= 0.85, `Faktor capek dengan Stamina Super aktif tetap tinggi (${p.faktorCapek()})`);
  });

  await test("4. Instruksi Tembak di Kotak + Target Utama meningkatkan tembakan & gol Haaland", () => {
    function runBatch(withFocus) {
      let sh = 0, gl = 0;
      const N = 24;
      for (let s = 0; s < N; s++) {
        const rng = new SeededRNG(1000 + s);
        const h = SKUAD.bangunTim(JSON.parse(JSON.stringify(seedSkuad)), "4-3-3", "menyerang");
        h.tempo = 4;
        h.garis = 4;
        h.fokus_serang = withFocus ? "tengah" : "seimbang";
        h.gaya_umpan = "campuran";
        h.pressing = "tinggi";
        h.target_pemain = withFocus ? "Erling Haaland" : "";
        if (withFocus) {
          for (const p of h.main) {
            if (p.nama === "Erling Haaland") {
              p.instruksi = { tembak_mode: "tembak_kotak", gerak_mode: "ikut_serang", target_utama: true };
            } else if (p.slot !== "GK") {
              p.instruksi = { tembak_mode: "umpan_dulu", gerak_mode: "normal", target_utama: false };
            }
          }
        }
        const a = MS.buatTim("Lawan FC", "4-4-2", 74, new SeededRNG(5000 + s), "seimbang");
        const m = new MS.Pertandingan(h, a, rng);
        for (let mn = 0; mn < 90; mn++) m.langkah();
        const hal = m.tim[0].main.concat(m.tim[0].diganti).find((x) => x.nama === "Erling Haaland");
        if (hal) {
          sh += hal.tembak;
          gl += hal.gol;
        }
      }
      return { sh, gl };
    }

    const b0 = runBatch(false);
    const b1 = runBatch(true);
    assert.ok(b1.sh > b0.sh, `Tembakan Haaland harus lebih banyak dengan Target Utama (${b1.sh} > ${b0.sh})`);
    assert.ok(b1.gl >= b0.gl, `Gol Haaland dengan fokus (${b1.gl}) minimal sama/lebih tinggi dari normal (${b0.gl})`);
  });

  await test("5. Latih Semua (Otomatis) & Auto-Latih Otomatis Pascalaga berjalan mulus", () => {
    storage.setSlot(1);
    storage.setSync("skuad_1", JSON.parse(JSON.stringify(seedSkuad)));
    storage.setSync("simpanan_1", JSON.parse(JSON.stringify(seedSimp)));

    const sk0 = SKUAD.muat();
    sk0.kas = 25_000_000;
    for (const r of sk0.pemain) r.latih_laga = -1;
    SKUAD.simpan(sk0);

    const resBatch = GameAPI.handleRequest("POST", "/api/latih_semua", { fokus: "seimbang", simpanKasMin: 500_000 });
    assert.strictEqual(resBatch.ok, true);
    assert.ok(resBatch.dilatih >= 5, `Minimal 5 pemain terlatih sekaligus, terlatih=${resBatch.dilatih}`);
    assert.ok(resBatch.sisaKas >= 500_000 && resBatch.totalBiaya > 0);

    const resAgain = GameAPI.handleRequest("POST", "/api/latih_semua", { fokus: "seimbang", simpanKasMin: 500_000 });
    assert.strictEqual(resAgain.dilatih, 0, "Tidak boleh melatih ulang sebelum bermain laga");

    const resCfg = GameAPI.handleRequest("POST", "/api/auto_latih_set", { aktif: true, fokus: "serang", simpanKasMin: 500_000 });
    assert.strictEqual(resCfg.auto_latih.aktif, true);

    GameAPI.handleRequest("POST", "/api/mulai", { formasi_tuan: "4-3-3", formasi_tamu: "4-4-2", seed: 777 });
    GameAPI.handleRequest("POST", "/api/langkah", { n: 90 });
    const resSelesai = GameAPI.handleRequest("POST", "/api/selesai", { pemain: {} });
    assert.ok(resSelesai.auto_latih && resSelesai.auto_latih.dilatih > 0, "Auto-latih pascalaga harus otomatis melatih pemain setelah match");
  });

  await test("6. Choreo Anti-Freeze Stress Test (12 laga penuh) + Gravitasi 3D + Stamina Super Aura", () => {
    let maxHeightSeen = 0;
    let bouncesSeen = 0;
    let yellowAuraSeen = 0;
    let totalSteps = 0;
    let runHeld = 0, ballBehind = 0;

    for (let g = 0; g < 12; g++) {
      const rng = new SeededRNG(2026 + g * 19);
      const h = MS.buatTim("Garuda FC", "4-3-3", 80, new SeededRNG(300 + g), "menyerang");
      h.tempo = 4; h.garis = 4;
      h.target_pemain = h.main[9].nama;
      h.main[9].instruksi = { tembak_mode: "tembak_kotak", gerak_mode: "ikut_serang", target_utama: true };
      h.main[6].skill.stamina_super = 4;
      h.main[6].stat.stamina = 90;
      const a = MS.buatTim("Lawanku FC", "4-4-2", 74, new SeededRNG(700 + g), "seimbang");
      const m = new MS.Pertandingan(h, a, rng);
      const ch = new Choreo(peran, 4040 + g);
      ch.setTeams(m.snapshot());

      for (let mn = 0; mn < 90; mn++) {
        if (mn === 65) m.tim[0].main[6].stamina = 35; // paksa Stamina Super aktif di babak kedua
        const res = m.langkah();
        const st = m.snapshot();
        ch.setTeams(st);
        const shot = res.events.find((e) => e.tipe) || null;
        const rst = res.events.find((e) => e.restart);
        const foulEv = shot && (shot.tipe === "penalti" || shot.tipe === "tbebas")
          ? res.events.find((e) => e.jenis === "pelanggaran") || null
          : null;
        ch.beginMinute({
          foul: foulEv,
          skEvs: [],
          kuasa: res.kuasa,
          zona: res.zona,
          npas: res.npas || 3,
          shot,
          restart: rst ? rst.restart : null,
          skor: st.skor.slice(),
          skill: null,
        });

        let staticTicks = 0;
        for (let k = 0; k < 44; k++) {
          const prevVh = ch.ball.vh || 0;
          const before = [];
          for (const tm of [0, 1]) for (const p of ch.P[tm]) before.push([p, p.x, p.y, p.name]);
          const cut0 = ch.cutN || 0;
          ch.step(0.05);
          if ((ch.cutN || 0) === cut0) {          // permainan berjalan normal (bukan pergantian momen): dilarang teleport
            for (const [p, ox, oy, nm] of before) {
              if (p.gone || p.name !== nm) continue;
              const jmp = Math.hypot(p.x - ox, p.y - oy);
              assert.ok(jmp < 1.6, `Teleport saat permainan normal: ${p.name} lompat ${jmp.toFixed(2)}m (laga ${g} menit ${mn}, skrip=${ch.script && ch.script.phase})`);
            }
          }
          totalSteps++;
          if (ch.ball.h > maxHeightSeen) maxHeightSeen = ch.ball.h;
          if (ch.ball.mode === "held" && ch.ball.holder && ch.ball.holder.slot !== "GK") {
            const hd = ch.ball.holder, sp = Math.hypot(hd.vx, hd.vy);
            if (sp > 3 && hd.holdT > 0.2) {                 // setelah sentuhan pertama (saat bola baru tiba dari belakang itu wajar)
              runHeld++;
              const al = (ch.ball.x - hd.x) * hd.hx + (ch.ball.y - hd.y) * hd.hy;
              if (al < -0.5) ballBehind++;
            }
          }
          if (prevVh < -0.9 && (ch.ball.vh || 0) > 0.3) bouncesSeen++;
          if (ch.P[0].some((p) => p.aura === "yellow")) yellowAuraSeen++;
          if (ch.ball.mode === "static" && !ch.script && !ch.want) staticTicks++;
          else staticTicks = 0;
          assert.ok(staticTicks < 35, `Bola diam terlalu lama tanpa pemilik pada laga ${g} menit ${mn}`);
          assert.ok(!ch.script || ch.script.t < 26, `Skrip macet terlalu lama (${ch.script && ch.script.phase} t=${ch.script && ch.script.t}) pada laga ${g} menit ${mn}`);
          assert.ok(!isNaN(ch.ball.x) && !isNaN(ch.ball.y) && !isNaN(ch.ball.h || 0), "Koordinat bola tidak boleh NaN");
        }
      }
      // Selesaikan antrean skrip akhir laga secara alami dan pastikan tidak macet
      for (let k = 0; k < 4000 && (ch.script || ch.pending.length); k++) {
        ch.step(0.05);
        assert.ok(!ch.script || ch.script.t < 26, `Skrip akhir laga ${g} macet di fase ${ch.script && ch.script.phase} t=${ch.script && ch.script.t}`);
      }
      assert.strictEqual(ch.script, null, `Skrip laga ${g} harus tuntas tanpa deadlock`);
      assert.strictEqual(ch.pending.length, 0, `Antrean skrip laga ${g} harus kosong`);
    }

    assert.ok(totalSteps > 40000);
    assert.ok(runHeld > 500 && ballBehind / runHeld < 0.03, `Saat menggiring sambil berlari bola tidak boleh tertinggal di belakang kaki (${ballBehind}/${runHeld})`);
    assert.ok(maxHeightSeen > 1.5, `Bola harus melambung di udara 3D (max h=${maxHeightSeen.toFixed(2)}m)`);
    assert.ok(bouncesSeen > 0, `Gravitasi pantulan bola harus terpicu (bounces=${bouncesSeen})`);
    assert.ok(yellowAuraSeen > 0, `Aura kuning Stamina Super harus menyala pada pemain kelelahan (${yellowAuraSeen})`);
  });

  await test("7. Top Skor & Top Assist Klasemen Liga (KAR.topStatistik)", () => {
    const lsStore = new Map();
    const karCtx = {
      Math, Object, Array, Number, String, Boolean, JSON, Date, parseInt, RegExp, Set, Map,
      localStorage: {
        getItem: (k) => lsStore.get(k) || null,
        setItem: (k, v) => lsStore.set(k, String(v)),
        removeItem: (k) => lsStore.delete(k),
      },
      document: { cookie: "slot=1" },
      window: { FM_SKUAD: SKUAD },
    };
    karCtx.globalThis = karCtx;
    vm.createContext(karCtx);
    vm.runInContext(fs.readFileSync(path.join(WWW, "dunia.js"), "utf8"), karCtx, { filename: "dunia.js" });
    vm.runInContext(fs.readFileSync(path.join(WWW, "karier.js"), "utf8"), karCtx, { filename: "karier.js" });
    const KAR = vm.runInContext("KAR", karCtx);
    KAR.baru({ mode: "klub", nama: "Coach Tes", klubId: "epl-MCI" });

    // 0-gol user GK/cadangan tidak boleh membanjiri Top Skor
    const emptyStats = KAR.topStatistik([{ nama: "Kiper Tes", pos: "GK", laga: 0, gol: 0, assist: 0 }], "Manchester City", "MCI");
    assert.strictEqual(emptyStats.scorers.length, 0, "Pemain 0 gol tidak boleh masuk tabel Top Skor");
    assert.strictEqual(emptyStats.assists.length, 0, "Pemain 0 assist tidak boleh masuk tabel Top Assist");

    const me = KAR.K.tabel.find((t) => t.isUser);
    const op = KAR.K.tabel.find((t) => t.id === "epl-ARS") || KAR.K.tabel.find((t) => !t.isUser);
    for (let r = 0; r < 5; r++) {
      KAR.catat(me, 2, 1);
      KAR.catat(op, 1, 2);
      KAR.catatStatKlub(op, 1, 1, [{ nama: "Bukayo Saka", pos: "RW", gol: 1, assist: 0 }]);
      KAR.simRonde(KAR.K.tabel, [me.id, op.id], KAR.K.rounds, r);
    }
    const stats = KAR.topStatistik([{ nama: "Erling Haaland", pos: "ST", laga: 5, gol: 25, assist: 1 }], "Manchester City", "MCI");
    assert.ok(stats.scorers.length >= 10, `Top skor harus memuat pencetak gol liga (${stats.scorers.length})`);
    assert.ok(stats.assists.length >= 8, `Top assist harus memuat pembuat assist liga (${stats.assists.length})`);
    assert.strictEqual(stats.scorers[0].nama, "Erling Haaland", "Haaland harus muncul di puncak Top Skor");
    const saka = stats.scorers.find((x) => x.nama === "Bukayo Saka");
    assert.ok(saka && saka.gol >= 5 && saka.laga === 5, "Gol lawan saat menghadapi tim user wajib tercatat dengan laga akurat");

    // Uji self-heal jika K.pencetak sempat terisi nama generik palsu (race ensureDunia)
    const oldEntries = Object.keys(KAR.K.pencetak).filter((k) => k.startsWith(`${op.id}::`));
    oldEntries.forEach((k) => delete KAR.K.pencetak[k]);
    KAR.K.pencetak[`${op.id}::Adi Pratama`] = { id: `${op.id}::Adi Pratama`, nama: "Adi Pratama", pos: "ST", klubId: op.id, klub: op.club, kode: op.code, laga: 5, gol: 7, assist: 0, fallback: true };
    const healed = KAR.topStatistik([{ nama: "Erling Haaland", pos: "ST", laga: 5, gol: 25, assist: 1 }], "Manchester City", "MCI");
    assert.ok(!healed.scorers.some((x) => x.nama === "Adi Pratama"), "Entri generik fallback harus otomatis diganti pemain asli saat reconcilePencetak");
    assert.ok(healed.scorers.some((x) => x.kode === op.code), "Klub lawan harus tetap memiliki pencetak gol asli pasca rekonsiliasi");
  });

  await test("8. OTA Bundle ZIP builder, semver check, Web/Native OTA API & Server HTTP", async () => {
    assert.strictEqual(OTA.compareSemver("2.0.1", "2.0.0"), 1);
    assert.strictEqual(OTA.compareSemver("2.1.0", "2.0.9"), 1);
    assert.strictEqual(OTA.compareSemver("2.0.0", "2.0.0"), 0);
    assert.strictEqual(OTA.compareSemver("1.9.9", "2.0.0"), -1);

    const built = buildOta();
    assert.ok(fs.existsSync(built.verZipPath), "ZIP versi harus tercipta");
    assert.ok(fs.existsSync(built.latestZipPath), "ZIP latest harus tercipta");
    assert.ok(fs.existsSync(built.manifestPath), "manifest.json harus tercipta");

    const zipBytes = fs.readFileSync(built.verZipPath);
    assert.strictEqual(zipBytes.readUInt32LE(0), 0x04034b50, "Header ZIP PK0304 harus valid");
    assert.ok(built.manifest.files.some((f) => f.path === "index.html"), "index.html harus ada di manifest");
    assert.ok(built.manifest.files.some((f) => f.path === "hub.html"), "hub.html harus ada di manifest");
    assert.ok(built.manifest.files.some((f) => f.path === "sw.js"), "sw.js harus ada di manifest");

    const actualSha = crypto.createHash("sha256").update(zipBytes).digest("hex");
    assert.strictEqual(actualSha, built.manifest.sha256, "SHA-256 ZIP pada manifest harus cocok");

    const srv = createServer();
    await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
    const port = srv.address().port;
    const base = `http://127.0.0.1:${port}`;
    const get = (p) => new Promise((resolve, reject) => {
      http.get(base + p, (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      }).on("error", reject);
    });

    try {
      const [rIdx, rHub, rMat, rMan, rZip, rPeran] = await Promise.all([
        get("/"),
        get("/hub.html"),
        get("/match.html"),
        get("/ota/manifest.json"),
        get("/ota/bundle-latest.zip"),
        get("/data/peran.json"),
      ]);
      assert.strictEqual(rIdx.status, 200);
      assert.strictEqual(rHub.status, 200);
      assert.strictEqual(rMat.status, 200);
      assert.strictEqual(rMan.status, 200);
      assert.strictEqual(rZip.status, 200);
      assert.strictEqual(rPeran.status, 200);
      const mObj = JSON.parse(rMan.body.toString("utf8"));
      assert.strictEqual(mObj.latest, built.manifest.latest);
      assert.strictEqual(rZip.body.readUInt32LE(0), 0x04034b50);
    } finally {
      await new Promise((resolve) => srv.close(resolve));
    }
  });

  await test("9. Simulasi OTA checkForUpdate & downloadAndApply (Capacitor Native & Web)", async () => {
    const otaSrc = fs.readFileSync(path.join(WWW, "js/engine/ota.js"), "utf8");
    const built = buildOta();
    const srv = createServer();
    await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
    const port = srv.address().port;
    const base = `http://127.0.0.1:${port}`;
    const nodeFetch = (url) => new Promise((resolve, reject) => {
      const full = /^https?:/.test(url) ? url : base + (url.startsWith("/") ? url : "/" + url);
      http.get(full, (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 300,
            status: res.statusCode,
            json: async () => JSON.parse(text),
            clone: () => ({ ok: true }),
          });
        });
      }).on("error", reject);
    });

    try {
      // Simulasi Capacitor Android Native Plugin (@capgo/capacitor-updater)
      let notified = false, downloadedUrl = "", activeSet = null;
      const store = new Map();
      const natCtx = {
        URL, console, Date, JSON, Promise, Math, Number, String, Array, Object, Boolean, Set, setTimeout,
        location: { protocol: "https:", hostname: "localhost", origin: "https://localhost" },
        localStorage: { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
        fetch: nodeFetch,
        Capacitor: {
          isNativePlatform: () => true,
          Plugins: {
            CapacitorUpdater: {
              notifyAppReady: async () => { notified = true; },
              current: async () => ({ bundle: { versionName: "1.9.0" } }),
              addListener: () => {},
              download: async ({ url, version }) => { downloadedUrl = url; return { id: "b200", version }; },
              set: async (b) => { activeSet = b; },
              reset: async () => { activeSet = null; },
            },
          },
        },
        window: {},
      };
      natCtx.globalThis = natCtx;
      natCtx.window = natCtx;
      vm.createContext(natCtx);
      vm.runInContext(otaSrc, natCtx, { filename: "ota.js" });

      const st0 = await natCtx.OTA.init();
      assert.strictEqual(notified, true, "notifyAppReady wajib terpanggil di Capacitor");
      assert.strictEqual(st0.mode, "native-capacitor");
      assert.strictEqual(st0.activeVersion, "1.9.0");

      const chk = await natCtx.OTA.checkForUpdate(base + "/ota/manifest.json");
      assert.strictEqual(chk.ok, true);
      assert.strictEqual(chk.hasUpdate, true, `1.9.0 -> ${built.manifest.latest} harus terdeteksi ada update`);

      const applied = await natCtx.OTA.downloadAndApply(chk);
      assert.strictEqual(applied.ok, true);
      assert.strictEqual(applied.version, built.manifest.latest);
      assert.ok(downloadedUrl.endsWith(".zip"));
      assert.strictEqual(activeSet.version, built.manifest.latest);

      // Simulasi Web OTA Inkremental: hanya file yang SHA-256 berbeda yang diunduh ulang
      const webStore = new Map();
      const cachedPuts = [];
      const firstHash = {};
      for (const f of built.manifest.files) firstHash[f.path] = f.sha256;
      // Ubah 1 hash saja supaya hanya version.json + file berubah yang diambil
      firstHash["app.js"] = "stale-hash";
      webStore.set("fm-ota-file-hashes", JSON.stringify(firstHash));
      const webCtx = {
        URL, console, Date, JSON, Promise, Math, Number, String, Array, Object, Boolean, Set, setTimeout,
        location: { protocol: "http:", hostname: "127.0.0.1", origin: base },
        localStorage: { getItem: (k) => webStore.get(k) || null, setItem: (k, v) => webStore.set(k, String(v)), removeItem: (k) => webStore.delete(k) },
        fetch: nodeFetch,
        Request: function (u) { this.url = u; },
        caches: { open: async () => ({ put: async (req) => cachedPuts.push(req.url) }), delete: async () => {} },
        window: {},
      };
      webCtx.globalThis = webCtx; webCtx.window = webCtx;
      vm.createContext(webCtx);
      vm.runInContext(otaSrc, webCtx, { filename: "ota.js" });
      const wChk = await webCtx.OTA.checkForUpdate(base + "/ota/manifest.json");
      const wApp = await webCtx.OTA.downloadAndApply(wChk);
      assert.strictEqual(wApp.ok, true);
      assert.ok(wApp.fetchedCount <= 2 && cachedPuts.length <= 2, `Web OTA inkremental harus hemat bandwidth (hanya unduh ${wApp.fetchedCount} file berubah)`);
    } finally {
      await new Promise((resolve) => srv.close(resolve));
    }
  });

  await test("10. Ekonomi Riil (Gaji Mingguan, Kontrak, Pinjaman, Akademi, Jendela Transfer & Save Backup)", () => {
    storage.setSlot(1);
    const s10 = JSON.parse(JSON.stringify(seedSkuad));
    s10.kas = 35_000_000;
    storage.setSync("skuad_1", s10);
    storage.setSync("simpanan_1", JSON.parse(JSON.stringify(seedSimp)));

    // Jendela transfer tutup di pekan 10
    assert.throws(() => GameAPI.handleRequest("POST", "/api/tawar", { id: 0, nominal: 1000000, minggu: 10 }), /TUTUP/i);

    // Pinjam 1 musim di pekan 1
    const pasar = GameAPI.handleRequest("GET", "/api/transfer").pasar;
    assert.ok(pasar.length > 0);
    const targetPinjam = pasar[0];
    const kasSebelum = SKUAD.muat().kas;
    const resPinjam = GameAPI.handleRequest("POST", "/api/pinjam", { id: targetPinjam.id, minggu: 1 });
    assert.strictEqual(resPinjam.ok, true);
    assert.ok(resPinjam.kas < kasSebelum);
    const pemainPinjaman = GameAPI.handleRequest("GET", "/api/skuad").pemain.find((p) => p.nama === targetPinjam.nama);
    assert.ok(pemainPinjaman && pemainPinjaman.pinjaman, "Status pinjaman harus tersimpan");

    // Perpanjang kontrak
    const targetKontrak = GameAPI.handleRequest("GET", "/api/skuad").pemain.find((p) => !p.pinjaman);
    const resKon = GameAPI.handleRequest("POST", "/api/kontrak_perpanjang", { nama: targetKontrak.nama, tahun: 4 });
    assert.strictEqual(resKon.kontrak, 4);

    // Akademi muda promosi
    const ak0 = GameAPI.handleRequest("GET", "/api/akademi");
    assert.ok(ak0.prospek.length > 0, "Akademi muda harus memiliki prospek U-18");
    const prospekNama = ak0.prospek[0].nama;
    const resProm = GameAPI.handleRequest("POST", "/api/akademi_promosi", { idx: 0 });
    assert.strictEqual(resProm.nama, prospekNama);
    assert.ok(SKUAD.muat().pemain.some((p) => p.nama === prospekNama));

    // Keuangan + potongan gaji mingguan pascalaga
    const keu = GameAPI.handleRequest("GET", "/api/keuangan");
    assert.ok(keu.total_gaji > 0);
    assert.ok(Array.isArray(keu.log) && keu.log.length >= 2);

    // Export -> Import roundtrip ke slot 2
    const exp = GameAPI.handleRequest("GET", "/api/save_export?slot=1");
    assert.strictEqual(exp.format, "ppm-save-v2");
    const imp = GameAPI.handleRequest("POST", "/api/save_import", { slot: 2, data: exp });
    assert.strictEqual(imp.slot, 2);
    storage.setSlot(2);
    assert.ok(SKUAD.ada(2), "Slot 2 harus terisi setelah Save Import");
    storage.setSlot(1);
  });

  await test("11. Eksekutor Bola Mati & Half-Time Team Talk Jeda Babak 1", () => {
    storage.setSlot(1);
    const penNama = "Erling Haaland";
    const s0 = GameAPI.handleRequest("POST", "/api/mulai", {
      formasi_tuan: "4-3-3",
      formasi_tamu: "4-4-2",
      eksekutor: { penalti: penNama, bebas: penNama, sudut: "Phil Foden" },
      seed: 123,
    });
    assert.strictEqual(s0.tim[0].eksekutor.penalti, penNama);

    // Uji eksekutor penalti di match_sim langsung memilih penNama
    const matchObj = GameAPI.STATE.match;
    matchObj.tim[0].main.forEach((p) => { p.stamina = 70; });
    const resHt = GameAPI.handleRequest("POST", "/api/teamtalk", { mode: "semangati" });
    assert.strictEqual(resHt.state.tim[0].team_talk, "semangati");
    assert.strictEqual(resHt.state.tim[0].main[0].stamina, 76, "Team Talk semangati harus memulihkan +6 stamina");

    // Uji pemanggilan _tembakan penalti memakai eksekutor yang dipilih
    const ev = matchObj._tembakan(0, 1, "penalti");
    // log terakhir penalti menyimpan penembak di e.pemain
    const shotEv = matchObj.log.slice().reverse().find((e) => e.tipe === "penalti");
    assert.ok(shotEv && shotEv.pemain === penNama, `Penalti harus diambil oleh ${penNama}, bukan ${shotEv && shotEv.pemain}`);
  });

  await test("12. Turnamen Piala Domestik & Liga Champions Eropa (16 Besar hingga Juara)", () => {
    const lsStore = new Map();
    const karCtx = {
      Math, Object, Array, Number, String, Boolean, JSON, Date, parseInt, RegExp, Set, Map,
      localStorage: {
        getItem: (k) => lsStore.get(k) || null,
        setItem: (k, v) => lsStore.set(k, String(v)),
        removeItem: (k) => lsStore.delete(k),
      },
      document: { cookie: "slot=1" },
      window: { FM_SKUAD: SKUAD },
    };
    karCtx.globalThis = karCtx;
    vm.createContext(karCtx);
    vm.runInContext(fs.readFileSync(path.join(WWW, "dunia.js"), "utf8"), karCtx, { filename: "dunia.js" });
    vm.runInContext(fs.readFileSync(path.join(WWW, "karier.js"), "utf8"), karCtx, { filename: "karier.js" });
    const KAR = vm.runInContext("KAR", karCtx);
    KAR.baru({ mode: "klub", nama: "Coach Piala", klubId: "epl-MCI" });
    assert.ok(KAR.K.piala && KAR.K.eropa, "Turnamen Piala Domestik & Eropa harus dibuat");
    assert.strictEqual(KAR.K.piala.ronde[0].partai.length, 8);
    assert.strictEqual(KAR.K.eropa.ronde[0].partai.length, 8);

    // Cek jadwal pekan ke-4 (0-based 4 = Piala Domestik 16 besar) sampai juara 4 babak beruntun
    let hasilJuara = null;
    for (const pekan of KAR.K.piala.mingguJadwal.slice()) {
      const laga = KAR.cekLagaPialaPekan(pekan);
      assert.ok(laga && laga.tipe === "piala");
      hasilJuara = KAR.simBabakPiala("piala", 3, 0);
      assert.ok(hasilJuara.lolos);
    }
    assert.strictEqual(hasilJuara.juara, true, "Menang 4 babak gugur harus menjadi juara Piala Domestik");
    assert.strictEqual(KAR.K.piala.selesai, true);
    assert.strictEqual(KAR.K.piala.juara, "epl-MCI");
    assert.ok(KAR.K.manajer.trofi.length >= 1, "Trofi juara piala harus masuk profil manajer");
  });

  await test("13. Reset Statistik Musiman (Karir vs Musim), Gaji Piala Anti-Double, & Protes Moral Cadangan", () => {
    storage.setSlot(1);
    const s13 = JSON.parse(JSON.stringify(seedSkuad));
    s13.kas = 30_000_000;
    s13.pemain[0].gol = 14;
    s13.pemain[0].assist = 6;
    s13.pemain[0].laga = 28;
    // Buat satu pemain non-GK di bangku sering dicadangkan agar memicu protes saat laga liga
    const xiTest = SKUAD.bangunTim(s13, "4-3-3", "seimbang");
    const reserveTarget = xiTest.bangku.find((b) => b.pos !== "GK") || xiTest.bangku[0];
    const idxReserve = s13.pemain.findIndex((p) => p.nama === reserveTarget.nama);
    assert.ok(idxReserve >= 0);
    s13.pemain[idxReserve].cadangan_berturut = 2;
    s13.pemain[idxReserve].moral = 52;
    s13.pemain[idxReserve].kondisi = 95;
    s13.pemain[idxReserve].awal = 76;
    s13.pemain[idxReserve].cedera = 0;
    const reserveName = s13.pemain[idxReserve].nama;
    storage.setSync("skuad_1", s13);
    storage.setSync("simpanan_1", JSON.parse(JSON.stringify(seedSimp)));

    // Uji Laga Piala (is_cup = true) TIDAK memotong gaji mingguan lagi
    GameAPI.handleRequest("POST", "/api/mulai", { formasi_tuan: "4-3-3", formasi_tamu: "4-4-2", is_cup: true, seed: 77 });
    GameAPI.handleRequest("POST", "/api/langkah", { n: 90 });
    const logBeforeCup = GameAPI.handleRequest("GET", "/api/keuangan").log.length;
    GameAPI.handleRequest("POST", "/api/selesai", { pemain: {}, is_cup: true });
    const logCup = GameAPI.handleRequest("GET", "/api/keuangan").log;
    assert.strictEqual(logCup.slice(logBeforeCup).some((e) => /Gaji Mingguan/i.test(e.judul)), false, "Laga piala tidak boleh memotong gaji mingguan");

    // Reset streak ke 2 tepat sebelum laga liga agar pasti >= 3 saat laga liga selesai
    const sPreLiga = SKUAD.muat();
    const resPre = sPreLiga.pemain.find((p) => p.nama === reserveName);
    resPre.cadangan_berturut = 2; resPre.moral = 52; resPre.kondisi = 95; resPre._protes = false;
    SKUAD.simpan(sPreLiga);

    // Uji Laga Liga (is_cup = false) memotong gaji & memicu protes moral pemain cadangan
    GameAPI.handleRequest("POST", "/api/mulai", { formasi_tuan: "4-3-3", formasi_tamu: "4-4-2", is_cup: false, seed: 88 });
    GameAPI.handleRequest("POST", "/api/langkah", { n: 90 });
    GameAPI.handleRequest("POST", "/api/selesai", { pemain: {}, is_cup: false });
    const logAfterLiga = GameAPI.handleRequest("GET", "/api/keuangan").log;
    assert.ok(logAfterLiga.some((e) => /Gaji Mingguan/i.test(e.judul)), "Laga liga wajib memotong gaji mingguan");
    const skAfter = SKUAD.muat();
    const resP = skAfter.pemain.find((p) => p.nama === reserveName);
    assert.ok(resP.cadangan_berturut >= 3, "Cadangan berturut-turut harus naik");
    assert.ok(resP.moral < 52, "Moral pemain cadangan terus harus turun");
    assert.ok((skAfter.inbox || []).some((m) => /Pemain Kecewa/i.test(m.judul || "")), "Harus ada pesan Pemain Kecewa di inbox");

    // Uji Tutup Musim mereset stat musiman sambil menyimpan karir_*
    const snapBeforeClose = JSON.parse(JSON.stringify(SKUAD.muat()));
    const firstNonGk = snapBeforeClose.pemain.find((p) => p.pos !== "GK");
    firstNonGk.gol = 15; firstNonGk.assist = 7; firstNonGk.laga = 34;
    firstNonGk.umur = 24;
    SKUAD.tutupMusimPemain(snapBeforeClose, new SeededRNG(9));
    const afterCloseP = snapBeforeClose.pemain.find((p) => p.nama === firstNonGk.nama);
    assert.strictEqual(afterCloseP.gol, 0, "Gol musiman wajib reset ke 0 di awal musim baru");
    assert.strictEqual(afterCloseP.assist, 0, "Assist musiman wajib reset ke 0");
    assert.strictEqual(afterCloseP.laga, 0, "Laga musiman wajib reset ke 0");
    assert.ok(afterCloseP.karir_gol >= 15, "Total gol karir sepanjang masa harus tersimpan");
    assert.ok(afterCloseP.karir_laga >= 34, "Total laga karir sepanjang masa harus tersimpan");
  });

  await test("14. Fasilitas Klub, Kemistri XI, Hall of Fame & Kualifikasi Eropa Berbasis Peringkat", () => {
    storage.setSlot(1);
    const s14 = JSON.parse(JSON.stringify(seedSkuad));
    s14.kas = 20_000_000;
    storage.setSync("skuad_1", s14);
    storage.setSync("simpanan_1", JSON.parse(JSON.stringify(seedSimp)));

    // Fasilitas Awal = Level 1
    const f0 = GameAPI.handleRequest("GET", "/api/fasilitas");
    assert.strictEqual(f0.fasilitas.stadion, 1);
    assert.ok(Array.isArray(f0.daftar) && f0.daftar.length === 3 && f0.daftar[0].efek && f0.daftar[0].bonus_teks);
    const upSt = GameAPI.handleRequest("POST", "/api/fasilitas_upgrade", { jenis: "stadion" });
    assert.strictEqual(upSt.level, 2);
    assert.strictEqual(upSt.kas, 18_000_000);
    assert.ok(upSt.pesan);
    const upAk = GameAPI.handleRequest("POST", "/api/fasilitas_upgrade", { jenis: "akademi" });
    assert.strictEqual(upAk.level, 2);

    // Kemistri XI di /api/susunan + peningkatan kemistri setelah bertanding bersama
    const sus = GameAPI.handleRequest("GET", "/api/susunan?formasi=4-3-3");
    assert.ok(typeof sus.kemistri_xi === "number" && sus.kemistri_xi >= 30 && sus.kemistri_xi <= 99);
    assert.ok(Array.isArray(sus.kemistri_pairs) && sus.kemistri_pairs.length > 0 && typeof sus.kemistri_pairs[0].nilai === "number");
    GameAPI.handleRequest("POST", "/api/mulai", { formasi_tuan: "4-3-3", formasi_tamu: "4-4-2", seed: 101 });
    GameAPI.handleRequest("POST", "/api/langkah", { n: 90 });
    GameAPI.handleRequest("POST", "/api/selesai", { pemain: {} });
    const susAfter = GameAPI.handleRequest("GET", "/api/susunan?formasi=4-3-3");
    assert.ok(susAfter.kemistri_xi > sus.kemistri_xi, `Kemistri XI harus naik setelah bermain bersama (${sus.kemistri_xi} -> ${susAfter.kemistri_xi})`);

    // Kualifikasi Eropa & Hall of Fame di karier.js
    const lsStore = new Map();
    const karCtx = {
      Math, Object, Array, Number, String, Boolean, JSON, Date, parseInt, RegExp, Set, Map,
      localStorage: { getItem: (k) => lsStore.get(k) || null, setItem: (k, v) => lsStore.set(k, String(v)), removeItem: (k) => lsStore.delete(k) },
      document: { cookie: "slot=1" },
      window: {},
    };
    karCtx.globalThis = karCtx;
    vm.createContext(karCtx);
    vm.runInContext(fs.readFileSync(path.join(WWW, "dunia.js"), "utf8"), karCtx, { filename: "dunia.js" });
    vm.runInContext(fs.readFileSync(path.join(WWW, "karier.js"), "utf8"), karCtx, { filename: "karier.js" });
    const KAR = vm.runInContext("KAR", karCtx);

    // Skenario Posisi #3 -> Lolos Liga Champions Eropa
    KAR.baru({ mode: "klub", nama: "Coach Eropa", klubId: "epl-MCI" });
    const me1 = KAR.K.tabel.find((t) => t.isUser);
    me1.pos = 3; me1.pts = 72; me1.played = 38;
    const end1 = KAR.akhirMusim(me1, []);
    assert.strictEqual(end1.kualifikasiEropa, "ucl");
    assert.strictEqual(KAR.riwayatMusim().length, 1, "Riwayat musim wajib masuk Hall of Fame");
    KAR.musimBaruKlub();
    assert.strictEqual(KAR.K.eropa.tier, "ucl");

    // Skenario Posisi #6 (tanpa juara piala) -> Liga Europa
    const me2 = KAR.K.tabel.find((t) => t.isUser);
    me2.pos = 6; me2.pts = 60; me2.played = 38;
    KAR.K.piala.juara = null;
    const end2 = KAR.akhirMusim(me2, []);
    assert.strictEqual(end2.kualifikasiEropa, "uel");
    KAR.musimBaruKlub();
    assert.strictEqual(KAR.K.eropa.tier, "uel");

    // Skenario Posisi #14 (tanpa juara piala) -> Tidak lolos Eropa (K.eropa === null)
    const me3 = KAR.K.tabel.find((t) => t.isUser);
    me3.pos = 14; me3.pts = 40; me3.played = 38;
    const end3 = KAR.akhirMusim(me3, []);
    assert.strictEqual(end3.kualifikasiEropa, "none");
    KAR.musimBaruKlub();
    assert.strictEqual(KAR.K.eropa, null);

    // Uji penentuan adu penalti piala eksplisit
    const lagDom = KAR.cekLagaPialaPekan(KAR.K.piala.mingguJadwal[0]);
    assert.ok(lagDom);
    const resPen = KAR.simBabakPiala("piala", 1, 1, false, [4, 5]);
    assert.strictEqual(resPen.pen, true);
    assert.strictEqual(resPen.lolos, false, "Jika penalti kalah maka harus gugur");
  });

  await test("15. Animasi Adu Penalti Choreo.startShootoutKick (Gol & Gagal Tanpa Hang)", () => {
    storage.setSlot(1);
    const st = GameAPI.handleRequest("POST", "/api/mulai", { formasi_tuan: "4-3-3", formasi_tamu: "4-4-2", is_cup: true, seed: 55 });
    const ch = new Choreo(peran, 55);
    ch.setTeams(st);
    const shooter = st.tim[0].main.find((p) => p.slot !== "GK").nama;
    const gk = st.tim[1].main.find((p) => p.slot === "GK").nama;

    let resGoal = null;
    ch.startShootoutKick({ a: 0, shooter, gk, scored: true, side: 1, onDone: (ok) => { resGoal = ok; } });
    for (let i = 0; i < 120 && resGoal === null; i++) ch.advance(0.05);
    assert.strictEqual(resGoal, true, "Shootout kick gol harus memanggil callback onDone(true)");
    assert.strictEqual(ch._shootout, null, "State _shootout harus bersih setelah selesai");

    let resMiss = null;
    ch.startShootoutKick({ a: 1, shooter: st.tim[1].main.find((p) => p.slot !== "GK").nama, gk: st.tim[0].main.find((p) => p.slot === "GK").nama, scored: false, side: -1, onDone: (ok) => { resMiss = ok; } });
    for (let i = 0; i < 120 && resMiss === null; i++) ch.advance(0.05);
    assert.strictEqual(resMiss, false, "Shootout kick gagal harus memanggil callback onDone(false)");
    assert.strictEqual(ch._shootout, null);
  });

  await test("16. Otak Pemain, Aturan Offside (Tendangan Bebas Lawan), Sudut Alami & Anti-Teleport Pelanggaran", () => {
    storage.setSlot(1);
    const st = GameAPI.handleRequest("POST", "/api/mulai", { formasi_tuan: "4-3-3", formasi_tamu: "4-4-2", seed: 909 });
    const ch = new Choreo(peran, 909);
    const logs = [];
    const sfxHeard = [];
    ch.onFoul = (ev) => logs.push(ev);
    ch.onSfx = (n) => sfxHeard.push(n);
    ch.setTeams(st);

    // 0. Penalti HANYA untuk pelanggaran yang koordinatnya di dalam kotak penalti (16,5 m x 40,32 m)
    const inBox = MS.Pertandingan.dalamKotakPenalti;
    assert.strictEqual(inBox(0.95, 0.5), true, "Titik tengah depan gawang = dalam kotak");
    assert.strictEqual(inBox(0.80, 0.5), false, "Kedalaman 0.80 (≈21 m dari gawang) = luar kotak");
    assert.strictEqual(inBox(0.95, 0.05), false, "Dekat garis samping = luar kotak walau dalam");
    let penSeen = 0, fkOutside = 0;
    for (let g = 0; g < 40; g++) {
      const hp = MS.buatTim("Uji A", "4-3-3", 82, new SeededRNG(50 + g), "menyerang");
      const ap = MS.buatTim("Uji B", "4-4-2", 70, new SeededRNG(90 + g), "bertahan");
      const mp = new MS.Pertandingan(hp, ap, new SeededRNG(1234 + g));
      for (let mn = 0; mn < 90; mn++) {
        const res = mp.langkah();
        const fouls = res.events.filter((e) => e.jenis === "pelanggaran");
        const pen = res.events.some((e) => e.tipe === "penalti");
        for (const f of fouls) {
          assert.ok(f.lokasi && typeof f.lokasi.x === "number", "Pelanggaran wajib mencatat koordinat");
          assert.strictEqual(f.dalam_kotak, inBox(f.lokasi.x, f.lokasi.y), "Flag dalam_kotak harus sesuai koordinat");
          if (!f.dalam_kotak) fkOutside++;
        }
        if (pen) {
          penSeen++;
          assert.ok(fouls.length && fouls.every((f) => f.dalam_kotak), `Penalti di menit ${mn} harus berasal dari pelanggaran di dalam kotak`);
        }
      }
    }
    assert.ok(penSeen > 0 && fkOutside > 0, `Uji harus melihat penalti (${penSeen}) & pelanggaran luar kotak (${fkOutside})`);

    // 1. Offside -> lawan langsung mendapat tendangan bebas tidak langsung & eksekutor benar-benar menendang bola
    const offRc = ch.P[0].find((p) => p.slot === "ST") || ch.P[0].find((p) => p.slot !== "GK");
    offRc.x = 84; offRc.y = 32;
    ch.callOffside(offRc, null);
    assert.strictEqual(ch.stat.offsideTeam[0], 1, "Statistik offside tim 0 harus bertambah");
    assert.ok(sfxHeard.includes("whistle"), "Peluit wasit wajib berbunyi saat offside");
    assert.ok(logs.some((e) => /Offside/i.test(e.teks)), "Log offside wajib tercatat");
    assert.ok(ch.script && ch.script.kind === "foul" && ch.script.a === 1 && ch.script.isOffside === true, "Tim lawan harus mendapat tendangan bebas tidak langsung akibat offside");
    let freeKickFlightSeen = false;
    for (let i = 0; i < 200 && ch.script; i++) {
      ch.step(0.05);
      if (ch.ball.mode === "flight" && ch.ball.f && ch.ball.f.passerTeam === 1) freeKickFlightSeen = true;
    }
    assert.strictEqual(ch.script, null, "Eksekusi tendangan bebas offside harus tuntas");
    assert.strictEqual(freeKickFlightSeen, true, "Tim penerima tendangan bebas offside wajib benar-benar menendang bola bebas ke rekan");

    // 2. Tendangan sudut dari event match tidak langsung memindahkan bola di tengah lapangan (ada fase outkick melintas garis dulu)
    ch.beginMinute({ kuasa: 0, zona: 0.72, npas: 2, restart: { kind: "corner", team: 0 }, skor: [0, 0] });
    assert.ok(ch.script && ch.script.phase === "outkick", "Corner dari tengah harus didahului halauan bola melewati garis gawang");
    let cornerRestartSeen = false;
    for (let i = 0; i < 400 && (ch.script || i < 10); i++) {
      ch.step(0.05);
      if (ch.script && ch.script.phase === "restart" && ch.script.kind === "corner") cornerRestartSeen = true;
    }
    assert.strictEqual(cornerRestartSeen, true, "Setelah bola melintasi garis gawang, tendangan sudut wajib aktif");
    assert.strictEqual(ch.script, null, "Skrip tendangan sudut harus tuntas cleanly");

    // 3. Simulasi pelanggaran tendangan bebas (tbebas): ZERO teleport pemain (> 2.2m per tick 0.05s)
    const attacker = ch.P[0].find((p) => p.slot !== "GK");
    const shotInfo = { kuasa: 0, zona: 0.75, npas: 1, shot: { tipe: "tbebas", hasil: "melenceng", pemain: attacker.name, ti: 0 }, foul: { jenis: "pelanggaran", ti: 1, teks: "Pelanggaran!" }, skor: [0, 0] };
    let maxStepJump = 0;
    ch.startShotScript(shotInfo);
    let cutSeen = 0;
    for (let i = 0; i < 650 && (ch.script || ch.pending.length); i++) {
      const prev = [];
      for (const tm of [0, 1]) for (const p of ch.P[tm]) prev.push([p, p.x, p.y]);
      const cut0 = ch.cutN || 0;
      ch.step(0.05);
      if ((ch.cutN || 0) !== cut0) { cutSeen++; continue; }     // jump-cut bola mati yang disengaja (langsung ke posisi eksekusi)
      for (const [p, ox, oy] of prev) {
        if (p.gone || ox < 0 || p.x < 0) continue;
        const jmp = Math.hypot(p.x - ox, p.y - oy);
        if (jmp > maxStepJump) maxStepJump = jmp;
      }
    }
    assert.ok(cutSeen >= 1, "Tendangan bebas wajib langsung dipotong ke momen eksekusi (jump-cut)");
    assert.ok(maxStepJump < 1.6, `Tidak boleh ada pemain teleport (lompatan maks terukur ${maxStepJump.toFixed(2)}m per 0.05s)`);

    // 4. Lini pertahanan menjaga kekompakan tanpa terpencar acak ke seluruh lapangan
    ch.poss = 0; ch.script = null; ch.want = null;
    for (let i = 0; i < 60; i++) ch.step(0.05);
    const defs1 = ch.P[1].filter((p) => ["CB", "LB", "RB"].includes(p.slot));
    const xs = defs1.map((p) => p.x);
    const spreadX = Math.max(...xs) - Math.min(...xs);
    assert.ok(spreadX <= 16, `Garis pertahanan harus tetap sejajar & kompak (rentang X=${spreadX.toFixed(1)}m)`);

    // 5. Setelah selebrasi gol selesai, semua pemain & bola langsung ke posisi awal kick-off
    const scGoal = ch.P[0].find((p) => p.slot !== "GK");
    ch.script = { info: { _rev: true }, a: 0, sh: scGoal, ev: { hasil: "gol", tipe: "kotak", pemain: scGoal.name }, phase: "celebrate", t: 3.38, mates: [] };
    ch.step(0.05);
    assert.strictEqual(ch.script, null, "Setelah selebrasi, skrip harus langsung selesai ke kick-off tanpa fase recover");
    assert.strictEqual(ch.recover, 0);
    assert.ok(ch.ball.mode === "held" && ch.ball.holder && ch.ball.holder.t === 1, "Bola harus langsung siap kick-off di tim kebobolan");
    assert.ok(Math.abs(ch.ball.x - 52.5) <= 0.75 && Math.abs(ch.ball.y - 34) < 0.5, "Bola kick-off berada di titik tengah");
    assert.ok(ch.P[0].every((p) => p.x <= 52.6), "Semua pemain tim pencetak gol berada di wilayah sendiri");
    assert.ok(ch.P[1].every((p) => p.x >= 52.4), "Semua pemain tim kick-off berada di wilayah sendiri");
  });

  await test("17. Gaya Pixel Art Chibi/SD Ber-Outline Tegas & Cel-Shading (sprites + pixelrig)", () => {
    const faceSrc = fs.readFileSync(path.join(WWW, "faces.js"), "utf8");
    const sprSrc = fs.readFileSync(path.join(WWW, "sprites.js"), "utf8");
    const rigSrc = fs.readFileSync(path.join(WWW, "pixelrig.js"), "utf8");
    let capturedImg = null;
    const artCtx = {
      Math, Object, Array, Number, String, Boolean, JSON, Uint8Array, Float32Array, Uint8ClampedArray, Map, Set, parseInt,
      window: {},
      document: {
        createElement: () => ({
          width: 0,
          height: 0,
          _meta: null,
          getContext: () => ({
            createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
            putImageData: (img) => { capturedImg = img; },
            fillRect: () => {},
            drawImage: () => {},
            createLinearGradient: () => ({ addColorStop: () => {} }),
          }),
          toDataURL: () => "data:image/png;base64,TEST",
        }),
      },
    };
    artCtx.globalThis = artCtx; artCtx.window = artCtx;
    vm.createContext(artCtx);
    vm.runInContext(faceSrc, artCtx, { filename: "faces.js" });
    vm.runInContext(sprSrc, artCtx, { filename: "sprites.js" });
    vm.runInContext(rigSrc, artCtx, { filename: "pixelrig.js" });

    const RG = vm.runInContext("RG", artCtx);
    assert.ok(RG.Hh > RG.torso && RG.headRx < RG.headRy && RG.shW >= RG.hipW * 1.7, "Proporsi atletis ramping V-taper (kaki jenjang, wajah tirus, pinggang ramping, bukan chibi gendut)");
    const renderAndInspect = (nama, kode, slot, tim, poseName, psi) => {
      const ap = artCtx.makeAppearance(nama, kode, 24, slot, tim);
      const cv = artCtx.renderRig(ap, artCtx.poseOf(poseName, 0.35, { side: 1 }), psi, 2.0);
      assert.ok(cv.width >= 90 && cv.height >= 100 && capturedImg, "Sprite harus dirender lewat ImageData resolusi tajam");
      const d = capturedImg.data;
      let inkCount = 0, whiteEyeCount = 0, bodyCount = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        bodyCount++;
        if (d[i] === 16 && d[i + 1] === 14 && d[i + 2] === 20) inkCount++;
        if (d[i] >= 245 && d[i + 1] >= 245 && d[i + 2] >= 245) whiteEyeCount++;
      }
      assert.ok(bodyCount > 450 && bodyCount < 3500, `Sprite ${nama} (${poseName}) harus berisi piksel tubuh padat namun ramping (px=${bodyCount})`);
      assert.ok(inkCount > 120, `Sprite ${nama} wajib punya kontur outline hitam tegas (ink=${inkCount})`);
      return { whiteEyeCount };
    };

    const frontRes = renderAndInspect("Erling Haaland", "DE", "ST", 0, "idle", 0);
    assert.ok(frontRes.whiteEyeCount > 4, "Mata Chibi depan wajib menampakkan sklera/kilau putih");
    renderAndInspect("Takefusa Kubo", "JP", "RW", 1, "shoot", 0.5);
    renderAndInspect("Alisson Becker", "BR", "GK", 0, "dive", 0);
    renderAndInspect("Bukayo Saka", "EN", "RW", 1, "salto", -0.8);
  });

  await test("18. VAR Offside Pemain Asli (Samping <-> Zoom Atas Tanpa Bulet) & Profil/Peran Live", () => {
    storage.setSlot(1);
    const st = GameAPI.handleRequest("POST", "/api/mulai", { formasi_tuan: "4-3-3", formasi_tamu: "4-4-2", seed: 303 });
    const stP = st.tim[0].main.find((p) => p.slot === "ST");
    assert.ok(stP && stP.stat && typeof stP.stat.tendangan === "number", "Snapshot laga wajib menyertakan atribut lengkap pemain untuk profil live");

    const ch = new Choreo(peran, 303);
    ch.setTeams(st);
    const att = ch.P[0].find((p) => p.slot === "ST") || ch.P[0][1];
    const passer = ch.P[0].find((p) => p.slot === "CM") || ch.P[0][2];
    att.x = 84.5; att.y = 31; passer.x = 68; passer.y = 36;
    const snap = ch.varSnap(passer, att);
    assert.ok(snap.att && snap.att.slot && snap.att.t === 0 && snap.def && snap.def.slot && snap.def.t === 1, "varSnap wajib menyimpan data lengkap pemain asli");
    assert.ok(Array.isArray(snap.extras), "varSnap menyertakan pemain sekitar untuk konteks kamera broadcast");

    // Verifikasi ST.drawVarScene menggambar sprite pemain asli (drawImage) di mode auto/side/top tanpa penanda bulet
    const faceSrc = fs.readFileSync(path.join(WWW, "faces.js"), "utf8");
    const sprSrc = fs.readFileSync(path.join(WWW, "sprites.js"), "utf8");
    const rigSrc = fs.readFileSync(path.join(WWW, "pixelrig.js"), "utf8");
    const stageSrc = fs.readFileSync(path.join(WWW, "stage.js"), "utf8");
    const stCtx = {
      Math, Object, Array, Number, String, Boolean, JSON, Uint8Array, Float32Array, Uint8ClampedArray, Map, Set, parseInt,
      localStorage: { getItem: () => null },
      performance: { now: () => 0 },
      window: {},
      document: {
        getElementById: () => null,
        createElement: () => ({
          width: 0, height: 0, _meta: null,
          getContext: () => ({
            createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
            putImageData: () => {}, fillRect: () => {}, drawImage: () => {},
            createLinearGradient: () => ({ addColorStop: () => {} }),
          }),
        }),
      },
      Image: function () { this.complete = false; },
    };
    stCtx.globalThis = stCtx; stCtx.window = stCtx; stCtx.S = st;
    vm.createContext(stCtx);
    vm.runInContext(faceSrc, stCtx, { filename: "faces.js" });
    vm.runInContext(sprSrc, stCtx, { filename: "sprites.js" });
    vm.runInContext(rigSrc, stCtx, { filename: "pixelrig.js" });
    vm.runInContext(stageSrc, stCtx, { filename: "stage.js" });
    const ST = vm.runInContext("ST", stCtx);

    for (const camMode of ["auto", "side", "top"]) {
      let drawImgCalls = 0, arcCalls = 0;
      const gVar = {
        save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
        fillRect() {}, fill() {}, stroke() {}, rect() {}, roundRect() {}, setLineDash() {},
        fillText() {}, measureText: (t) => ({ width: String(t).length * 7 }),
        ellipse() {},
        arc() { arcCalls++; },
        drawImage() { drawImgCalls++; },
        fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", textAlign: "", textBaseline: "", globalAlpha: 1, imageSmoothingEnabled: true,
      };
      ST.drawVarScene({ width: 960, height: 540 }, gVar, { kind: "goal", verdict: "offside", ...snap }, 2800, camMode);
      assert.ok(drawImgCalls >= 2, `Mode VAR '${camMode}' wajib merender sprite pemain asli (drawImage=${drawImgCalls})`);
      assert.strictEqual(arcCalls, 0, `Mode VAR '${camMode}' pada zoom 2 pemain tidak boleh menggambar lingkaran bulet (arc=${arcCalls})`);
    }
  });

  await test("Ringkasan pasca-laga: kejadian, susunan pemain & statistik cocok dengan hasil mesin", async () => {
    const R = require(path.join(WWW, "ringkasan.js"));
    let adaGanti = 0, adaKartu = 0;
    for (let g = 0; g < 8; g++) {
      const rng = new SeededRNG(700 + g);
      const m = new MS.Pertandingan(MS.buatTim("A", "4-3-3", 66, rng), MS.buatTim("B", "4-4-2", 66, rng), rng);
      assert.strictEqual(m.snapshot().kejadian, undefined, "Kejadian hanya dikirim setelah laga selesai");
      m.mainPenuh();
      const snap = JSON.parse(JSON.stringify(m.snapshot()));
      const k = snap.kejadian;
      adaGanti += k.filter((e) => e.jenis === "ganti").length;
      adaKartu += k.filter((e) => e.kartu).length;
      for (const ti of [0, 1]) {
        const tim = R.ringkasTim(k, ti);
        assert.strictEqual(tim.gol.reduce((n, x) => n + x.daftar.length, 0), snap.skor[ti], "Jumlah gol kepala = skor");
        assert.strictEqual(tim.merah.length, snap.stat[ti].merah, "Kartu merah kepala = statistik");
        const s = R.susunan(snap.tim[ti], k, ti);
        assert.strictEqual(s.inti.length, 11, `Starting XI harus 11 (dapat ${s.inti.length})`);
        const masuk = k.filter((e) => e.ti === ti && e.masuk).length;
        assert.strictEqual(s.ganti.length, masuk, "Daftar pengganti = jumlah pemain masuk");
      }
      const st = R.statistik(snap.stat);
      assert.strictEqual(st[0][1] + st[0][2], 100, "Penguasaan bola total 100%");
      assert.ok(st.every((x) => Number.isFinite(x[1]) && Number.isFinite(x[2])), "Semua statistik berupa angka");
    }
    assert.ok(adaGanti > 0 && adaKartu > 0, "Sampel laga harus memuat pergantian dan kartu");
    assert.strictEqual(R.motm([{ rat: 7, kon: 1 }, { rat: 8, kon: 0 }, { rat: 8, kon: 2 }]).kon, 2);
  });

  console.log(`\nRingkasan: ${passed} / 19 suite pengujian LULUS.`);
  if (process.exitCode && process.exitCode !== 0) process.exit(process.exitCode);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
