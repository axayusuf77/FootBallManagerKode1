/* Koreografi pertandingan (lapisan visual).

   Mesin di backend (match_sim.py) menentukan HASIL tiap menit game: tim mana yang menguasai bola,
   ada tembakan atau tidak, dan hasilnya gol / diselamatkan / melenceng.
   File ini menentukan GERAKAN: 22 pemain dan bola bergerak dengan kecepatan dan percepatan
   yang realistis, tiap pemain tahu tugasnya (lihat data/peran.json), lalu hasil dari mesin
   diputar lewat gerakan yang masuk akal. Satu menit game = 2 detik waktu simulasi; pada
   kecepatan 1x itu juga 2 detik nyata, jadi pemain berlari dengan kecepatan sepak bola asli.

   Satuan: meter. Lapangan 105 x 68. Tim 0 menyerang ke kanan (+x), tim 1 ke kiri. */
(function (root) {
  "use strict";

  const L = 105, W = 68, CY = W / 2;
  const SKFX = { power_shot: "fire", long_shoot: "fire", penalti_taker: "fire", low_driven_shot: "lightning", precision_header: "lightning", pinged_pass: "lightning", finesse_shot: "swirl", free_kick: "swirl", dead_ball: "swirl", whipped_pass: "swirl", chip_shot: "sparkle", inventive: "sparkle", acrobatic: "star", incisive_pass: "gold", playmaker: "gold", long_ball_pass: "comet", far_throw: "comet", deflector: "lightning" };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const d2 = (p, q) => (p.x - q.x) * (p.x - q.x) + (p.y - q.y) * (p.y - q.y);
  function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function distSeg(px, py, ax, ay, bx, by) {
    const vx = bx - ax, vy = by - ay, wx = px - ax, wy = py - ay;
    const l2 = vx * vx + vy * vy || 1;
    const t = clamp((wx * vx + wy * vy) / l2, 0, 1);
    return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
  }

  /* Koordinat dari sudut pandang tim: kedalaman 0 = gawang sendiri, 1 = gawang lawan;
     lebar 0 = sisi kiri tim, 1 = sisi kanan tim. */
  const dirOf = (t) => (t === 0 ? 1 : -1);
  const toX = (t, d) => (t === 0 ? d * L : L - d * L);
  const toY = (t, l) => (t === 0 ? l * W : (1 - l) * W);
  const depthOf = (t, x) => (t === 0 ? x / L : 1 - x / L);
  const latOf = (t, y) => (t === 0 ? y / W : 1 - y / W);
  /* Kotak penalti di depan gawang yang diserang tim t (16,5 m x 40,32 m). */
  const PEN_D = 1 - 16.5 / L, PEN_HW = 40.32 / 2;
  const inPenBox = (t, x, y) => depthOf(t, x) >= PEN_D && Math.abs(y - CY) <= PEN_HW;

  // gaya bermain tim dari mentalitas: tinggi garis (fraksi panjang lapangan), keagresifan menekan, lebar tim
const STYLE = {
  bertahan: { line: -0.08, press: 0.7, width: 0.9 },
  seimbang: { line: 0, press: 1, width: 1 },
  menyerang: { line: 0.07, press: 1.35, width: 1.07 },
};

class Choreo {
    constructor(roles, seed) {
      this.roles = roles;
      this.rng = mulberry(seed == null ? (Math.random() * 1e9) | 0 : seed);
      this.P = [[], []];      // pemain yang sedang bermain
      this.B = [[], []];      // semua 'badan' (termasuk yang sudah dikeluarkan)
      this.offQ = [];
      this.ball = { x: L / 2, y: CY, h: 0, vx: 0, vy: 0, vh: 0, spin: 0, mode: "static", holder: null, f: null };
      this.poss = 0;
      this.time = 0;
      this._staticT = 0;
      this.heat = [new Float32Array(21 * 14), new Float32Array(21 * 14)]; this.pmap = [[], []]; this.heatT = 0;   // peta panas & peta umpan
      this.want = null;       // tim yang sedang merebut bola
      this.script = null;     // urutan khusus (tembakan, tendangan bebas, penalti, gol)
      this.pending = [];      // menit yang menunggu skrip selesai
      this.atkBoost = 0;
      this.recover = 0;
      this.inited = false;
      this.onReveal = () => {};
      this.onFoul = null; this.onSkill = null; this.cueQ = [];
      this.stat = { umpan: 0, rebut: 0, offside: 0, offsideTeam: [0, 0] };
      this.teamNames = ["Tuan Rumah", "Tamu"];
      this.PS = [{}, {}];          // statistik per pemain (kunci: nama)
      this.lastKick = null;
    }

    r(a, b) { return a + this.rng() * (b - a); }

    setTaktik(S) {
      this.sty = S.tim.map((tm) => STYLE[tm.mentalitas] || STYLE.seimbang);
      this.tak = S.tim.map((tm) => ({
        tempo: tm.tempo || 3,
        garis: tm.garis || 3,
        fokus_serang: tm.fokus_serang || "seimbang",
        gaya_umpan: tm.gaya_umpan || "campuran",
        pressing: tm.pressing || "sedang",
        target_pemain: tm.target_pemain || "",
        eksekutor: tm.eksekutor || { penalti: "", bebas: "", sudut: "" },
      }));
      S.tim.forEach((tm, t) => {
        (this.P[t] || []).forEach((a) => {
          const rec = tm.main.find((p) => p.nama === a.name);
          if (rec) {
            a.inst = rec.instruksi || a.inst || { tembak_mode: "normal", gerak_mode: "normal", target_utama: false };
            a.isTarget = !!a.inst.target_utama || (tm.target_pemain && tm.target_pemain === a.name);
          } else {
            a.isTarget = tm.target_pemain === a.name;
          }
        });
      });
    }

    /* ---------------------------------------------------------------- tim & peran */
    setTeams(S) {
      this.teamNames = S.tim.map((tm) => tm.nama);
      this.sty = S.tim.map((tm) => STYLE[tm.mentalitas] || STYLE.seimbang);
      this.tak = S.tim.map((tm) => ({
        tempo: tm.tempo || 3,
        garis: tm.garis || 3,
        fokus_serang: tm.fokus_serang || "seimbang",
        gaya_umpan: tm.gaya_umpan || "campuran",
        pressing: tm.pressing || "sedang",
        target_pemain: tm.target_pemain || "",
        eksekutor: tm.eksekutor || { penalti: "", bebas: "", sudut: "" },
      }));
      S.tim.forEach((tm, t) => {
        tm.main.forEach((p, i) => {
          const bi = p.badan != null ? p.badan : i;
          let a = this.B[t][bi];
          if (!a) {
            a = this.B[t][bi] = {
              t, i, x: L / 2, y: CY, vx: 0, vy: 0, hx: dirOf(t), hy: 0, tx: L / 2, ty: CY,
              holdT: 0, holdNeed: 1, ovr: null, boost: 1, spf: 1, urgent: false, ph: this.r(0, 6.28),
              pers: this.r(0.94, 1.06), react: this.r(0.3, 1.3), sens: this.r(0.65, 1.35), runT: 0, dtx: L / 2, dty: CY,
            };
          }
          a.name = p.nama; a.slot = p.slot; a.sk = {}; (p.skill || []).forEach((k) => { if (k.id) a.sk[k.id] = k.level; }); a.stamina = p.stamina; a.kec = p.kec || 60;
          a.inst = p.instruksi || { tembak_mode: "normal", gerak_mode: "normal", target_utama: false };
          a.isTarget = !!a.inst.target_utama || (tm.target_pemain && tm.target_pemain === p.nama);
          a.aura = p.stamina_super_aktif || (a.sk.stamina_super && a.stamina <= 45)
            ? "yellow"
            : p.relentless_aktif || (a.sk.relentless && a.stamina <= 55)
              ? "yellow_soft"
              : null;
          const pos = this.roles.posisi[p.slot];
          a.peranKey = p.peran || p.peran_auto || p.peran_efektif || pos.peran;
          a.role = this.roles.peran[a.peranKey] || this.roles.peran[pos.peran];
          a.base = pos.anchor;
        });
        this.B[t].forEach((a, bi) => { if (a && !tm.main.some((p, i) => (p.badan != null ? p.badan : i) === bi) && !a.off) { a.off = true; this.offQ.push(a); } });
        this.P[t] = this.B[t].filter((a) => a && !a.off && !a.gone);
        this.layout(t);
      });
      if (!this.inited) { this.inited = true; this.placeKickoff(0); }
    }

    layout(t) {
      const groups = {};
      this.P[t].forEach((p) => (groups[p.slot] = groups[p.slot] || []).push(p));
      for (const slot in groups) {
        const g = groups[slot], n = g.length;
        g.forEach((p, k) => {
          const sp = n > 1 ? p.role.spread || 0.18 : 0;
          p.anchor = { d: p.base[0], l: clamp(p.base[1] + (k - (n - 1) / 2) * sp, 0.05, 0.95) };
        });
      }
    }

    kickPos(p) {
      const d = p.slot === "GK" ? 0.03 : p.anchor.d * 0.72;
      return { x: toX(p.t, d), y: toY(p.t, p.anchor.l) };
    }

    pickKicker(team) {
      for (const s of ["ST", "CF", "False Nine", "CAM", "CM"]) {
        const p = this.P[team].find((q) => q.slot === s);
        if (p) return p;
      }
      return this.P[team].find((q) => q.slot !== "GK");
    }

    placeKickoff(team) {
      for (const t of [0, 1]) for (const p of this.P[t]) {
        const k = this.kickPos(p);
        p.x = p.tx = p.dtx = k.x; p.y = p.ty = p.dty = k.y;
        p.vx = p.vy = 0; p.ovr = null; p.pose = null; p.boost = 1;
        p.hx = dirOf(t); p.hy = 0; p.mv = false; p.urgent = false;
      }
      const kk = this.pickKicker(team);
      if (!kk) return;
      kk.x = kk.tx = kk.dtx = L / 2 - dirOf(team) * 0.6;
      kk.y = kk.ty = kk.dty = CY;
      Object.assign(this.ball, { x: kk.x, y: kk.y, h: 0, vh: 0, mode: "static", f: null, holder: null });
      this.giveBall(kk);
      kk.holdNeed = 0.85;
    }

    /* Pemain yang kena kartu merah meninggalkan lapangan. */
    applyOff() {
      const q = this.offQ; this.offQ = [];
      for (const a of q) {
        if (this.ball.holder === a) {
          const mate = this.P[a.t].filter((p) => p !== a && p.slot !== "GK").sort((p, c) => d2(p, a) - d2(c, a))[0];
          if (mate) { this.ball.holder = null; this.giveBall(mate); }
        }
        a.gone = true; a.ovr = null; a.x = a.tx = -20; a.y = a.ty = -20; a.vx = a.vy = 0;
        this.P[a.t] = this.P[a.t].filter((p) => p !== a);
        this.layout(a.t);
        this.sentOff = { x: a.x, t: a.t };
      }
    }

    /* Dipakai setelah "lewati ke akhir": semua pemain langsung ke posisi wajar. */
    hardReset(poss) {
      if (this.offQ.length) this.applyOff();
      for (const info of this.pending) this.reveal(info);
      if (this.script) this.reveal(this.script.info);
      this.script = null; this.pending = []; this.quota = 0; this.want = null; this.recover = 0; this.atkBoost = 0;
      this.clearOvr();
      Object.assign(this.ball, { x: L / 2, y: CY, h: 0, mode: "static", f: null, holder: null });
      this.poss = poss;
      this.computeTargets();
      for (const t of [0, 1]) for (const p of this.P[t]) { p.x = p.tx; p.y = p.ty; p.vx = p.vy = 0; }
      const c = this.P[poss].filter((p) => p.slot !== "GK").sort((p, q) => d2(p, this.ball) - d2(q, this.ball))[0];
      this.ball.x = c.x; this.ball.y = c.y;
      this.giveBall(c);
    }

    clearOvr() { for (const t of [0, 1]) for (const p of this.P[t]) { p.ovr = null; p.boost = 1; } }

    /* true selama hasil sebuah tembakan belum terlihat di lapangan; jam pertandingan menunggu sampai ini false. */
    busy() { return (!!this.script && !this.script.info._rev) || (this.quota > 0 && !this.script); }
    maxSpeed(p) {
      const base = p.slot === "GK" ? 6.4 : 6.3 + (p.kec / 99) * 2.3;
      let capekF = 0.86 + 0.14 * (p.stamina / 100);
      if (p.aura === "yellow") capekF = Math.max(capekF, 0.96);
      else if (p.aura === "yellow_soft") capekF = Math.max(capekF, 0.92);
      return base * (p.pers || 1) * capekF;
    }
    holder() { return this.ball.mode === "held" ? this.ball.holder : null; }

    /* Teks jalannya laga (seperti komentar di game referensi); dibatasi supaya tidak membanjir. */
    caption(text, team, force) {
      if (!this.onCaption) return;
      if (!force && this.time - (this._capT || -9) < 1.3) return;
      this._capT = this.time;
      this.onCaption(text, team);
    }
    nm(p) { return p.name.split(" ").pop(); }

    /* Bola bergulir ke pemain (tanpa melompat): dipungut saat sudah dekat. */
    looseTo(p, v, fixed) {
      const b = this.ball, d = Math.hypot(p.x - b.x, p.y - b.y) || 1;
      Object.assign(b, { mode: "loose", holder: null, f: null, h: 0, loose: { p, v: v || 8, steal: false, fixed: !!fixed, t: 0, dx: (p.x - b.x) / d, dy: (p.y - b.y) / d, rt: 0 } });
    }
    /* Bola mati meluncur ke titik tertentu (restart) tanpa dihitung sebagai umpan. */
    slideBall(x, y, T) {
      const b = this.ball, d = Math.hypot(x - b.x, y - b.y);
      this.lastKick = null;
      if (d < 0.4) { Object.assign(b, { mode: "static", holder: null, f: null, x, y, h: 0 }); return; }
      b.mode = "flight"; b.holder = null;
      b.f = { x0: b.x, y0: b.y, x1: x, y1: y, T: Math.max(T || clamp(d / 11, 0.6, 4), (d * 1.3) / 30), t: 0, ease: 1.3, hmax: 0, receiver: null, passerTeam: -1, onArrive: null, noHome: true };
    }
    /* Foto posisi saat umpan dilepas untuk pemeriksaan VAR & offside: menyimpan pose & data pemain asli + pemain sekitar. */
    varSnap(h, q) {
      const t = h.t, dir = dirOf(t);
      const opp = this.P[1 - t].slice().sort((x, y) => depthOf(t, y.x) - depthOf(t, x.x));
      const d = opp[1] || opp[0];
      const pick = (p) => p ? ({
        name: p.name,
        slot: p.slot,
        t: p.t,
        x: p.x,
        y: p.y,
        hx: p.hx,
        hy: p.hy,
        vx: p.vx || 0,
        vy: p.vy || 0,
        pose: p.pose ? { ...p.pose } : null,
      }) : null;
      const midX = (q.x + d.x) / 2, midY = (q.y + d.y) / 2;
      const extras = this.P[0].concat(this.P[1])
        .filter((p) => p !== q && p !== d && p !== h && Math.hypot(p.x - midX, p.y - midY) < 28)
        .slice(0, 8)
        .map(pick);
      return {
        team: t,
        att: pick(q),
        def: pick(d),
        passer: pick(h),
        ball: { x: this.ball.x, y: this.ball.y },
        extras,
        margin: dir * (d.x - q.x),
      };
    }

    /* Garis offside: bek kedua terakhir lawan (kiper dihitung). */
    offsideDepth(t) {
      const od = this.P[1 - t].map((o) => depthOf(t, o.x)).sort((x, y) => y - x);
      return od[1] === undefined ? 1 : od[1];
    }
    isOffside(h, q) {
      if (!h || !q || q.slot === "GK") return false;
      const t = h.t, dq = depthOf(t, q.x);
      return dq > 0.5 && dq > depthOf(t, h.x) + 0.001 && dq > this.offsideDepth(t) + 0.0005;
    }
    /* Law 11 Offside: pelanggaran offside memberi tendangan bebas tidak langsung ke lawan tepat di tempat pemain offside berada. */
    disallowGoal(s) {
      const a = s.a, sh = s.sh, defTeam = 1 - a;
      this.reveal(s.info);
      if (this.onSfx) this.onSfx("whistle", 1);
      this.caption(`Gol dianulir: ${this.nm(sh)} offside — tendangan bebas untuk ${this.teamNames[defTeam]}`, a, true);
      this.stat.offside = (this.stat.offside || 0) + 1;
      if (this.stat.offsideTeam) this.stat.offsideTeam[a] = (this.stat.offsideTeam[a] || 0) + 1;
      const snap = s.snap || this.varSnap(s.key || sh, sh);
      this.offsideAt = {
        x: snap && snap.att ? snap.att.x : sh.x,
        y: snap && snap.att ? snap.att.y : sh.y,
        t: this.time,
        team: a,
        name: sh.name,
        att: snap ? snap.att : null,
        def: snap ? snap.def : null,
        margin: snap ? snap.margin : -0.35,
      };
      this.clearOvr();
      this.lastKick = null;
      this._offCap = true;
      let sx = clamp(sh.x, 3.5, L - 3.5), sy = clamp(sh.y, 4, W - 4);
      if (depthOf(defTeam, sx) < 0.055 && Math.abs(sy - CY) < 9.5) sx = toX(defTeam, 0.055);
      this.startRestart("foul", defTeam, { x: sx, y: sy }, null, { isOffside: true });
      this._offCap = false;
    }

    callOffside(rc, sn) {
      if (this.script && this.script.info && this.script.info.shot && !this.script.info._rev) this.reveal(this.script.info);
      const defTeam = 1 - rc.t;
      if (this.onSfx) this.onSfx("whistle", 1);
      this.stat.offside = (this.stat.offside || 0) + 1;
      if (this.stat.offsideTeam) this.stat.offsideTeam[rc.t] = (this.stat.offsideTeam[rc.t] || 0) + 1;
      const snap = sn || this.varSnap(rc.lastFrom || rc, rc);
      this.offsideAt = {
        x: snap && snap.att ? snap.att.x : rc.x,
        y: snap && snap.att ? snap.att.y : rc.y,
        t: this.time,
        team: rc.t,
        name: rc.name,
        att: snap ? snap.att : null,
        def: snap ? snap.def : null,
        margin: snap ? snap.margin : -0.35,
      };
      this.ps(rc).offside = (this.ps(rc).offside || 0) + 1;
      this.lastKick = null;
      const msg = `🚩 Offside! ${rc.name} terperangkap offside — tendangan bebas tidak langsung untuk ${this.teamNames[defTeam]}.`;
      this.caption(msg, rc.t, true);
      if (this.onFoul) this.onFoul({ jenis: "sistem", ti: defTeam, teks: msg });
      this._offCap = true;
      let sx = clamp(rc.x, 3.5, L - 3.5), sy = clamp(rc.y, 4, W - 4);
      if (depthOf(defTeam, sx) < 0.055 && Math.abs(sy - CY) < 9.5) sx = toX(defTeam, 0.055);
      this.startRestart("foul", defTeam, { x: sx, y: sy }, null, { isOffside: true });
      this._offCap = false;
    }

    /* ---------------------------------------------------------------- menit dari mesin */
    armCue(sk) {                           // skill menunggu momen yang cocok (pemegang bola, umpan, tekel...); antre bila masih ada yang menunggu
      const nc = { sid: sk.sid, name: sk.name, ti: sk.ti, ev: sk.ev, t0: this.time, used: false, done: false, fired: false };
      if (this.cue && !this.cue.done && this.time - this.cue.t0 < 16) { this.cueQ.push(nc); if (this.cueQ.length > 3) this.cueQ.shift(); } else this.cue = nc;
    }
    beginMinute(info) {
      if (info.skill) { this.armCue(info.skill); info.skill = null; }
      if (!info.shot && !info.restart) this.maybeOffsideTrap(info.kuasa);
      if (this.script) {
        const q = this.pending;
        q.push(info);
        // menit tanpa tembakan cukup diwakili yang terakhir (hanya menentukan siapa menguasai bola)
        const keep = q.filter((x, i) => x.shot || i === q.length - 1);
        const lost = q.filter((x) => !keep.includes(x)).reduce((a, x) => a + (x.shot || x.restart ? 0 : x.npas || 0), 0);
        const lastOpen = keep[keep.length - 1];
        if (lastOpen && !lastOpen.shot && !lastOpen.restart) lastOpen.npas = Math.min(10, (lastOpen.npas || 0) + lost);   // umpan menit yang dilewati ikut dimainkan
        this.pending = keep;
        while (this.pending.filter((x) => x.shot).length > 2) this.reveal(this.pending.shift());
        return;
      }
      this.applyMinute(info);
    }

    maybeOffsideTrap(t) {
      // sesekali bek lawan menjebak penyerang: tidak berlebihan agar penyerang tidak berdiri offside terus
      if (this.forceOff || this.rng() > 0.12 || depthOf(t, this.ball.x) < 0.45) return;
      const c = this.P[t].filter((p) => ["ST", "LW", "RW", "CF"].includes(p.slot) && p !== this.ball.holder).sort((p, q) => depthOf(t, q.x) - depthOf(t, p.x))[0];
      if (c) this.forceOff = { team: t, p: c, left: 7.5 };
    }

    applyMinute(info) {
      // zona dari mesin = sejauh mana serangan seharusnya sudah maju; umpan dibuat condong ke sana
      this.zt = info.zona == null ? null : { team: info.kuasa, z: info.zona };
      this.qPost = info.restart ? Math.max(0, (info.npas || 0) - 1) : 0;                    // setelah bola mati dimainkan, sisa umpan menit itu
      this.quota = info.shot || info.restart ? 0 : Math.max(0, info.npas || 0);             // umpan yang harus dimainkan menit ini (dari mesin)
      this.quotaTeam = info.kuasa;
      if (info.shot) { this.startShotScript(info); return; }
      if (info.restart) {
        const rs = info.restart;
        if (rs.kind === "foul") this.startPlayFoul(rs.team, rs);
        else this.startOutLead(rs.kind, rs.team, rs, null);
        return;
      }
      if (!this.ballHeldBy(info.kuasa) && !(this.want && this.want.team === info.kuasa)) this.startTurnover(info.kuasa);
    }

    showFoul(info) {
      if (info && info.foul && !info.foul._shown) { info.foul._shown = true; if (this.onFoul) this.onFoul(info.foul); }
    }
    fireSk(info, fx) {
      if (!info || !info.skEvs) return;
      for (const e of info.skEvs) if (!e._shown) { e._shown = true; if (this.onSkill) this.onSkill(e, fx); }
    }
    fireCue(c) { if (c.fired) return; c.fired = true; c.tf = this.time; if (this.onSkill && c.ev) this.onSkill(c.ev, true); }
    reveal(info) {
      if (info && info.shot && !info._rev) { info._rev = true; this.showFoul(info); this.fireSk(info, false); this.onReveal(info); }
    }

    ballHeldBy(a) {
      const b = this.ball;
      if (b.mode === "held") return b.holder.t === a;
      if (b.mode === "flight") return !!b.f.receiver && b.f.receiver.t === a;
      if (b.mode === "loose") return b.loose.p.t === a;
      return false;
    }

    startTurnover(team) {
      this.want = { team, t: 0, rerouted: false };
      this.poss = team;
      if (this.forceOff && this.forceOff.team !== team) this.forceOff = null;
    }

    endScript() {
      const s = this.script;
      if (s) this.reveal(s.info);
      this.script = null;
      this.atkBoost = 0;
      this.clearOvr();
      this.nextPending();
    }

    /* Setelah satu kejadian selesai, menit berikutnya langsung berjalan; umpan-umpannya dimainkan lewat kuota (lihat applyMinute). */
    nextPending() {
      if (this.pending.length) this.applyMinute(this.pending.shift());
      else if (this.qPost > 0) { this.quota = this.qPost; this.qPost = 0; this.quotaTeam = this.poss; }
    }

    /* ---------------------------------------------------------------- satu langkah */
    /* Pose animasi satu pemain (dipakai gambar pixel): n = nama, dur = lama, f0 = progres awal (0..1) */
    setPose(p, n, dur, o) {
      if (!p) return;
      p.pose = Object.assign({ n, t: 0, dur, f0: 0 }, o || {});
    }

    advance(dt) {
      const n = Math.max(1, Math.ceil(dt / 0.04));
      const h = dt / n;
      for (let i = 0; i < n; i++) this.step(h);
      this.heatT += dt;
      if (this.heatT >= 0.5) {
        this.heatT = 0;
        for (const t of [0, 1]) for (const p of this.P[t]) {
          if (p.gone) continue;
          const gx = Math.min(20, Math.max(0, Math.floor((p.x / L) * 21))), gy = Math.min(13, Math.max(0, Math.floor((p.y / W) * 14)));
          this.heat[t][gy * 21 + gx]++;
        }
      }
    }

    /* ---------------------------------------------------------------- skill aktif: gaya gerak khas */
    cueStep(dt) {
      if ((!this.cue || this.cue.done) && this.cueQ.length) { this.cue = this.cueQ.shift(); this.cue.t0 = this.time; }
      const c = this.cue; if (!c || c.done) return;
      const p = this.P[c.ti].find((q) => q.name === c.name), b = this.ball;
      if (!p || p.gone || this.time - c.t0 > 16) { this.cueEnd(c, p); return; }
      const sid = c.sid, hold = b.mode === "held" && b.holder === p;
      if (["intercept", "anticipate", "jockey", "press_proven", "slide_tackle", "block"].includes(sid)) {          // bek merebut bola dari pembawa bola: hanya bila ia memang dekat dengan lawan yang membawa bola
        const h = b.holder;
        if (b.mode === "held" && h && h.t !== c.ti && h.slot !== "GK" && !this.script && Math.hypot(p.x - h.x, p.y - h.y) < 26) {
          p.ovr = { x: h.x, y: h.y, sp: 1.5, urgent: true }; p.boost = 1.5;
          if (Math.hypot(p.x - h.x, p.y - h.y) < 1.5) { this.fireCue(c); this.forceSlide = sid === "slide_tackle"; this.giveBall(p, true); this.forceSlide = false; this.cueEnd(c, p); }
        } else if (c.fired || (p.ovr && p.ovr.urgent && p.boost > 1)) { p.boost = 1; if (p.ovr && p.ovr.urgent) p.ovr = null; }
      } else if (["rapid", "quick_step", "dribel_lincah", "gamechanger", "trickster", "technical", "first_touch"].includes(sid)) {   // skill menggiring: menyala saat pemainnya memegang bola
        if (!c.fired && hold) this.fireCue(c);
        if (c.fired) {
          p.boost = ["rapid", "quick_step", "dribel_lincah", "gamechanger"].includes(sid) ? 1.5 : 1.2;
          if (sid === "trickster" && !c.used) { c.used = true; this.setPose(p, "jump", 0.5); }
          if (this.time - c.tf > 2.8) this.cueEnd(c, p);
        }
      } else if (sid === "stamina_super" || sid === "relentless") {        // menyala saat pemain sedang berlari kencang
        if (!c.fired && Math.hypot(p.vx, p.vy) > 3.4) this.fireCue(c);
        if (c.fired) { p.boost = 1.4; if (this.time - c.tf > 2.8) this.cueEnd(c, p); }
      } else if (sid === "bruiser" || sid === "enforcer") {
        if (hold && !c.used) {
          const o = this.P[1 - p.t].filter((q) => q.slot !== "GK").sort((q, r) => d2(q, p) - d2(r, p))[0];
          if (o && Math.hypot(o.x - p.x, o.y - p.y) < 5) { c.used = true; this.fireCue(c); o.stun = 1.2; this.setPose(o, "fall", 1.3, { f0: 0.05 }); this.cueEnd(c, p); }
        }
      } else if (sid === "aerial_fortress") {            // menyala saat ada bola lambung yang jatuh di dekatnya
        if (!c.used && b.mode === "flight" && b.f && b.f.hmax > 1.2 && !this.script && Math.hypot(p.x - b.f.x1, p.y - b.f.y1) < 16) { p.ovr = { x: b.f.x1, y: b.f.y1, sp: 1.2, urgent: true }; }
        if (!c.used && b.mode === "flight" && b.h > 0.6 && Math.hypot(p.x - b.x, p.y - b.y) < 5) { c.used = true; this.fireCue(c); this.setPose(p, "header", 0.9, { f0: 0.1 }); this.cueEnd(c, p); }
      } else if (sid === "far_throw" || sid === "footwork") {
        if (hold && p.slot === "GK" && !c.used) {
          c.used = true; this.fireCue(c);
          const mates = this.P[p.t].filter((q) => q.slot !== "GK");
          const q = sid === "far_throw" ? mates.sort((x, y) => depthOf(p.t, y.x) - depthOf(p.t, x.x))[0] : mates.filter((x) => x.slot !== "ST").sort((x, y) => d2(x, p) - d2(y, p))[0];
          if (q) {
            const dist = Math.hypot(q.x - p.x, q.y - p.y);
            this.caption(this.nm(p) + (sid === "far_throw" ? " melempar bola jauh ke depan" : " mengalirkan bola dengan kaki"), p.t, true);
            this.kick(p, q.x, q.y, { T: Math.max(0.6, dist / (sid === "far_throw" ? 22 : 16)), ease: 1.1, hmax: sid === "far_throw" ? Math.min(4.5, dist * 0.08) : 0, receiver: q, fx: SKFX[sid] || null, pose: sid === "far_throw" ? ["throw", 0.75, 0.33] : ["kick", 0.55, 0.3] });
          }
          this.cueEnd(c, p);
        }
      } else if (c.used) this.cueEnd(c, p);              // skill umpan: menyala di cuePass saat pemainnya benar-benar mengumpan
    }
    cueEnd(c, p) { c.done = true; if (p) { p.boost = 1; if (p.ovr && p.ovr.urgent) p.ovr = null; } }
    /* gaya umpan khas skill: dipakai passTo untuk umpan pertama sesudah skill aktif. */
    cuePass(h, q, dist) {
      const c = this.cue;
      if (!c || c.used || c.done || c.ti !== h.t || h.name !== c.name) return null;
      const sid = c.sid, dirA = dirOf(h.t), side = this.rng() < 0.5 ? -1 : 1;
      if (sid === "tiki_taka") { c.used = true; this.fireCue(c); this.tiki = { team: h.t, until: this.time + 9 }; return null; }
      if (sid === "incisive_pass" || sid === "playmaker") {
        c.used = true; this.fireCue(c); this.nextFx = SKFX[sid]; this.caption(this.nm(h) + " melepas umpan terobosan ke ruang kosong", h.t, true);
        this.passToSpot(h, q, { x: clamp(q.x + dirA * (sid === "playmaker" ? 5 : 8), 1.5, L - 1.5), y: clamp(q.y, 2, W - 2) }); return true;
      }
      const o = { receiver: q };
      if (sid === "whipped_pass") { o.curve = side * 4.5; o.hmax = 3.2; o.ease = 1.1; o.T = Math.max(0.9, dist / 17); }
      else if (sid === "long_ball_pass") { o.hmax = Math.min(5, 1.5 + dist * 0.09); o.ease = 1; o.T = Math.max(1.1, dist / 20); }
      else if (sid === "pinged_pass") { o.hmax = 0; o.ease = 1.5; o.T = Math.max(0.28, dist / 38); }
      else if (sid === "inventive") { o.curve = side * 3; o.hmax = 1.3; o.ease = 1.1; o.T = Math.max(0.7, dist / 18); }
      else return null;
      c.used = true; this.fireCue(c); o.fx = SKFX[sid];
      this.caption(this.nm(h) + { whipped_pass: " melepas umpan silang melengkung", long_ball_pass: " melambungkan bola panjang", pinged_pass: " mengirim umpan keras mendatar", inventive: " mengirim umpan tak terduga" }[sid], h.t, true);
      this.kick(h, clamp(q.x, 1.5, L - 1.5), clamp(q.y, 1.5, W - 1.5), o);
      return true;
    }

    step(dt) {
      if (this._shootout) {
        this.time += dt; this.dtS = dt;
        for (const t of [0, 1]) for (const p of this.P[t]) {
          if (p.pose && (p.pose.t += dt) >= p.pose.dur) p.pose = null;
        }
        this.shootoutStep(dt);
        for (const t of [0, 1]) for (const p of this.P[t]) this.move(p, dt);
        this.updateBall(dt);
        return;
      }
      this.cueStep(dt);
      this.time += dt; this.dtS = dt;
      if (this.recover > 0) this.recover -= dt;
      if (this.forceOff && !this.script && (this.forceOff.left -= dt) <= 0) this.forceOff = null;     // jebakan hanya berlaku saat permainan biasa
      for (const t of [0, 1]) for (const p of this.P[t]) {
        if (p.runT > 0) p.runT -= dt;
        if (p.reenter > 0) p.reenter -= dt;
        if (p.pose && (p.pose.t += dt) >= p.pose.dur) p.pose = null;
        if (p.sk && p.sk.stamina_super && p.stamina <= 45) p.aura = "yellow";
        else if (p.sk && p.sk.relentless && p.stamina <= 55) p.aura = "yellow_soft";
      }
      if (this.offQ.length && !this.script) this.applyOff();
      this.updateScript(dt);
      this.updateTurnover(dt);
      this.updateHolder(dt);
      // Penjaga anti-macet: pemain yang paling dekat berlari menjemput bola (bola tidak meluncur sendiri)
      if (!this.script && this.ball.mode === "static" && !this.want) {
        this._staticT = (this._staticT || 0) + dt;
        const team = this.poss != null ? this.poss : 0;
        const cand = this.P[team].filter((p) => p.slot !== "GK").sort((p, q) => d2(p, this.ball) - d2(q, this.ball))[0];
        if (cand) {
          cand.ovr = { x: this.ball.x, y: this.ball.y, sp: 1.15, urgent: true };
          if (Math.hypot(cand.x - this.ball.x, cand.y - this.ball.y) < 1.55) { this._staticT = 0; cand.ovr = null; this.giveBall(cand); }
          else if (this._staticT > 1.35) { this._staticT = 0; this.looseTo(cand, 6); }
        }
      } else {
        this._staticT = 0;
      }
      this.computeTargets();
      for (const t of [0, 1]) for (const p of this.P[t]) this.move(p, dt);
      this.updateBall(dt);
    }

    /* ---------------------------------------------------------------- bola */
    ps(p) {
      return this.PS[p.t][p.name] || (this.PS[p.t][p.name] = { sen: 0, pas: 0, ok: 0, rebut: 0, jarak: 0, lost: 0 });
    }
    getStats(t) { return this.PS[t]; }

    giveBall(p, steal) {
      const b = this.ball;
      const st = this.ps(p); st.sen++;
      if (steal && b.mode === "held" && b.holder && b.holder.t !== p.t) {
        this.ps(b.holder).lost++;                                                                   // dribel direbut = kehilangan bola
        const v = b.holder, dd = Math.hypot(v.x - p.x, v.y - p.y), sl = (this.forceSlide || this.rng() < 0.4) && dd < 3.5;
        if (sl) { this.setPose(p, "slide", 1.0, { f0: 0.12 }); this.setPose(v, "fall", 1.5, { f0: 0.05 }); }
        else this.setPose(p, "tackle", 0.5, { f0: 0.15 });
      }
      const lk = this.lastKick; this.lastKick = null;
      if (lk && lk.from !== p) {
        if (lk.from.t === p.t) { this.ps(lk.from).ok++; const pm = this.pmap[p.t]; if (pm.length < 600) pm.push([lk.x0, lk.y0, p.x, p.y]); }
        else st.rebut++;
      }
      if (steal) { st.rebut++; this.caption(this.nm(p) + " merebut bola", p.t); }
      // sentuhan pertama meredam laju bola datang (bola tidak langsung "tersedot" berhenti di kaki)
      b.dr = { vx: (b.vx || 0) * 0.3, vy: (b.vy || 0) * 0.3, cd: Math.hypot(p.vx, p.vy) > 2.5 ? 0 : 0.15, who: p };   // penerima yang sedang berlari langsung menyentuh bola ke depan
      b.mode = "held"; b.holder = p; b.f = null; b.h = 0; b.vh = 0;
      this.poss = p.t;
      p.holdT = 0;
      p.holdNeed = p.slot === "GK" ? this.r(2.4, 3.6) : this.r(0.35, 0.95) * (1.2 - 0.1 * ((this.tak ? this.tak[p.t].tempo : 3) - 3));
    }

    kick(from, x1, y1, o) {
      const b = this.ball;
      b.mode = "flight"; b.holder = null;
      if (from && !from.pose || (from && from.pose && from.pose.n !== "salto" && from.pose.n !== "header")) {
        if (o.pose) this.setPose(from, o.pose[0], o.pose[1], { f0: o.pose[2] || 0 });
        else if (from.slot === "GK") { const long = Math.hypot(x1 - b.x, y1 - b.y) > 26; if (long) this.setPose(from, "kick", 0.6, { f0: 0.3 }); else this.setPose(from, "throw", 0.75, { f0: 0.33 }); }
        else if (o.receiver || o.onArrive == null) this.setPose(from, "kick", 0.55, { f0: 0.3 });
      }
      // batas kecepatan realistis & fisika gravitasi 3D bola melambung
      const dd = Math.hypot(x1 - b.x, y1 - b.y), eas = o.ease || 1;
      o.T = Math.max(o.T, (dd * Math.max(1, eas)) / (o.hmax > 2 ? 26 : 34));
      const h0 = o.pose && (o.pose[0] === "header" || o.pose[0] === "salto") ? (o.pose[0] === "salto" ? 1.5 : 1.9) : b.h || 0;
      const hmax = o.hmax || 0;
      if (hmax > 0.9) {
        // Pastikan durasi udara selaras dengan percepatan gravitasi nyata (9.81 m/s^2)
        const tPhys = Math.sqrt((2 * Math.max(0.2, hmax - h0 * 0.5)) / 9.81) * 1.45;
        if (o.T < tPhys * 0.65) o.T = tPhys * 0.65;
      }
      const gEff = hmax > 0.05 ? Math.max(9.81, (8 * hmax) / (o.T * o.T)) : 9.81;
      const vz0 = hmax > 0.05 ? (-h0 / o.T) + 0.5 * gEff * o.T : 0;
      b.f = {
        h0,
        x0: b.x, y0: b.y, x1, y1, T: o.T, t: 0, ease: o.ease || 1, hmax, curve: o.curve || 0, g: gEff, vz0,
        receiver: o.receiver || null, passerTeam: from.t, onArrive: o.onArrive || null, noHome: !!o.noHome, fx: o.fx || this.nextFx || null,
      };
      this.nextFx = null;
      if (o.receiver && !o.noOffside && o.receiver.t === from.t && depthOf(from.t, o.receiver.x) > 0.5) b.f.snap = this.varSnap(from, o.receiver);
      this.stat.umpan++;
      if (this.onSfx) this.onSfx(o.receiver ? "pass" : "shot", o.receiver ? Math.min(1.6, Math.hypot(x1 - from.x, y1 - from.y) / 18 + 0.3) : 1);
      if (o.receiver) { this.ps(from).pas++; this.lastKick = { from, x0: from.x, y0: from.y }; o.receiver.lastFrom = from; if (!this.script && this.quota > 0 && from.t === this.quotaTeam) this.quota--; } else this.lastKick = null;     // tembakan bukan umpan
    }

    passTo(h, q, o) {
      o = o || {};
      const dist = Math.hypot(q.x - h.x, q.y - h.y);
      const sp = clamp(13 + dist * 0.6, 14, 26) * (o.fast ? 1.35 : 1) * (this.tiki && this.tiki.team === h.t && this.time < this.tiki.until ? 1.35 : 1);
      const T = Math.max(0.3, dist / sp);
      h.runT = dist > 8 ? this.r(1.2, 2.2) : 0;   // umpan lalu bergerak
      const gain = (q.x - h.x) * dirOf(h.t);
      if (dist > 30) this.caption(this.nm(h) + " mengirim bola panjang ke " + this.nm(q), h.t);
      else if (gain > 16 && dist > 16) this.caption(this.nm(h) + " memberi umpan terobosan ke " + this.nm(q), h.t);
      else if (this.rng() < 0.25) this.caption(this.nm(h) + " mengoper ke " + this.nm(q), h.t);
      if (this.cuePass(h, q, dist)) return;
      const lx = clamp(q.x + q.vx * T * 0.7, 1.5, L - 1.5);
      const ly = clamp(q.y + q.vy * T * 0.7, 1.5, W - 1.5);
      const reach = Math.hypot(lx - q.x, ly - q.y) / (this.maxSpeed(q) * 0.9);      // bola tidak boleh tiba jauh sebelum penerima
      this.kick(h, lx, ly, { T: Math.max(T, reach), ease: 1.35, hmax: dist > 25 ? Math.min(3.2, dist * 0.07) : 0, receiver: q });
    }

    /* Umpan terobosan ke ruang: bola menuju titik tujuan, penerima berlari ke sana (bola tidak mengejar dia). */
    passToSpot(h, q, spot) {
      const cu = this.cue;                                   // umpan di rangkaian serangan juga bisa memicu skill umpan pemiliknya
      if (cu && !cu.used && !cu.done && cu.ti === h.t && h.name === cu.name && ["incisive_pass", "playmaker", "whipped_pass", "long_ball_pass", "pinged_pass", "inventive"].includes(cu.sid)) {
        cu.used = true; this.fireCue(cu); this.nextFx = SKFX[cu.sid];
        this.caption(this.nm(h) + { incisive_pass: " melepas umpan terobosan", playmaker: " melepas umpan terobosan", whipped_pass: " melepas umpan melengkung", long_ball_pass: " melambungkan bola panjang", pinged_pass: " mengirim umpan keras", inventive: " mengirim umpan tak terduga" }[cu.sid], h.t, true);
      }
      const dist = Math.hypot(spot.x - h.x, spot.y - h.y);
      const reach = Math.hypot(spot.x - q.x, spot.y - q.y) / (this.maxSpeed(q) * 0.92);
      const T = clamp(Math.max(dist / 23, reach + 0.1, 0.5), 0.5, 3.2);
      this.kick(h, spot.x, spot.y, { T, ease: 1.2, hmax: dist > 18 ? Math.min(5, dist * 0.09) : 0, receiver: q, noHome: true });
    }

    updateBall(dt) {
      const b = this.ball;
      const prevX = b.x, prevY = b.y;
      if (b.mode !== "flight" && b.mode !== "held" && (b.vh || b.h > 0)) {      // gravitasi nyata 9.81 m/s^2 + pantulan realistis
        b.vh = (b.vh || 0) - 9.81 * dt;
        b.h += b.vh * dt;
        if (b.h <= 0) {
          b.h = 0;
          b.vh = Math.abs(b.vh) > 0.85 ? Math.abs(b.vh) * 0.55 : 0;
          if (b.mode === "loose" && b.loose) b.loose.v *= 0.94;
        }
      }
      if (b.mode === "held") {
        const h = b.holder;
        /* Dribel bersentuhan (tanpa magnet): bola didorong ke depan dengan kecepatan > pemain, menggelinding bebas
           sambil melambat karena gesekan rumput, lalu dikejar & disentuh lagi. Diam/pelan: bola ditahan lembut di kaki. */
        const v = Math.hypot(h.vx, h.vy);
        const dr = b.dr || (b.dr = { vx: 0, vy: 0, cd: 0, who: null });
        if (dr.who !== h) { dr.who = h; dr.vx = 0; dr.vy = 0; dr.cd = 0; }
        dr.cd -= dt;
        const rx = b.x - h.x, ry = b.y - h.y, along = rx * h.hx + ry * h.hy, side = -rx * h.hy + ry * h.hx;
        if (v > 1.3 && h.stun <= 0) {
          // bola dalam jangkauan langkah (≤1,6 m) tapi belum di depan: langsung dimainkan ke depan, tak pernah tertinggal
          if (along < 0.45 && Math.hypot(rx, ry) < (along < 0 ? (h.holdT < 0.3 ? 3.2 : 2.3) : 1.6) && dr.cd <= 0) {      // baru menerima: sentuhan pertama menjangkau lebih jauh
            // sentuhan: arahkan bola ke titik di depan jalur lari, sedikit lebih cepat dari pemain
            const px = h.x + h.hx * 1.3 - b.x, py = h.y + h.hy * 1.3 - b.y, pl = Math.hypot(px, py) || 1;
            const kick = v * (along < 0 ? 2.1 : 1.75) + 0.6 + Math.max(0, -along) * 2.2;     // bola di belakang/samping: sentuhan lebih kuat agar kembali di depan kaki
            dr.vx = (px / pl) * kick; dr.vy = (py / pl) * kick; dr.cd = 0.22;
          }
          const fr = Math.exp(-1.15 * dt);                                  // gesekan rumput saat menggelinding
          dr.vx *= fr; dr.vy *= fr;
          b.x += dr.vx * dt; b.y += dr.vy * dt;
          if (Math.abs(side) > 0.35) { const ks = Math.min(1, dt * 2.5) * (Math.abs(side) - 0.35) * Math.sign(side); b.x += h.hy * ks; b.y -= h.hx * ks; }
        } else {
          // pelan/diam: bola menggelinding sisa lajunya lalu berhenti di depan kaki (diredam, bukan ditempel)
          const fr = Math.exp(-6 * dt); dr.vx *= fr; dr.vy *= fr;
          const near = along > -0.2 && Math.hypot(rx, ry) < 0.9;           // hanya diredam di kaki bila bola memang di depan kaki
          const tx = h.x + h.hx * 0.5, ty = h.y + h.hy * 0.5, k = near ? Math.min(1, dt * 4) : 0;
          b.x += dr.vx * dt + (tx - b.x) * k; b.y += dr.vy * dt + (ty - b.y) * k;
        }
        const lx = b.x - h.x, ly = b.y - h.y, ld = Math.hypot(lx, ly), lmax = 2.4;
        if (ld > lmax) { dr.vx *= 0.5; dr.vy *= 0.5; }   // terlalu jauh: bola tidak ditarik, pemain yang mengejar (lihat dribbleTarget)
        b.x = clamp(b.x, 0.3, L - 0.3); b.y = clamp(b.y, 0.3, W - 0.3); b.h = 0;
      } else if (b.mode === "loose") {
        /* bola lepas: bergulir searah tendangan lalu melambat (gesekan), tetap memantul sesuai gravitasi. */
        const lp = b.loose;
        lp.t += dt; lp.rt -= dt;
        if (lp.p.gone || lp.p.off) {
          const cand = this.P[lp.p.t].filter((q) => !q.gone).sort((q1, q2) => d2(q1, b) - d2(q2, b))[0]
            || this.P[this.poss].filter((q) => !q.gone)[0];
          if (cand) lp.p = cand;
        }
        if ((!lp.fixed || lp.free) && lp.rt <= 0) {
          lp.rt = 0.15;
          const tm = lp.p.t, bx = depthOf(tm, b.x) < 0.14;
          let best = lp.p, bd = Math.hypot(lp.p.x - b.x, lp.p.y - b.y);
          for (const q of this.P[tm]) {
            if (q.slot === "GK" && !bx && q !== lp.p) continue;
            const dd = Math.hypot(q.x - b.x, q.y - b.y);
            if (dd < bd - 0.6) { best = q; bd = dd; }
          }
          lp.p = best;
        }
        const p = lp.p, dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy);
        if (d < 1.0 && b.h < 1.8) { this.giveBall(p, lp.steal); return; }
        if (lp.t > (lp.free ? 12 : 5.8)) { b.x = clamp(p.x + p.hx * 0.6, 0.5, L - 0.5); b.y = clamp(p.y + p.hy * 0.6, 0.5, W - 0.5); b.h = 0; b.vh = 0; this.giveBall(p, lp.steal); return; }
        lp.v *= Math.exp(-1.1 * dt);                                   // gesekan rumput
        let sp = lp.v;
        if (lp.free) {                                                  // bola bebas: hanya gesekan, pemain yang datang menjemput
          if (lp.t > 9) { lp.free = false; }
        } else if (d < 2.2) {                                                  // sangat dekat: pemain menjangkau bola (koreksi kecil, bukan magnet)
          const k = Math.min(1, dt * 2.5);
          lp.dx += (dx / d - lp.dx) * k; lp.dy += (dy / d - lp.dy) * k;
          const l = Math.hypot(lp.dx, lp.dy) || 1; lp.dx /= l; lp.dy /= l;
          sp = Math.max(sp, 1.2);
        } else if (lp.t > 4.5) { lp.dx = dx / d; lp.dy = dy / d; sp = Math.max(sp, 4); }   // pengaman anti-macet
        if (sp > 0.35 || (!lp.free && d < 2.2)) { b.x = clamp(b.x + lp.dx * sp * dt, 0.5, L - 0.5); b.y = clamp(b.y + lp.dy * sp * dt, 0.5, W - 0.5); }
      } else if (b.mode === "static" && !this.script && !this.want) {
        const tm = this.poss != null ? this.poss : 0;
        const near = this.P[tm].filter((q) => q.slot !== "GK").sort((q1, q2) => d2(q1, b) - d2(q2, b))[0];
        if (near && Math.hypot(near.x - b.x, near.y - b.y) < 1.2 && b.h < 1.8) { this.giveBall(near); return; }
      } else if (b.mode === "flight") {
        const f = b.f;
        if (false && f.receiver && !f.noHome) {          // dimatikan: bola di udara tidak boleh berbelok mengejar penerima (efek magnet)
          const rem = Math.max(0, f.T - f.t);
          const k = clamp(dt * 5, 0, 1);
          if (f.ox === undefined) { f.ox = f.x1; f.oy = f.y1; }
          let nx = f.x1 + (clamp(f.receiver.x + f.receiver.vx * rem * 0.6, 1, L - 1) - f.x1) * k;
          let ny = f.y1 + (clamp(f.receiver.y + f.receiver.vy * rem * 0.6, 1, W - 1) - f.y1) * k;
          const dd = Math.hypot(nx - f.ox, ny - f.oy);                 // bola tidak boleh 'tersedot': simpangan maks 2.2 m dari tujuan awal
          if (dd > 2.2) { nx = f.ox + (nx - f.ox) * 2.2 / dd; ny = f.oy + (ny - f.oy) * 2.2 / dd; }
          f.x1 = nx; f.y1 = ny;
        }
        if (f.receiver) {          // penerima belum bisa sampai tepat waktu: bola diperlambat, jangan menunggu dikejar
          const rc = f.receiver, need = Math.hypot(rc.x - f.x1, rc.y - f.y1) / (this.maxSpeed(rc) * 0.95);
          const gap = need - (f.T - f.t) + 0.05; if (gap > 0 && (f.ext || 0) < 1.4) { const add = Math.min(gap, 0.4 * dt); f.T += add; f.ext = (f.ext || 0) + add; }
        }
        f.t += dt;
        const u = clamp(f.t / f.T, 0, 1);
        const e = f.hmax > 1.2 ? u : 1 - Math.pow(1 - u, f.ease);
        let tx = lerp(f.x0, f.x1, e), ty = lerp(f.y0, f.y1, e);
        if (f.curve) { const ddx = f.x1 - f.x0, ddy = f.y1 - f.y0, ln = Math.hypot(ddx, ddy) || 1, off = f.curve * 4 * e * (1 - e); tx += (-ddy / ln) * off; ty += (ddx / ln) * off; }   // lengkung ke samping
        const sx = tx - b.x, sy = ty - b.y, sl = Math.hypot(sx, sy), mxs = 38 * dt;   // bola tidak boleh melompat: maks ~38 m/s
        if (sl > mxs) { b.x += (sx / sl) * mxs; b.y += (sy / sl) * mxs; } else { b.x = tx; b.y = ty; }
        // Tinggi bola mengikuti kinematika gravitasi nyata h(t) = h0*(1-u) + 4*hmax*u*(1-u)
        if (f.g && f.hmax > 0.05) {
          const tCur = u * f.T;
          const hGrav = (f.h0 || 0) + (f.vz0 || 0) * tCur - 0.5 * f.g * tCur * tCur;
          b.h = Math.max(0, hGrav);
        } else {
          b.h = Math.max(0, f.hmax * 4 * u * (1 - u) + (f.h0 || 0) * (1 - u));
        }
        if (u >= 1 && Math.hypot(f.x1 - b.x, f.y1 - b.y) > 0.25 && f.t < f.T + 2.5) f.t = f.T;             // belum sampai: lanjut meluncur
        else if (u >= 1) {
          b.x = f.x1; b.y = f.y1; b.h = 0;
          if (f.hmax > 0.6) {
            const vzLand = f.g ? Math.abs((f.vz0 || 0) - f.g * f.T) : (4 * f.hmax) / Math.max(0.4, f.T);
            b.vh = Math.min(6.2, vzLand * 0.52);                 // pantulan alami mengikuti energi jatuh gravitasi
          }
          const rc = f.receiver, cb = f.onArrive;
          b.mode = "static"; b.f = null;
          if (rc && f.snap) this.lastSnap = { snap: f.snap, name: rc.name, time: this.time };
          if (f.offside && rc) { this.callOffside(rc, f.snap); return; }
          if (rc) {
            if (Math.hypot(rc.x - b.x, rc.y - b.y) > 2.2) {                                  // penerima belum sampai: bola meneruskan arah jatuhnya & melambat, penerima yang mengejar
              const fdx = f.x1 - f.x0, fdy = f.y1 - f.y0, fl = Math.hypot(fdx, fdy) || 1;
              const vland = clamp(fl / Math.max(0.3, f.T) * (f.hmax > 0.6 ? 0.35 : 0.5), 1.5, 9);
              this.looseTo(rc, vland, !!this.script);
              b.loose.dx = fdx / fl; b.loose.dy = fdy / fl; b.loose.free = true;
            }
            else { this.giveBall(rc); }
          }
          if (cb) cb();
        }
      }
      if (dt > 0) {
        b.vx = (b.x - prevX) / dt;
        b.vy = (b.y - prevY) / dt;
        b.spin = (b.spin || 0) + Math.hypot(b.x - prevX, b.y - prevY) / 0.11;
      }
    }

    /* ---------------------------------------------------------------- merebut bola */
    pursuers(team) {
      const b = this.ball;
      return this.P[team]
        .filter((p) => p.slot !== "GK" || depthOf(team, b.x) < 0.14)
        .sort((p, q) => d2(p, b) - d2(q, b))
        .slice(0, 2);
    }

    updateTurnover(dt) {
      const w = this.want;
      if (!w) return;
      w.t += dt;
      const b = this.ball;
      if (b.mode === "held" && (b.holder.t === w.team || b.holder.slot === "GK")) { this.want = null; return; }
      if (b.mode === "flight") {
        if (w.cut == null) w.cut = this.rng() < 0.3;                 // sebagian besar umpan sampai dulu, baru penerimanya ditekel
        if (w.cut && b.f.receiver && !w.rerouted && b.f.receiver.t !== w.team) {
          const dest = { x: b.f.x1, y: b.f.y1 };
          const ic = this.P[w.team].filter((p) => p.slot !== "GK").sort((p, q) => d2(p, dest) - d2(q, dest))[0];
          if (ic && Math.hypot(ic.x - dest.x, ic.y - dest.y) < 7) b.f.receiver = ic;
          w.rerouted = true;
        }
        return;
      }
      const near = this.pursuers(w.team)[0];
      if (!near) return;
      if (w.t > 3.4 && !w.forced && Math.hypot(near.x - b.x, near.y - b.y) >= 1.4) {
        // pemegang kehilangan bola karena sentuhan buruk: bola lepas dan bergulir ke pengejar
        w.forced = true;
        const old = b.mode === "held" ? b.holder : null;
        if (old && old.t !== w.team) { old.stun = 0.5; old.vx *= 0.3; old.vy *= 0.3; }
        this.looseTo(near, 7.5); b.loose.steal = true;
        return;
      }
      if (b.mode === "loose" && b.loose.p.t === w.team) return;                // bola sudah bergulir ke tim yang dituju
      if (Math.hypot(near.x - b.x, near.y - b.y) < 1.4) {
        const old = b.mode === "held" ? b.holder : null;
        if (old && old.t !== w.team && !w.duel) {
          // tekel: bola terlepas sebentar, pemegang lama terhuyung, penekel merebutnya
          w.duel = true;
          const foul = false, edge = false;
          if (!this.script && (foul || (edge && this.rng() < 0.5))) {
            this.want = null;
            this.startRestart(foul ? "foul" : "lempar", foul ? old.t : w.team, { x: old.x, y: edge && !foul ? (old.y < CY ? 0 : W) : old.y }, near);
            this.stat.rebut++;
            return;
          }
          const k = Math.hypot(near.x - old.x, near.y - old.y) || 1;
          const lx = clamp(old.x + (near.x - old.x) / k * 2.2 + old.hx * 1.2, 1, L - 1), ly = clamp(old.y + (near.y - old.y) / k * 2.2, 1, W - 1);
          b.x = old.x; b.y = old.y;
          this.kick(old, lx, ly, { T: 0.55, ease: 1.6, receiver: near, noHome: true });
          this.stat.umpan--; this.ps(old).pas--;
          old.vx *= 0.1; old.vy *= 0.1; old.stun = 0.7; this.flash = { x: old.x, y: old.y, t: this.time };
          this.stat.rebut++;
          this.want = null;
          return;
        }
        this.giveBall(near, !!old && old.t !== near.t);
        if (old) { old.vx *= 0.3; old.vy *= 0.3; }
        this.stat.rebut++;
        this.want = null;
      }
    }

    /* ---------------------------------------------------------------- keputusan pemegang bola */
    updateHolder(dt) {
      const b = this.ball;
      if (b.mode !== "held") return;
      const h = b.holder;
      h.holdT += dt;
      if (this.script && this.script.hold) return;
      if (this.want && this.want.team !== h.t && this.want.t < 2.2) return;   // sedang ditekan: jaga bola sebentar lalu oper
      // lawan sudah menempel (< 2,6 m): putuskan lebih cepat, jangan menunggu ditekel
      const tight = h.slot !== "GK" && this.P[1 - h.t].some((o) => o.slot !== "GK" && Math.hypot(o.x - h.x, o.y - h.y) < 2.6);
      const need = Math.min(1.6, h.holdNeed * 0.78) + (this.quota > 0 || h.slot === "GK" ? 0 : 0.45);
      if (h.slot !== "GK" && h.holdT >= 2.6) { this.decidePass(h, true); return; }       // batas keras: tidak boleh memegang bola berlama-lama
      if (h.holdT >= (tight ? Math.min(need, 0.45) : need)) this.decidePass(h, tight && h.holdT >= 0.9);
    }

    /* Distribusi kiper: pilih penerima yang benar-benar bebas (jarak lawan & jalur umpan), sesuai peran kiper. */
    gkDistribute(h) {
      const t = h.t, opp = this.P[1 - t], mode = (h.role && h.role.dist) || "seimbang";
      const DEF = ["CB", "LB", "RB", "LWB", "RWB", "SW"], WIDE = ["LB", "RB", "LWB", "RWB", "LM", "RM"], FWD = ["ST", "CF", "False Nine", "LW", "RW", "CAM"];
      const cand = [];
      for (const q of this.P[t]) {
        if (q === h) continue;
        const dist = Math.hypot(q.x - h.x, q.y - h.y);
        if (dist < 6) continue;
        let od = 99, lane = 99;
        for (const o of opp) { od = Math.min(od, Math.hypot(o.x - q.x, o.y - q.y)); lane = Math.min(lane, distSeg(o.x, o.y, h.x, h.y, q.x, q.y)); }
        const safe = clamp(od / 8, 0, 1.2) + clamp((lane - 1.5) / 4, -1, 1);
        const isDef = DEF.includes(q.slot), isWide = WIDE.includes(q.slot), isFwd = FWD.includes(q.slot);
        let s;
        if (mode === "bek") { if (!isDef || dist > 38) continue; s = 2 * safe + (q.slot === "CB" ? 0.3 : 0); }
        else if (mode === "sayap") { if (!isWide || dist > 46) continue; s = 2 * safe + 0.01 * dist; }
        else if (mode === "jauh") { if (!isFwd || dist < 28) continue; s = 1 + (q.role.terima || 0) + 0.8 * clamp(od / 6, 0, 1) - (lane < 2 ? 0.6 : 0) + this.r(0, 0.3); }
        else { if (dist > 46) continue; s = 1.6 * safe + (isDef ? 0.7 : 0) + (isWide ? 0.3 : 0) - (dist > 26 ? 0.05 * (dist - 26) : 0) - (isFwd ? 0.6 : 0) + this.r(0, 0.3); }
        cand.push({ q, s, safe, od, dist });
      }
      cand.sort((x, y) => y.s - x.s);
      let best = cand[0];
      if (!best || (mode !== "jauh" && best.safe < 0.1)) {                    // semua opsi pendek dijaga: tendang jauh ke penyerang yang paling bebas
        const far = this.P[t].filter((q) => q !== h && FWD.includes(q.slot) && Math.hypot(q.x - h.x, q.y - h.y) > 28)
          .map((q) => ({ q, od: Math.min(...opp.map((o) => Math.hypot(o.x - q.x, o.y - q.y))) })).sort((x, y) => y.od - x.od)[0];
        if (h.holdT < 3.2 && cand.length) best = cand[0];                          // masih ada waktu: pilih opsi pendek terbaik
        else if (far) best = { q: far.q };
        else if (!best) { if (h.holdT < 6) { h.holdNeed = h.holdT + 0.5; return; } best = { q: this.P[t].filter((q) => q !== h).sort((x, y) => Math.hypot(y.x - h.x, y.y - h.y) - Math.hypot(x.x - h.x, x.y - h.y))[0] }; }
      }
      this.caption(this.nm(h) + (mode === "jauh" || best.dist > 34 ? " menendang bola jauh" : " membuka serangan dari belakang"), t);
      this.passTo(h, best.q);
    }

    decidePass(h, force) {
      if (h.slot === "GK") { this.gkDistribute(h); return; }
      const t = h.t, fwd = dirOf(t), opp = this.P[1 - t];
      const dep = depthOf(t, h.x);
      const tak = (this.tak && this.tak[t]) || {};
      const fokus = tak.fokus_serang || "seimbang";
      const gaya = tak.gaya_umpan || "campuran";
      // Jika punya instruksi Tembak di Kotak dan sudah di dalam/depan kotak penalti, jangan umpan mundur!
      if (!force && h.holdT < 1.8 && h.inst && h.inst.tembak_mode === "tembak_kotak" && dep >= 0.80) {
        const tgtAhead = this.P[t].find((q) => q !== h && q.isTarget && depthOf(t, q.x) >= dep && !this.isOffside(h, q));
        if (!tgtAhead) { h.holdNeed = h.holdT + 0.55; return; }
      }
      const zt = this.zt && this.zt.team === t ? this.zt.z : null;
      const kz = zt == null ? 1 : clamp(1 + 5 * (zt - dep), 0.35, 3.0);     // tertinggal dari zona = lebih berani maju
      const hi = h.slot === "GK" ? 50 : gaya === "bola_panjang" ? 45 : zt != null && zt - dep > 0.2 ? 40 : 30;
      let best = null, bs = -1e9, bestOff = false, bo = null, cq = null;
      const pressedH = opp.some((o) => Math.hypot(o.x - h.x, o.y - h.y) < 5);
      for (const q of this.P[t]) {
        if (q === h) continue;
        if (q.slot === "GK" && dep > 0.38) continue;
        const dist = Math.hypot(q.x - h.x, q.y - h.y);
        if (dist < (force ? 3.5 : 5) || dist > hi) continue;
        let od = 99, lane = 99;
        for (const o of opp) {
          od = Math.min(od, Math.hypot(o.x - q.x, o.y - q.y));
          lane = Math.min(lane, distSeg(o.x, o.y, h.x, h.y, q.x, q.y));
        }
        const prog = ((q.x - h.x) * fwd) / 25;
        let s = 0.6 * prog * kz + 0.9 * clamp(od / 9, 0, 1) - (lane < 2.2 ? (2.2 - lane) * 0.5 : 0)
          - 0.09 * Math.abs(dist - 11) * (kz > 1.6 ? 0.5 : 1) + q.role.support * 0.25 + this.r(0, 0.4);
        if (gaya === "pendek") s += dist <= 16 ? 0.45 : -0.06 * (dist - 16);
        else if (gaya === "langsung" || gaya === "bola_panjang") s += prog > 0.2 ? 0.5 : 0;
        else if (dist > 22) s -= (dist - 22) * 0.07;                                              // bola panjang hanya bila perlu
        const lq = latOf(t, q.y);
        if (fokus === "sayap" && (lq < 0.28 || lq > 0.72)) s += 0.65;
        else if (fokus === "sayap_kiri" && lq < 0.35) s += 0.9;
        else if (fokus === "sayap_kanan" && lq > 0.65) s += 0.9;
        else if (fokus === "tengah" && lq >= 0.28 && lq <= 0.72) s += 0.65;
        if (h.lastFrom === q && !pressedH) s -= 0.45;                                         // jangan ping-pong dengan pengumpan tadi
        if (pressedH && dist < 18 && od > 5) s += 0.5;                                        // ditekan: oper ke rekan bebas terdekat
        if (q.role.terima && dist > 13) s += q.role.terima;                                   // Target Man: dicari lewat umpan panjang
        if (q.role.terobos && prog > 0.5 && lane > 3.5 && od > 4) s += q.role.terobos;      // Pemburu Gol: dicari lewat bola terobosan
        // Fokus umpan utama (mis. selalu suplay bola ke Haaland!)
        if (q.isTarget) {
          s += 2.3 + (h.inst && h.inst.tembak_mode === "umpan_dulu" ? 1.1 : 0) + (prog > 0 ? 0.5 : 0);
        }
        if (q.slot === "GK") s -= 0.5;
        else if (this.cue && !this.cue.done && !this.cue.fired && this.cue.ti === t && q.name === this.cue.name) s += 1.7;   // bola dialirkan ke pemain yang skill-nya sedang menunggu momen
        const dq = depthOf(t, q.x);
        if (dep > 0.7 && dq < dep - 0.02) s -= (force ? 0.6 : 1.8) + (dq < dep - 0.12 ? (force ? 0.8 : 2.4) : 0);   // di depan gawang jangan umpan mundur (kecuali terdesak)
        if (dq > 0.85 && !q.isTarget) s -= 1.1;
        const off = this.isOffside(h, q);
        if (!off && lane > 1.3 && q.slot !== "GK" && this.cue && !this.cue.done && !this.cue.fired && this.cue.ti === t && q.name === this.cue.name && this.cue.sid !== "far_throw" && this.cue.sid !== "footwork") cq = q;
        if (off) { s -= 1.4; if (!bo || s > bo.s) bo = { q, s }; }
        if (s > bs) { bs = s; best = q; bestOff = off; }
      }
      const scriptShot = !!(this.script && this.script.info && this.script.info.shot);
      if (!scriptShot && bo && this.forceOff && this.forceOff.team === t) { best = bo.q; bestOff = true; }   // jebakan offside terjadi (hanya open play)
      if (cq && !(!scriptShot && bo && this.forceOff && this.forceOff.team === t)) { best = cq; bestOff = false; }   // skill pemain ini menunggu pegang bola: bola dialirkan kepadanya
      if (!best && force) {                                                                  // terdesak: oper ke rekan dengan jalur paling aman
        let bl = -1;
        for (const q of this.P[t]) {
          if (q === h || q.slot === "GK" || this.isOffside(h, q)) continue;
          const dist = Math.hypot(q.x - h.x, q.y - h.y);
          if (dist < 3 || dist > 40) continue;
          let lane = 99; for (const o of opp) lane = Math.min(lane, distSeg(o.x, o.y, h.x, h.y, q.x, q.y));
          const sc = lane - dist * 0.04;
          if (sc > bl) { bl = sc; best = q; }
        }
        bestOff = false;
      }
      if (!best) { h.holdNeed = h.holdT + 0.5; return; }
      this.passTo(h, best);
      if (!scriptShot && bestOff && this.ball.f) { this.ball.f.offside = true; this.forceOff = null; }
    }

    /* Penggiring menghindari bek yang menutup jalur dan mencari ruang kosong di depannya. */
    dribbleTarget(p) {
      const t = p.t, dir = dirOf(t);
      if (p.slot === "GK") { p.tx = p.x; p.ty = p.y; p.spf = 0; return; }
      const bb = this.ball;
      if (bb.holder === p) {
        const rx = bb.x - p.x, ry = bb.y - p.y, bd = Math.hypot(rx, ry);
        if (bd > 1.8) { p.tx = bb.x; p.ty = bb.y; p.spf = 0.9; p.urgent = true; return; }   // bola di belakang/menjauh: pemain berbalik menjemputnya
      }
      const opp = this.P[1 - t];
      const dep = depthOf(t, p.x);
      let evX = 0, evY = 0;
      for (const o of opp) {
        if (o.slot === "GK") continue;
        const dx = p.x - o.x, dy = p.y - o.y, dd = Math.hypot(dx, dy);
        if (dd < 8.5 && dd > 0.05) {
          const w = ((8.5 - dd) / 8.5) * 4.5;
          evX += (dx / dd) * w;
          evY += (dy / dd) * w;
        }
      }
      const wide = Math.abs(p.anchor.l - 0.5) > 0.28;
      const step = p.anchor.d < 0.35 ? 3.5 : 7.0;
      const boxCap = (p.inst && p.inst.tembak_mode === "tembak_kotak") || p.isTarget ? 0.86 : 0.80;
      const lim = toX(t, boxCap);
      let tx = p.x + dir * step + evX * 0.4;
      tx = dir > 0 ? Math.min(tx, Math.max(lim, p.x)) : Math.max(tx, Math.min(lim, p.x));
      let ty = wide && dep < 0.72 ? p.y : p.y + (CY - p.y) * (dep > 0.70 ? 0.26 : 0.12);
      ty += evY * 1.1;
      // sudah di batas giring (depan kotak) atau terhimpit: geser menyamping ke ruang kosong, jangan mematung
      if (Math.hypot(tx - p.x, ty - p.y) < 2.5) {
        if (!p.cutDir || this.time > (p.cutUntil || 0)) {
          const sideFree = (sgn) => { let m = 99; for (const o of opp) if (o.slot !== "GK") m = Math.min(m, Math.hypot(o.x - p.x, o.y - (p.y + sgn * 5))); return m; };
          p.cutDir = sideFree(1) >= sideFree(-1) ? 1 : -1;
          if (p.y + p.cutDir * 5 > W - 4 || p.y + p.cutDir * 5 < 4) p.cutDir = -p.cutDir;
          p.cutUntil = this.time + 1.2;
        }
        tx = p.x + dir * 0.6 + evX * 0.3;
        ty = p.y + p.cutDir * 4.5 + evY * 0.6;
      }
      p.tx = clamp(tx, 2, L - 2);
      p.ty = clamp(ty, 3, W - 3);
      p.spf = p.anchor.d < 0.35 ? 0.66 : 0.84;
    }

    /* ---------------------------------------------------------------- tugas tiap pemain */
    computeTargets() {
      const b = this.ball;
      const holder = b.mode === "held" ? b.holder : null;
      const recv = b.mode === "flight" && b.f.receiver ? b.f.receiver : null;
      const gkHold = holder && holder.slot === "GK" ? holder : null;
      const pur = this.want ? this.pursuers(this.want.team) : [];
      const DEF_SET = new Set(["CB", "SW", "LB", "RB", "LWB", "RWB"]);
      const ATT_SET = new Set(["ST", "CF", "False Nine", "LW", "RW"]);
      for (const t of [0, 1]) {
        const dir = dirOf(t);
        const inP = this.poss === t;
        const bdep = depthOf(t, b.x), bl = latOf(t, b.y);
        // tim penguasa bola naik bertahap mengikuti zona serangan
        const dep = inP && this.zt && this.zt.team === t ? Math.max(bdep, lerp(bdep, this.zt.z, 0.7)) : bdep;
        this.lineRef = this.lineRef || [[dep, dep, dep], [dep, dep, dep]];
        const TAU = [4.0, 2.8, 1.8], LR = this.lineRef[t];
        for (let k = 0; k < 3; k++) LR[k] += (dep - LR[k]) * Math.min(1, (this.dtS || 0.016) / TAU[k]);
        const shp = (k) => ({ atk: smooth(0.30, 0.88, LR[k]), dfn: smooth(0.62, 0.12, LR[k]),
          sP: clamp(0.82 * (LR[k] - 0.45), -0.10, 0.28), sD: clamp(0.75 * (LR[k] - 0.55), -0.28, 0.08) });
        const SH = [shp(0), shp(1), shp(2)];
        const od = this.P[1 - t].map((o) => depthOf(t, o.x)).sort((x, y) => y - x);
        const offLine = od[1] === undefined ? 1 : od[1];
        const bdepAttackRef = bdep;
        const field = this.P[t].filter((p) => p.slot !== "GK");
        const rank = new Map();
        field.slice().sort((p, q) => d2(p, b) - d2(q, b)).forEach((p, i) => rank.set(p, i));
        const rankOpp = rank;

        // Tentukan maksimal 1 presser utama + 1 cover (ketika bertahan) & 2 opsi umpan segitiga terdekat (ketika menguasai bola)
        let presser = null, cover = null;
        if (!inP && field.length) {
          presser = field.slice().sort((p, q) => {
            const wp = (DEF_SET.has(p.slot) && bdep > 0.36 ? 1.55 : 1.0) * d2(p, b);
            const wq = (DEF_SET.has(q.slot) && bdep > 0.36 ? 1.55 : 1.0) * d2(q, b);
            return wp - wq;
          })[0];
          cover = field.filter((p) => p !== presser).sort((p, q) => {
            const gp = depthOf(t, p.x) < bdep ? 0.7 : 1.4;
            const gq = depthOf(t, q.x) < bdep ? 0.7 : 1.4;
            return d2(p, b) * gp - d2(q, b) * gq;
          })[0] || null;
        }
        const supShort = inP ? field.filter((p) => p !== holder && !ATT_SET.has(p.slot) && d2(p, b) < 28 * 28).sort((p, q) => d2(p, b) - d2(q, b)).slice(0, 2) : [];
        const tak = (this.tak && this.tak[t]) || {};
        const sty = this.sty ? this.sty[t] : STYLE.seimbang;
        const backLineBase = clamp(Math.min(bdep - 0.11, 0.25 + LR[0] * 0.36) + (sty.line + ((tak.garis || 3) - 3) * 0.03) * 0.7, 0.09, 0.54);

        for (const p of this.P[t]) {
          p.urgent = false; p.spf = 1;
          const r = p.role, a = p.anchor;
          if (holder === p && p.slot !== "GK") {
            // pembawa bola tidak boleh lari meninggalkan bolanya (juga saat mengikuti skrip): kejar bola dulu
            const rx = b.x - p.x, ry = b.y - p.y, bd = Math.hypot(rx, ry);
            if (bd > 2.3) { p.tx = b.x + rx / bd * 0.3; p.ty = b.y + ry / bd * 0.3; p.urgent = true; p.spf = 1; continue; }
          }
          if (p.ovr) {
            p.tx = p.ovr.x; p.ty = p.ovr.y; p.urgent = !!p.ovr.urgent;
            p.spf = p.ovr.sp == null ? 1 : p.ovr.sp;
            continue;
          }
          if (gkHold && p.t !== gkHold.t && p.slot !== "GK") {
            const lim = toX(p.t, 0.5);
            p.tx = dirOf(p.t) > 0 ? Math.min(p.x, lim) : Math.max(p.x, lim); p.tx = lerp(p.tx, toX(p.t, 0.45), 0.5); p.ty = p.y; p.spf = 0.8; p.urgent = true; continue;
          }
          if (p.reenter > 0) { p.tx = clamp(p.x, 3, L - 3); p.ty = p.y < CY ? 4 : W - 4; p.urgent = true; p.spf = 0.8; continue; }
          if (this.recover > 0) { const k = this.kickPos(p); p.tx = k.x; p.ty = k.y; p.urgent = true; continue; }
          if (holder === p) { this.dribbleTarget(p); continue; }
          if (p.runT > 0 && inP && p.slot !== "GK" && recv !== p) {
            const d0 = depthOf(t, p.x);
            p.tx = clamp(p.x + dir * 10, 2, L - 2); p.ty = clamp(p.y + (CY - p.y) * 0.18, 3, W - 3);
            const lx = toX(t, offLine - 0.012);                                   // jaga tetap onside saat lari ke ruang kosong
            p.tx = dir > 0 ? Math.min(p.tx, Math.max(lx, p.x)) : Math.max(p.tx, Math.min(lx, p.x));
            if (d0 > 0.85) { p.tx = p.x; p.runT = 0; }
            p.spf = 0.9; continue;
          }
          if (recv === p) { p.tx = b.f.x1; p.ty = b.f.y1; p.urgent = true; continue; }
          if (b.mode === "loose" && b.loose.p === p) { p.tx = b.x; p.ty = b.y; p.urgent = true; continue; }
          if (b.mode === "loose" && !this.script && p.slot !== "GK" && p.t !== b.loose.p.t && rankOpp && rankOpp.get(p) === 0 && d2(p, b) < 18 * 18) { p.tx = b.x; p.ty = b.y; p.urgent = true; continue; }   // lawan terdekat ikut berebut bola lepas
          if ((b.mode === "loose" || b.mode === "static") && !this.script && rank.get(p) === 0) { p.tx = b.x; p.ty = b.y; p.urgent = true; continue; }
          if (pur.includes(p)) { p.tx = b.x; p.ty = b.y; p.urgent = true; continue; }
          if (p.slot === "GK") {
            const dIn = t === 0 ? 1 : -1, gx = t === 0 ? 0 : L;
            let sweep = inP ? clamp((dep - 0.35) / 0.5, 0, 1) * 6.5 : clamp((dep - 0.5) / 0.5, 0, 1) * 2.5;
            if (p.sk && p.sk.rush_out && !inP) sweep += p.sk.rush_out * 1.2 * clamp((0.6 - dep) / 0.35, 0, 1);
            p.tx = gx + dIn * (2.2 + sweep);
            p.ty = CY + clamp((b.y - CY) * 0.3, -6.2, 6.2);
            continue;
          }

          const sh = SH[a.d < 0.36 ? 0 : a.d < 0.55 ? 1 : 2], atk = sh.atk, dfn = sh.dfn, sP = sh.sP, sD = sh.sD;
          const gm = (p.inst && p.inst.gerak_mode) || "normal";
          const pushAdj = gm === "tetap_belakang" ? -0.1 : gm === "ikut_serang" ? 0.14 : 0;
          const runK = gm === "tetap_belakang" ? 0 : gm === "ikut_serang" ? Math.max(r.run, 0.75) : r.run;
          const boxK = gm === "tetap_belakang" ? 0 : gm === "ikut_serang" ? Math.max(r.box, 0.6) : r.box;
          const pressK = gm === "tekan_ketat" ? Math.max(r.press, 0.85) : r.press;
          const pScale = tak.pressing === "tinggi" ? 1.32 : tak.pressing === "rendah" ? 0.75 : 1.0;
          let d, l;

          if (inP) {
            d = a.d + sP * r.wAtt * p.sens + Math.max(-0.06, r.push_att + pushAdj) * atk * (1 + this.atkBoost * 0.6);
            l = 0.5 + (a.l - 0.5) * lerp(1, r.width_att, atk) + (bl - 0.5) * 0.25 * r.follow;
            if (tak.fokus_serang === "sayap_kiri" && a.l < 0.42) d += 0.05;
            else if (tak.fokus_serang === "sayap_kanan" && a.l > 0.58) d += 0.05;
            else if (tak.fokus_serang === "tengah" && a.l > 0.2 && a.l < 0.8) l = lerp(l, 0.5, 0.18);
            else if (tak.fokus_serang === "sayap" && (a.l < 0.25 || a.l > 0.75)) l = a.l < 0.5 ? Math.min(l, 0.12) : Math.max(l, 0.88);
          } else {
            if (DEF_SET.has(p.slot)) {
              // Bek menjaga garis pertahanan sejajar (kompak horizontal & terjaga offside trap-nya)
              d = clamp(backLineBase + (p.slot === "LB" || p.slot === "RB" || p.slot === "LWB" || p.slot === "RWB" ? 0.025 : 0) + (gm === "tetap_belakang" ? -0.02 : 0), 0.08, 0.56);
              l = 0.5 + (a.l - 0.5) * Math.min(0.85, r.width_def) + (bl - 0.5) * 0.28;
            } else if (ATT_SET.has(p.slot) && bdep > 0.26) {
              // Penyerang tidak mundur sampai kotak penalti sendiri kecuali ditekan habis-habisan
              d = Math.max(backLineBase + 0.18, a.d * 0.72 + bdep * 0.22);
              l = 0.5 + (a.l - 0.5) * 0.75 + (bl - 0.5) * 0.25;
            } else {
              d = a.d + sD * r.wDef * p.sens + r.drop_def * dfn;
              l = 0.5 + (a.l - 0.5) * r.width_def + (bl - 0.5) * 0.35 * r.follow;
            }
          }
          d += r.d_off || 0;
          if (a.d > 0.2 && (inP || !DEF_SET.has(p.slot))) d += (sty.line + ((tak.garis || 3) - 3) * 0.03) * (inP ? 0.8 : 0.65);
          l = 0.5 + (l - 0.5) * sty.width;

          const db = Math.sqrt(d2(p, b));
          if (inP) {
            const supIdx = supShort.indexOf(p);
            if (supIdx >= 0 && db < 28) {
              // Segitiga umpan rapi: 1 pivot di samping/belakang pembawa bola (~10m), 1 di depan diagonal (~12m)
              const angSide = a.l < 0.5 ? -1 : 1;
              const ax = b.x + dir * (supIdx === 0 ? 7.5 : -5.5);
              const ay = clamp(b.y + angSide * (supIdx === 0 ? 9.5 : 8.5), 4, W - 4);
              d = lerp(d, depthOf(t, clamp(ax, 4, L - 4)), 0.65);
              l = lerp(l, latOf(t, ay), 0.65);
            } else if (runK > 0.45 && dep > 0.42) {
              d = Math.max(d, dep + 0.06 + 0.12 * runK * smooth(0.4, 0.8, dep));
            }
            if ((p.slot === "LW" || p.slot === "RW" || p.slot === "LM" || p.slot === "RM") && dep < 0.72) {
              l = a.l < 0.5 ? Math.min(l, 0.15) : Math.max(l, 0.85);                 // Sayap tetap melebar membuka ruang
            }
            if (boxK > 0.4 && dep > 0.6) {
              const k = boxK * smooth(0.6, 0.88, dep);
              d = lerp(d, r.box_d != null ? r.box_d : 0.90, k * 0.85);
              l = lerp(l, 0.5 + (a.l - 0.5) * 0.52, k * 0.7);
            }
            if (r.hug && dep > 0.55) d = lerp(d, offLine - 0.012, r.hug * smooth(0.55, 0.8, dep));
            if (this.forceOff && this.forceOff.p === p && this.poss === t) d = Math.min(0.96, offLine + 0.018);
            else if (d > bdepAttackRef) d = Math.min(d, offLine - 0.012);
          }

          const floor = lerp(0.11, 0.22, clamp((a.d - 0.27) / 0.4, 0, 1));
          d = clamp(d, floor, 0.96); l = clamp(l, 0.04, 0.96);
          let x = toX(t, d), y = toY(t, l);

          if (!inP) {
            const prEff = sty.press * pScale;
            if (p === presser && db < 28 * (0.4 + pressK) * prEff) {
              // Tekan dari sisi gawang sendiri (goal-side) agar tidak lari lewat dari pembawa bola
              x = b.x - dir * 1.65;
              y = lerp(b.y, CY, 0.08);
              p.urgent = db < 22;
            } else if (p === cover && (db < 14 || pressK > 0.45 && db < 26 * prEff)) {
              x = b.x - dir * 6.5;
              y = lerp(b.y, CY, 0.32);
            } else if (r.mark > 0.3 && !DEF_SET.has(p.slot)) {
              let best = null, bd = 13;
              for (const o of this.P[1 - t]) {
                if (o.slot === "GK") continue;
                const dd = Math.hypot(o.x - x, o.y - y);
                if (dd < bd) { bd = dd; best = o; }
              }
              if (best) {
                const f = r.mark * 0.55 * (1 - bd / 13);
                x = lerp(x, best.x - dir * 2.0, f);
                y = lerp(y, best.y + (CY - best.y) * 0.05, f);
              }
            }
          }
          if (inP) {
            // pemain tanpa bola aktif mencari ruang: menjauh dari penjaga terdekat agar bisa menerima umpan
            let mo = null, md = 6.5;
            for (const o of this.P[1 - t]) {
              if (o.slot === "GK") continue;
              const dd = Math.hypot(o.x - x, o.y - y);
              if (dd < md) { md = dd; mo = o; }
            }
            if (mo && md > 0.05) { const f = (6.5 - md) * 0.55; x += ((x - mo.x) / md) * f * 0.6; y += ((y - mo.y) / md) * f; }
            const sx = Math.sin(this.time * 0.45 + (p.ph || 0) * 2);
            x -= dir * Math.abs(sx) * 1.1;                                                   // gerak cek-mundur kecil (tak pernah melewati garis offside)
            y += Math.cos(this.time * 0.37 + (p.ph || 0) * 1.7) * 1.6;                       // menyisir ke samping mencari celah
            if (!(this.forceOff && this.forceOff.p === p)) {
              const lx = toX(t, offLine - 0.012);
              if ((x - lx) * dir > 0 && (p.x - lx) * dir <= 0.5) x = lx;                       // tetap onside
            }
          } else if (p !== presser) {
            y += Math.cos(this.time * 0.4 + (p.ph || 0) * 1.7) * 0.8;                       // geser kecil menjaga keseimbangan blok
          }
          p.tx = clamp(x, 1, L - 1); p.ty = clamp(y, 1, W - 1);
        }
      }
    }

    /* ---------------------------------------------------------------- gerak pemain */
    move(p, dt) {
      if (p.stun > 0) p.stun -= dt;
      const lag = p.urgent || p.ovr ? 0.12 : p.react;
      const kk = Math.min(1, dt / lag);
      p.dtx += (p.tx - p.dtx) * kk; p.dty += (p.ty - p.dty) * kk;
      const dx = p.dtx - p.x, dy = p.dty - p.y, dist = Math.hypot(dx, dy);
      let vmax = this.maxSpeed(p) * (p.stun > 0 ? 0.25 : 1) * (p.boost || 1) * (this.recover > 0 ? 0.72 : 1);
      const bh = this.ball;
      if (bh.mode === "held" && bh.holder === p && p.slot !== "GK") {
        const al = (bh.x - p.x) * p.hx + (bh.y - p.y) * p.hy;
        if (al < -0.2) vmax = Math.min(vmax, 2.2);                    // bola tertinggal: pembawa bola mengerem untuk menguasainya lagi, tidak kabur meninggalkan bola
      }
      let sp = 0;
      if (p.urgent || p.ovr) p.mv = true;
      else if (p.mv) { if (dist < 0.65) p.mv = false; }
      else if (dist > (this.ball && d2(p, this.ball) < 15 * 15 ? 0.95 : 1.5)) p.mv = true;
      if (p.mv && dist > 0.3) {
        const base = p.urgent ? 1 : clamp(0.32 + dist / 24, 0.32, 0.88);
        sp = Math.min(vmax * base * p.spf, dist * 1.8);
      }
      let vx = dist > 0.001 ? (dx / dist) * sp : 0, vy = dist > 0.001 ? (dy / dist) * sp : 0;
      // jaga jarak alami antar pemain tanpa memicu kerumunan
      for (const t of [0, 1]) for (const q of this.P[t]) {
        if (q === p) continue;
        const ex = p.x - q.x, ey = p.y - q.y, e2 = ex * ex + ey * ey;
        if (e2 < 6.25 && e2 > 1e-6) {
          const e = Math.sqrt(e2), push = ((2.5 - e) / 2.5) * 2.5;
          vx += (ex / e) * push; vy += (ey / e) * push;
        }
      }
      let ax = vx - p.vx, ay = vy - p.vy;
      const al = Math.hypot(ax, ay);
      const accel = (Math.hypot(vx, vy) > Math.hypot(p.vx, p.vy) ? 8.0 : 10.0) * dt;
      if (al > accel) { ax *= accel / al; ay *= accel / al; }
      p.vx += ax; p.vy += ay;
      const vcap = this.maxSpeed(p) * (p.boost || 1) * 1.08, vnow = Math.hypot(p.vx, p.vy);     // batas kecepatan manusia
      if (vnow > vcap) { p.vx *= vcap / vnow; p.vy *= vcap / vnow; }
      if (p._stN !== p.name) { p._st = this.ps(p); p._stN = p.name; }
      p._st.jarak += Math.hypot(p.vx, p.vy) * dt;
      p.x = clamp(p.x + p.vx * dt, -2.6, L + 2.6);
      p.y = clamp(p.y + p.vy * dt, -2.0, W + 2.0);
      const v = Math.hypot(p.vx, p.vy);
      if (v > 0.6) {
        const k = Math.min(1, dt * 7);
        p.hx += (p.vx / v - p.hx) * k; p.hy += (p.vy / v - p.hy) * k;
        const hl = Math.hypot(p.hx, p.hy) || 1; p.hx /= hl; p.hy /= hl;
      }
    }

    /* ================================================================ SKRIP TEMBAKAN */
    shotSpot(s) {
      const a = s.a, tipe = s.ev.tipe;
      if (s.foulMode && s.pen) return { x: toX(a, this.r(0.915, 0.945)), y: CY + this.r(-7, 7) };      // titik pelanggaran di dalam kotak
      if (tipe === "penalti") return { x: a === 0 ? L - 11 : 11, y: CY };
      if (tipe === "tbebas") {                                                                       // dimainkan di tempat pelanggaran (di luar kotak)
        if (s.fspot) { const dp = clamp(depthOf(a, s.fspot.x), 0.66, 0.8); return { x: toX(a, dp), y: clamp(s.fspot.y, 7, W - 7) }; }
        return { x: toX(a, 0.8), y: CY + this.r(-9, 9) };
      }
      if (tipe === "jauh") return { x: toX(a, this.r(0.70, 0.77)), y: toY(a, 0.5 + this.r(-0.2, 0.2)) };
      return { x: toX(a, this.r(0.82, 0.90)), y: toY(a, 0.5 + this.r(-0.16, 0.16)) };
    }

    startShotScript(info) {
      const a = info.kuasa, ev = info.shot;
      const sh = this.P[a].find((p) => p.name === ev.pemain) || this.P[a].find((p) => p.slot !== "GK");
      const key = ev.assist ? this.P[a].find((p) => p.name === ev.assist && p !== sh) || null : null;
      const set = ev.tipe === "tbebas" || ev.tipe === "penalti";
      const cor = ev.tipe === "sundul" && ev.sumber !== "silang";
      const s = (this.script = { info, a, sh, key, ev, set, phase: cor ? "csetup" : "win", t: 0, hold: false, step: "", t2: 0, npas: info.npas || 3 });
      this.atkBoost = 1;
      if (cor) {
        const b = this.ball, lempar = ev.sumber === "lempar", gx = a === 0 ? L : 0, top = b.y < CY;
        const targetPt = lempar ? { x: toX(a, 0.77), y: top ? 0 : W } : { x: gx, y: top ? 0 : W };
        if (Math.hypot(b.x - targetPt.x, b.y - targetPt.y) > 14) {
          this.startOutLead(lempar ? "lempar" : "corner", a, { long: lempar, pelempar: ev.pelempar }, s);
        } else {
          this.cornerSetup(s);
        }
        return;
      }
      if (set) {
        /* Tendangan bebas/penalti lahir dari pelanggaran nyata di zona yang tepat (tanpa teleport). */
        const pen = ev.tipe === "penalti";
        let vic = key && key.slot !== "GK" ? key : sh;
        if (!pen && vic && depthOf(a, vic.x) > 0.81) {
          const outVic = this.P[a].filter((p) => p.slot !== "GK" && p !== sh && depthOf(a, p.x) <= 0.80)
            .sort((p, q) => depthOf(a, q.x) - depthOf(a, p.x))[0];
          if (outVic) vic = outVic;
        }
        s.foulMode = true; s.pen = pen; s.evReal = ev; s.taker = sh; s.sh = vic; s.key = null;
        s.ev = { tipe: "jauh", hasil: "direbut", bek: info.foul ? info.foul.pemain : null, pemain: vic.name };
      }
      if (!this.ballHeldBy(a) && !(this.want && this.want.team === a)) this.startTurnover(a);
    }

    /* Pelanggaran terjadi di posisi nyata kedua pemain (tanpa memindahkan pemain paksa). */
    foulNow(s) {
      const b = this.ball, v = s.sh, a = s.a;
      const tk = s.tk || this.P[1 - a].filter((p) => p.slot !== "GK").sort((p, q) => d2(p, v) - d2(q, v))[0];
      s.hold = false;
      v.ovr = null; if (tk) tk.ovr = null;
      if (tk) { this.setPose(tk, Math.hypot(tk.x - v.x, tk.y - v.y) < 3.5 ? "slide" : "tackle", 0.75); tk.vx *= 0.2; tk.vy *= 0.2; }
      v.stun = 2.0; v.vx *= 0.1; v.vy *= 0.1; this.setPose(v, "fall", 1.6, { f0: 0.05 });
      this.flash = { x: v.x, y: v.y, t: this.time };
      if (this.onSfx) this.onSfx("whistle", 1);
      b.mode = "static"; b.holder = null; b.f = null; b.h = 0; b.vh = 0; b.x = clamp(v.x + dirOf(a) * 0.4, 2, L - 2); b.y = clamp(v.y, 2, W - 2);
      this.lastKick = null; this.want = null;
      if (s.pen && !inPenBox(a, v.x, v.y)) {
        // pengaman terakhir: kontak ternyata di luar kotak → BUKAN penalti, jadi tendangan bebas langsung
        s.pen = false; s.evReal = Object.assign({}, s.evReal, { tipe: "tbebas" });
      }
      this.caption((s.pen ? "Penalti! " : "Pelanggaran! ") + (tk ? this.nm(tk) : "Bek") + " menjatuhkan " + this.nm(v), a, true);
      this.showFoul(s.info);
      s.fspot = { x: b.x, y: b.y };
      s.ev = s.evReal; s.sh = s.taker; s.foulMode = false;
      s.phase = "foulwait"; s.t = 0;
    }

    /* Potong adegan (jump-cut) bola mati: semua pemain langsung berdiri di posisinya, bola diam di titik eksekusi. */
    cutToSetPiece(spot) {
      const b = this.ball;
      Object.assign(b, { mode: "static", holder: null, f: null, loose: null, x: spot.x, y: spot.y, h: 0, vh: 0, vx: 0, vy: 0 });
      this.lastKick = null;
      for (const t of [0, 1]) for (const p of this.P[t]) {
        if (p.gone) continue;
        if (p.ovr) { p.x = p.ovr.x; p.y = p.ovr.y; }
        p.tx = p.dtx = p.x; p.ty = p.dty = p.y; p.vx = 0; p.vy = 0; p.mv = false; p.stun = 0;
        if (p.pose && p.pose.n !== "wall") p.pose = null;
        const hx = spot.x - p.x, hy = spot.y - p.y, hl = Math.hypot(hx, hy);
        if (hl > 0.5) { p.hx = hx / hl; p.hy = hy / hl; }                          // semua menghadap bola
      }
      this.cutT = this.time; this.cutN = (this.cutN || 0) + 1;
      if (this.onCut) this.onCut(spot);
    }

    beginSetPiece(s) {
      const a = s.a;
      s.phase = "setup"; s.t = 0; s.run = false;
      this.clearOvr();
      s.spot = this.shotSpot(s);
      this.poss = a; this.want = null;
      this.setPieceOvr(s);
      this.cutToSetPiece(s.spot);
    }

    /* Sepak pojok yang berujung sundulan: pengambil mengirim bola ke penyundul yang sudah menunggu di depan gawang. */
    cornerSetup(s) {
      const a = s.a, sh = s.sh, b = this.ball, gx = a === 0 ? L : 0, dIn = a === 0 ? -1 : 1;
      const top = b.y < CY;
      const lempar = s.ev.sumber === "lempar";
      s.lempar = lempar;
      s.spot = lempar ? { x: toX(a, this.r(0.74, 0.8)), y: top ? 0 : W } : { x: gx, y: top ? 0 : W };
      this.clearOvr();
      this.poss = a; this.want = null;
      const out = this.P[a].filter((p) => p.slot !== "GK" && p !== sh);
      const nm = lempar && s.ev.pelempar ? this.P[a].find((p) => p.name === s.ev.pelempar && p !== sh) : null;
      const sud = !lempar && this.tak && this.tak[a] && this.tak[a].eksekutor && this.tak[a].eksekutor.sudut
        ? out.find((p) => p.name === this.tak[a].eksekutor.sudut)
        : null;
      s.taker = nm || sud || out.slice().sort((p, q) => d2(p, s.spot) - d2(q, s.spot))[0];
      s.taker.ovr = lempar ? { x: s.spot.x, y: top ? -0.9 : W + 0.9, urgent: true, sp: 1 } : { x: s.spot.x, y: clamp(s.spot.y, 0.4, W - 0.4), urgent: true, sp: 1 };
      if (lempar) { s.taker.hx = 0; s.taker.hy = top ? 1 : -1; }
      sh.ovr = { x: gx + dIn * 8.5, y: CY + (top ? -1 : 1) * 2.5, sp: 1, urgent: true };
      s.hold = true;
      out.filter((p) => p !== s.taker).sort((p, q) => Math.abs(p.x - gx) - Math.abs(q.x - gx)).slice(0, 3)
        .forEach((p, i) => { p.ovr = { x: gx + dIn * (7 + i * 2.5), y: CY + (i - 1) * 5, sp: 0.9 }; });
      this.P[1 - a].filter((p) => p.slot !== "GK").sort((p, q) => Math.abs(p.x - gx) - Math.abs(q.x - gx)).slice(0, 6)
        .forEach((p, i) => { p.ovr = { x: gx + dIn * (5.5 + (i % 3) * 3), y: CY + (i - 2.5) * 3.4, sp: 0.9 }; });
      if (lempar) { this.slideBall(s.spot.x, s.spot.y); s.slow = true; }          // lemparan jauh: tanpa potong momen
      else {
        this.cutToSetPiece(s.spot);
        sh.ovr = { x: gx + dIn * 8.5, y: CY + (top ? -1 : 1) * 2.5, sp: 1, urgent: true };
        for (const t of [0, 1]) for (const p of this.P[t]) if (p !== sh && p.ovr) p.ovr = { x: p.x, y: p.y, sp: 0.3 };   // tetap di posisi, tanpa berjalan lagi
        s.taker.ovr = { x: s.taker.x, y: s.taker.y, sp: 0.3, urgent: true };
      }
      this.caption((lempar ? "Lemparan jauh: " : "Tendangan sudut: ") + this.nm(s.taker), a, true);
    }

    setPieceOvr(s) {
      const a = s.a, bt = 1 - a, sp = s.spot, gx = a === 0 ? L : 0, dIn = a === 0 ? -1 : 1;
      const pen = s.ev.tipe === "penalti";
      const ux = gx - sp.x, uy = CY - sp.y, ul = Math.hypot(ux, uy) || 1;
      const u = { x: ux / ul, y: uy / ul }, pp = { x: -u.y, y: u.x };
      s.u = u;
      s.sh.ovr = { x: sp.x - u.x * 4.5 + pp.x * 1.3, y: sp.y - u.y * 4.5 + pp.y * 1.3, sp: 0.95, urgent: Math.hypot(s.sh.x - sp.x, s.sh.y - sp.y) > 25 };
      const outf = (t) => this.P[t].filter((p) => p.slot !== "GK" && p !== s.sh);
      outf(a).sort((p, q) => Math.abs(p.x - gx) - Math.abs(q.x - gx)).forEach((p, i) => {
        if (i < 4) p.ovr = { x: gx + dIn * (pen ? 21 : 15.5 + (i % 2) * 2.5), y: CY + (i - 1.5) * (pen ? 9 : 8), sp: 0.9 };
      });
      const def = outf(bt).sort((p, q) => Math.hypot(p.x - sp.x, p.y - sp.y) - Math.hypot(q.x - sp.x, q.y - sp.y));
      let j = 0;
      const rest = pen ? def.length : Math.max(0, def.length - 3);
      def.forEach((p, i) => {
        if (!pen && i < 3) {
          p.ovr = { x: sp.x + u.x * 9.2 + pp.x * (i - 1) * 0.95, y: sp.y + u.y * 9.2 + pp.y * (i - 1) * 0.95, sp: 1, urgent: true };
        } else {
          p.ovr = { x: gx + dIn * (pen ? 21 : 12 + (j % 2) * 2), y: CY + (j - (rest - 1) / 2) * 6.5, sp: 0.9 };
          j++;
        }
      });
      const gk = this.P[bt].find((p) => p.slot === "GK");
      if (gk) gk.ovr = { x: gx + dIn * 0.8, y: CY, sp: 1 };
    }

    updateScript(dt) {
      const s = this.script;
      if (!s) return;
      s.t += dt;
      const b = this.ball, a = s.a;
      switch (s.phase) {
        case "win":
          if (b.mode === "held" && b.holder.t === a && !this.want) this.enterFeed(s);
          else if (s.t > 4.2) {
            const p = this.P[a].filter((q) => q.slot !== "GK").sort((q, r2) => d2(q, b) - d2(r2, b))[0] || this.P[a][0];
            this.want = null; b.x = p.x; b.y = p.y; this.giveBall(p); this.enterFeed(s);
          } else if (s.t > 1.8 && !s.winForced) {
            s.winForced = true;
            const p = this.P[a].filter((q) => q.slot !== "GK").sort((q, r2) => d2(q, b) - d2(r2, b))[0];
            this.want = null; if (p) this.looseTo(p, 9, true);
          }
          break;
        case "feed": this.updateFeed(s, dt); break;
        case "foulwait": if (s.t > 1.0) this.beginSetPiece(s); break;
        case "cross": this.updateCross(s, dt); break;
        case "restart": this.updateRestart(s); break;
        case "csetup": {
          const tk = s.taker, sh = s.sh;
          if (s.t > (s.slow ? 2.0 : 0.7) && b.mode !== "flight" && (Math.hypot(tk.x - b.x, tk.y - b.y) < 1.6 || s.t > (s.slow ? 8 : 3))) {
            const gx = s.a === 0 ? L : 0, dIn = s.a === 0 ? -1 : 1, top = s.spot.y < CY;
            s.hs = { x: gx + dIn * 8.5, y: CY + (top ? -1 : 1) * 2.5 };                 // titik sundulan: selalu di dalam kotak penalti
            sh.ovr = { x: s.hs.x, y: s.hs.y, sp: 1, urgent: true };
            this.kick(tk, s.hs.x, s.hs.y, { T: s.lempar ? 1.7 : 1.5, ease: 1, hmax: 6, receiver: sh, noHome: true, pose: s.lempar ? ["throwin", 0.9, 0.42] : undefined });
            if (s.lempar) { tk.reenter = 1.8; tk.hy = top ? 1 : -1; }
            s.phase = "cflight"; s.t2 = 0;
          }
          break;
        }
        case "cflight":
          if (this.headChance(s)) { this.caption("Sundulan " + this.nm(s.sh) + "!", s.a, true); this.fireShot(s); }
          else if (b.mode === "held" && b.holder === s.sh) { s.t2 += dt; if (s.t2 > 0.08) { this.caption("Sundulan " + this.nm(s.sh) + "!", s.a, true); this.fireShot(s); } }
          else if (s.t > 12.5) this.fireShot(s);
          else if (s.t > 9 && !s.cflightForced) { s.cflightForced = true; this.looseTo(s.sh, 14, true); }
          break;
        case "setup":
          if (s.t > 0.6 && s.sh.ovr && !s.run) { s.run = true; s.sh.ovr = { x: s.spot.x, y: s.spot.y, sp: 0.8 }; }      // ancang-ancang singkat
          if (s.t > 1.1 && b.mode !== "flight" && (Math.hypot(s.sh.x - s.spot.x, s.sh.y - s.spot.y) < 1.2 || s.t > 3)) this.fireShot(s);
          break;
        case "varwait":
          if (this.varEnded || s.t > 9) this.disallowGoal(s);
          break;
        case "celebrate": {
          const sc = s.sh;
          for (const m of s.mates) m.ovr = { x: sc.x, y: sc.y, sp: 0.9, urgent: true };
          if (s.ev.hasil === "anulir" && s.t > 0.9) {
            // pemain sudah merayakan gol; wasit menunggu pemeriksaan VAR
            s.phase = "varwait"; s.t = 0; this.varEnded = false;
            const ls = this.lastSnap;
            let sn = ls && ls.name === s.sh.name && this.time - ls.time < 20 && ls.snap.margin < 0 ? ls.snap : null;
            if (!sn) sn = this.varSnap(s.key || s.sh, s.sh);
            if (sn && sn.margin >= -0.05 && sn.def && sn.att) {
              const dr = dirOf(s.a);
              sn.att = { ...sn.att, x: clamp(sn.def.x + dr * 0.42, 1.5, L - 1.5) };
              sn.margin = dr * (sn.def.x - sn.att.x);
            }
            s.snap = sn;
            this.caption("Gol! Wasit menunggu pemeriksaan VAR...", s.a, true);
            if (this.onVar) this.onVar({ kind: "goal", verdict: "offside", ...sn }); else this.varEnded = true;
            break;
          }
          if (s.t > 3.4 && s.ev.hasil !== "anulir") {
            this.clearOvr();
            this.recover = 0; this.want = null; this.lastKick = null;
            this.placeKickoff(1 - a);
            this.cutT = this.time; this.cutN = (this.cutN || 0) + 1;     // pergantian momen (kick-off setelah gol)
            if (this.onSfx) this.onSfx("whistle", 1);
            this.caption(`Kick-off untuk ${this.teamNames[1 - a]}`, 1 - a, true);
            this.endScript();
          }
          break;
        }
        case "recover":
          if (s.kicker) s.kicker.ovr = { x: L / 2 - dirOf(s.kicker.t) * 0.5, y: CY, urgent: true };
          const far = this.P[0].concat(this.P[1]).filter((p) => p.slot !== "GK" && p !== s.kicker && Math.hypot(p.x - this.kickPos(p).x, p.y - this.kickPos(p).y) > 6).length;
          if (s.t > 1.6 && b.mode !== "flight" && ((far <= 2 && Math.hypot(s.kicker.x - b.x, s.kicker.y - b.y) < 1.5) || s.t > 9)) {
            this.recover = 0;
            const k = s.kicker;
            if (Math.hypot(k.x - b.x, k.y - b.y) > 2) this.looseTo(k, 10, true); else this.giveBall(k);
            k.holdNeed = 0.8;
            this.endScript();
          }
          break;
        case "playfoul": {
          if (!s.done) {
            if (s.tk) s.tk.ovr = { x: s.vic.x, y: s.vic.y, sp: 1.15, urgent: true };
            s.vic.ovr = { x: s.vic.x, y: s.vic.y, sp: 0.35 };
            if ((s.tk && Math.hypot(s.tk.x - s.vic.x, s.tk.y - s.vic.y) < 1.9 && s.t > 0.3) || s.t > 2.4) {
              s.done = true; s.t2 = 0;
              this.setPose(s.tk, "slide", 0.75); this.setPose(s.vic, "fall", 1.4, { f0: 0.05 });
              s.vic.stun = 1.6; s.vic.vx *= 0.1; s.vic.vy *= 0.1;
              if (this.onSfx) this.onSfx("whistle", 1);
              b.mode = "static"; b.holder = null; b.f = null; b.h = 0; b.x = clamp(s.vic.x, 4, L - 4); b.y = clamp(s.vic.y, 4, W - 4);
              this.flash = { x: b.x, y: b.y, t: this.time };
              this.caption(`Pelanggaran! ${this.nm(s.tk)} melanggar ${this.nm(s.vic)}`, s.a, true);
            }
          } else {
            s.t2 += dt;
            if (s.t2 > 0.75) {
              let fx = clamp(b.x, 4, L - 4);
              if (inPenBox(s.a, fx, b.y)) fx = toX(s.a, PEN_D - 0.012);          // bukan penalti: tendangan bebas di luar garis kotak
              this.startRestart("foul", s.a, { x: fx, y: clamp(b.y, 4, W - 4) }, null, Object.assign({}, s.rs || {}, { direct: true }));
            }
          }
          break;
        }
        case "outkick": {
          if (s.arrived || s.t > 3.2) {
            if (s.afterCorShot) {
              const sc = s.afterCorShot, pnd = this.pending;
              this.script = sc; this.pending = pnd;
              this.cornerSetup(sc);
            } else {
              this.startRestart(s.kind, s.a, s.spot, null, s.rs);
            }
            break;
          }
          if (!s.cleared) {
            if (s.step === "advance" && s.att && s.t < 2.6) {
              if (b.mode === "held" && b.holder === s.att) s.step = "prepare";
            } else {
              s.cleared = true;
              const top = s.spot.y < CY;
              if (s.kind === "lempar") {
                const actor = (b.mode === "held" && b.holder) ? b.holder : this.P[1 - s.a].concat(this.P[s.a]).filter((p) => p.slot !== "GK").sort((p, q) => d2(p, b) - d2(q, b))[0];
                this.kick(actor, s.spot.x, top ? -0.5 : W + 0.5, { T: 0.55, ease: 1, hmax: 1.4, noHome: true, noOffside: true, onArrive: () => { if (this.script === s) s.arrived = true; } });
              } else {
                const defTeam = 1 - s.a;
                const actor = this.P[defTeam].filter((p) => p.slot !== "GK").sort((p, q) => d2(p, b) - d2(q, b))[0] || (b.holder || this.P[defTeam][0]);
                const outY = CY + (top ? -this.r(6.5, 11) : this.r(6.5, 11));
                this.caption(`${this.nm(actor)} menghalau bola keluar garis gawang!`, defTeam, true);
                this.kick(actor, s.spot.x + dirOf(s.a) * 0.7, outY, { T: 0.55, ease: 1, hmax: 1.8, noHome: true, noOffside: true, onArrive: () => { if (this.script === s) s.arrived = true; } });
              }
            }
          }
          break;
        }
        case "deflect_out":
          if (s.t > 1.8) this.startRestart("corner", s.a, { x: s.a === 0 ? L : 0, y: b.y < CY ? 0 : W }, null);
          break;
        case "save":
          if (s.t > 0.4) this.endScript();
          break;
        case "out": {
          const gk = this.P[1 - a].find((p) => p.slot === "GK");
          const gx = a === 0 ? L : 0, dIn = a === 0 ? -1 : 1;
          if (!gk) { this.endScript(); break; }
          const spot6 = { x: gx + dIn * 5.5, y: CY + (b.y < CY ? -3.5 : 3.5) };
          if (!s.stage) {
            if (s.t > 0.9) {                                   // tendangan gawang: kiper/petugas meletakkan bola ke area enam yard dengan mulus
              s.stage = 1;
              this.slideBall(spot6.x, spot6.y, 0.85);
              gk.ovr = { x: spot6.x, y: spot6.y, sp: 0.85, urgent: true };
            }
          } else if (s.stage === 1) {
            if (b.mode !== "flight" && Math.hypot(gk.x - b.x, gk.y - b.y) < 1.5) { this.giveBall(gk); s.stage = 2; s.t2 = 0; }
            else if (s.t > 6.5) { b.x = spot6.x; b.y = spot6.y; this.giveBall(gk); s.stage = 2; s.t2 = 0; }
          } else {
            s.t2 += dt;
            gk.ovr = { x: spot6.x, y: spot6.y, sp: 0.55 };
            if (s.t2 > 0.35 || s.t > 8) { gk.holdNeed = gk.holdT + 0.35; this.endScript(); }
          }
          break;
        }
        default: break;
      }
    }

    startPlayFoul(team, rs) {
      const pend = this.pending;
      this.clearOvr();
      const b = this.ball;
      const defTeam = 1 - team;
      const vic = (b.mode === "held" && b.holder && b.holder.t === team)
        ? b.holder
        : this.P[team].filter((p) => p.slot !== "GK").sort((p, q) => d2(p, b) - d2(q, b))[0] || this.P[team][0];
      const tk = this.P[defTeam].filter((p) => p.slot !== "GK").sort((p, q) => d2(p, vic) - d2(q, vic))[0] || this.P[defTeam][0];
      this.script = { info: { _rev: true }, phase: "playfoul", a: team, vic, tk, rs, t: 0, hold: true, done: false, t2: 0 };
      this.pending = pend; this.poss = team; this.want = null;
    }

    startOutLead(kind, team, rs, afterCorShot) {
      const pend = this.pending;
      this.clearOvr();
      const b = this.ball;
      const gx = team === 0 ? L : 0, top = b.y < CY;
      const lempar = kind === "lempar";
      const spot = lempar
        ? { x: rs && rs.long ? toX(team, this.r(0.72, 0.80)) : clamp(b.x + this.r(-4, 5), 6, L - 6), y: top ? 0 : W }
        : { x: gx, y: top ? 0 : W };
      const sc = {
        info: afterCorShot ? afterCorShot.info : { _rev: true },
        phase: "outkick", kind, a: team, rs, spot, afterCorShot: afterCorShot || null,
        t: 0, hold: true, step: "prepare", cleared: false, arrived: false,
      };
      this.script = sc; this.pending = pend; this.poss = team; this.want = null;
      if (!lempar && depthOf(team, b.x) < 0.62 && b.mode === "held" && b.holder) {
        const wing = this.P[team].filter((p) => p !== b.holder && p.slot !== "GK" && !this.isOffside(b.holder, p))
          .sort((p, q) => depthOf(team, q.x) - depthOf(team, p.x))[0];
        if (wing) {
          sc.step = "advance"; sc.att = wing;
          wing.ovr = { x: toX(team, 0.83), y: top ? 11 : W - 11, urgent: true, sp: 1 };
          this.passTo(b.holder, wing, { fast: true });
        }
      }
    }

    /* Tendangan bebas (langsung & offside tidak langsung), lemparan ke dalam, tendangan sudut. */
    startRestart(kind, team, spot, keep, opt) {
      const pend = this.pending;
      this.clearOvr();
      const isOff = !!(opt && opt.isOffside);
      const out = this.P[team].filter((p) => p.slot !== "GK");
      const gk = this.P[team].find((p) => p.slot === "GK");
      const lt = kind === "lempar" && opt && opt.long;
      const inOwnBox = kind === "foul" && depthOf(team, spot.x) < 0.16 && Math.abs(spot.y - CY) < 20;
      const named = lt && opt.pelempar ? out.find((p) => p.name === opt.pelempar)
        : (kind === "corner" && this.tak && this.tak[team] && this.tak[team].eksekutor && this.tak[team].eksekutor.sudut)
          ? out.find((p) => p.name === this.tak[team].eksekutor.sudut)
          : null;
      const taker = (inOwnBox && gk && depthOf(team, spot.x) < 0.11) ? gk
        : (named || out.slice().sort((p, q) => Math.hypot(p.x - spot.x, p.y - spot.y) - Math.hypot(q.x - spot.x, q.y - spot.y))[0]);
      const sc = { info: { _rev: true }, phase: "restart", kind, a: team, spot, taker, t: 0, hold: true, long: !!lt, isOffside: isOff };
      if (kind !== "foul" || !this._offCap) {
        const lbl = kind === "foul" ? (isOff ? "Tendangan bebas tidak langsung: " : "Tendangan bebas langsung: ")
          : { lempar: lt ? "Lemparan jauh: " : "Lemparan ke dalam: ", corner: "Tendangan sudut: " }[kind];
        this.caption(lbl + this.nm(taker), team, true);
      }
      this.script = sc; this.pending = pend; this.poss = team; this.want = null;
      const top = spot.y < CY;
      if (kind === "lempar") {
        taker.ovr = { x: spot.x, y: top ? -0.9 : W + 0.9, urgent: true, sp: 1 };
        taker.hx = 0; taker.hy = top ? 1 : -1;
      } else taker.ovr = { x: clamp(spot.x, 1.5, L - 1.5), y: clamp(spot.y, 0.4, W - 0.4), urgent: true, sp: 1 };
      const gx = team === 0 ? L : 0, dIn = team === 0 ? -1 : 1, fw = dirOf(team);
      if (kind === "corner") {
        const att = out.filter((p) => p !== taker).sort((p, q) => Math.abs(p.x - gx) - Math.abs(q.x - gx)).slice(0, 4);
        att.forEach((p, i) => { p.ovr = { x: gx + dIn * (6 + (i % 2) * 4), y: CY + (i - 1.5) * 4.2, sp: 0.9 }; });
        sc.target = att[this.r(0, 4) | 0];
        const opp = this.P[1 - team].filter((p) => p.slot !== "GK").sort((p, q) => Math.abs(p.x - gx) - Math.abs(q.x - gx)).slice(0, 6);
        opp.forEach((p, i) => { p.ovr = { x: gx + dIn * (5 + (i % 3) * 3), y: CY + (i - 2.5) * 3.4, sp: 0.9 }; });
        sc.wait = 1.8;
      } else if (kind === "foul") {
        // Jarak aman 9.15 m bagi pemain lawan + sediakan rekan penerima umpan bebas yang terbuka
        for (const o of this.P[1 - team]) {
          const d = Math.hypot(o.x - spot.x, o.y - spot.y);
          if (d < 9.5 && o.slot !== "GK") {
            this.setPose(o, "wall", 2.4);
            const k = d || 1;
            o.ovr = { x: clamp(spot.x + ((o.x - spot.x) / k) * 9.8, 2, L - 2), y: clamp(spot.y + ((o.y - spot.y) / k) * 9.8, 2, W - 2), sp: 1, urgent: true };
          }
        }
        const mates = out.filter((p) => p !== taker).sort((p, q) => Math.hypot(p.x - spot.x, p.y - spot.y) - Math.hypot(q.x - spot.x, q.y - spot.y)).slice(0, 3);
        const fSlots = [
          { x: clamp(spot.x + fw * 14, 6, L - 6), y: clamp(spot.y + (spot.y > CY ? -12 : 12), 4, W - 4) },
          { x: clamp(spot.x + fw * 20, 6, L - 6), y: clamp(CY, 8, W - 8) },
          { x: clamp(spot.x + fw * 8, 6, L - 6), y: clamp(spot.y + (spot.y < CY ? 10 : -10), 4, W - 4) },
        ];
        mates.forEach((p, i) => { p.ovr = { x: fSlots[i].x, y: fSlots[i].y, sp: 0.9 }; });
        sc.mates = mates;
        sc.wait = isOff ? 2.2 : 1.4;
      } else if (lt) {
        const att = out.filter((p) => p !== taker).sort((p, q) => Math.abs(p.x - gx) - Math.abs(q.x - gx)).slice(0, 3);
        att.forEach((p, i) => { p.ovr = { x: gx + dIn * (6 + i * 3), y: CY + (i - 1) * 5, sp: 0.95 }; });
        sc.mates = att;
        this.P[1 - team].filter((p) => p.slot !== "GK").sort((p, q) => Math.abs(p.x - gx) - Math.abs(q.x - gx)).slice(0, 5)
          .forEach((p, i) => { p.ovr = { x: gx + dIn * (5 + (i % 3) * 3), y: CY + (i - 2) * 4, sp: 0.9 }; });
        sc.wait = 1.6;
      } else {
        const sg = top ? 1 : -1, mates = out.filter((p) => p !== taker).sort((p, q) => Math.hypot(p.x - spot.x, p.y - spot.y) - Math.hypot(q.x - spot.x, q.y - spot.y)).slice(0, 2);
        const slots = [{ x: spot.x + fw * 7, y: spot.y + sg * 9 }, { x: spot.x - fw * 3, y: spot.y + sg * 6 }];
        mates.forEach((p, i) => { p.ovr = { x: clamp(slots[i].x, 2, L - 2), y: slots[i].y, sp: 0.9 }; });
        sc.mates = mates;
        const opp = this.P[1 - team].filter((p) => p.slot !== "GK").sort((p, q) => Math.hypot(p.x - spot.x, p.y - spot.y) - Math.hypot(q.x - spot.x, q.y - spot.y)).slice(0, 2);
        opp.forEach((p, i) => { p.ovr = { x: clamp(slots[i].x + fw * 2, 2, L - 2), y: slots[i].y + sg * 1.5, sp: 0.9 }; });
        sc.wait = 1.2;
      }
      if (kind === "lempar") { this.slideBall(spot.x, spot.y); return; }        // lemparan ke dalam: alami, pemain berjalan sendiri (tanpa potong momen)
      // jump-cut: langsung ke momen eksekusi (tendangan bebas & sudut)
      this.cutToSetPiece({ x: clamp(spot.x, 0.5, L - 0.5), y: clamp(spot.y, 0, W) });
      for (const t of [0, 1]) for (const p of this.P[t]) if (p.ovr && p !== taker) p.ovr = { x: p.x, y: p.y, sp: 0.3 };
      sc.wait = Math.min(sc.wait, kind === "foul" ? (isOff ? 0.9 : 0.7) : 0.7);
    }

    updateRestart(s) {
      if (s.t < s.wait * (this.pending.length ? 0.4 : 1)) return;
      const b = this.ball, tk = s.taker;
      if (b.mode === "flight" && s.t < 10) return;                                     // bola masih meluncur ke titik restart
      if (Math.hypot(tk.x - b.x, tk.y - b.y) > (s.kind === "lempar" ? 2.0 : 1.6) && s.t < (s.kind === "lempar" ? 8 : 3)) return;   // tunggu pengambil tiba
      if (s.t > 10 && b.mode === "flight") { b.x = s.spot.x; b.y = s.spot.y; b.mode = "static"; b.f = null; }
      this.clearOvr();
      this.script = null; this.recover = 0;
      if (s.kind === "corner" && s.target) {
        const sp = { x: s.target.x, y: clamp(s.target.y, 8, W - 8) };
        const gk = this.P[1 - s.a].find((p) => p.slot === "GK");
        const dfs = this.P[1 - s.a].filter((p) => p.slot !== "GK").sort((p, q) => d2(p, sp) - d2(q, sp));
        const rec = this.rng() < 0.35 && gk ? gk : dfs[0];
        this.kick(tk, sp.x, sp.y, { T: 1.5, ease: 1.1, hmax: 6, receiver: rec, noHome: false, noOffside: true });
        this.stat.umpan--; this.ps(tk).pas--; this.lastKick = null;
        s.target.ovr = null;
        this.caption(rec.slot === "GK" ? "Kiper " + this.nm(rec) + " memotong bola sudut" : this.nm(rec) + " menyundul bola sudut keluar", 1 - s.a, true);
      } else if (s.kind === "lempar" && s.long && s.mates && s.mates.length) {
        const top = b.y < CY, q = s.mates[this.r(0, s.mates.length) | 0], gx = s.a === 0 ? L : 0, dIn = s.a === 0 ? -1 : 1;
        const tx = gx + dIn * 8.5, ty = clamp(q.y, CY - 7, CY + 7);
        const dist = Math.hypot(tx - b.x, ty - b.y);
        q.ovr = { x: tx, y: ty, sp: 1, urgent: true };
        this.kick(tk, tx, ty, { T: Math.max(1.4, dist / 20), ease: 1.1, hmax: 5.5, receiver: q, noHome: true, noOffside: true, pose: ["throwin", 0.9, 0.42] });
        tk.reenter = 1.8; tk.hy = top ? 1 : -1;
        this.caption("Lemparan jauh ke kotak penalti!", s.a, true);
      } else if (s.kind === "lempar") {
        const top = b.y < CY;
        const cand = (s.mates && s.mates.length ? s.mates : this.P[s.a].filter((p) => p !== tk && p.slot !== "GK"));
        const q = cand.slice().sort((p, c) => Math.abs(Math.hypot(p.x - b.x, p.y - b.y) - 9) - Math.abs(Math.hypot(c.x - b.x, c.y - b.y) - 9))[0];
        const dist = Math.hypot(q.x - b.x, q.y - b.y);
        this.kick(tk, clamp(q.x, 1.5, L - 1.5), clamp(q.y, 1.5, W - 1.5), { T: Math.max(0.7, dist / 11), ease: 1.15, hmax: 2.4, receiver: q, noOffside: true, pose: ["throwin", 0.9, 0.42] });
        tk.reenter = 1.8;
        tk.hy = top ? 1 : -1;
      } else if (s.kind === "foul") {
        // Eksekusi tendangan bebas (langsung atau offside tidak langsung) ke rekan yang terbuka
        const pool = (s.mates && s.mates.length ? s.mates : this.P[s.a].filter((p) => p !== tk && p.slot !== "GK"));
        const fw = dirOf(s.a);
        const q = pool.slice().filter((p) => p !== tk && p.slot !== "GK").sort((p, c) => {
          const score = (x) => {
            const ds = Math.hypot(x.x - b.x, x.y - b.y);
            const prog = (x.x - b.x) * fw;
            const on = !this.isOffside(tk, x) ? 20 : -40;
            return on + prog * 0.6 - Math.abs(ds - 16) * 0.5;
          };
          return score(c) - score(p);
        })[0];
        if (q) {
          const dist = Math.hypot(q.x - b.x, q.y - b.y);
          this.kick(tk, clamp(q.x, 2, L - 2), clamp(q.y, 2, W - 2), { T: clamp(dist / 22, 0.5, 1.6), ease: 1.15, hmax: dist > 20 ? 2.2 : 0.35, receiver: q, noOffside: dist < 12, pose: ["kick", 0.55, 0.3] });
          this.caption(`${this.nm(tk)} mengeksekusi tendangan bebas ke ${this.nm(q)}`, s.a, true);
        } else {
          this.giveBall(tk); tk.holdNeed = 0.5;
        }
      } else { this.giveBall(tk); tk.holdNeed = 0.5; }
      this.nextPending();
    }

    /* Titik tembak yang masuk akal untuk penembak: menusuk dari sisinya dan masih terjangkau dalam beberapa detik. */
    feasibleSpot(s, carrying) {
      const a = s.a, sh = s.sh, tipe = s.ev.tipe;
      const spot = this.shotSpot(s);
      if (tipe === "kotak" || tipe === "jauh") {
        const l = latOf(a, sh.y);
        spot.y = toY(a, clamp(0.5 + (l - 0.5) * 0.4 + this.r(-0.08, 0.08), 0.22, 0.78));
      }
      s.full = { x: spot.x, y: spot.y };                         // posisi tembak sebenarnya: penembak harus sampai sini dulu
      const reach = this.maxSpeed(sh) * 0.92 * 3.8;
      const dx = spot.x - sh.x, dy = spot.y - sh.y, dd = Math.hypot(dx, dy);
      if (!carrying && dd > reach) { spot.x = sh.x + (dx / dd) * reach; spot.y = sh.y + (dy / dd) * reach; }
      spot.x = clamp(spot.x, 2, L - 2); spot.y = clamp(spot.y, 2, W - 2);
      return spot;
    }

    /* Sundulan/salto dari umpan silang open play: sayap membawa bola ke sisi gawang, lalu melambungkan ke penyundul. */
    enterCross(s) {
      const a = s.a, h = this.ball.holder, sh = s.sh, dir = dirOf(a), gx = a === 0 ? L : 0;
      const wide = new Set(["LW", "RW", "LM", "RM", "LB", "RB", "LWB", "RWB"]);
      const pool = this.P[a].filter((p) => p.slot !== "GK" && p !== sh);
      const byKey = s.key && pool.includes(s.key) ? s.key : null;
      s.crosser = byKey || pool.filter((p) => wide.has(p.slot)).sort((p, q) => d2(p, h) - d2(q, h))[0] || pool.sort((p, q) => d2(p, h) - d2(q, h))[0];
      const c = s.crosser;
      s.phase = "cross"; s.t = 0; s.hold = true;
      s.side = c.y < CY ? -1 : 1;
      s.cpt = { x: toX(a, 0.89), y: s.side < 0 ? 5 : W - 5 };
      s.spot = { x: gx - dir * 9.5, y: CY - s.side * 2.5 };
      s.step = h === c ? "run" : "toCrosser";
      if (s.step === "run") c.ovr = { x: s.cpt.x, y: s.cpt.y, urgent: true, sp: 0.9 };
      this.capShooter(s);
    }

    updateCross(s, dt) {
      const b = this.ball, c = s.crosser, sh = s.sh;
      if (s.step !== "fly") this.capShooter(s);
      if (s.step === "toCrosser") {
        if (b.mode === "held" && b.holder === c) { s.step = "run"; c.ovr = { x: s.cpt.x, y: s.cpt.y, urgent: true, sp: 0.9 }; }
        else if (b.mode === "held" && b.holder !== c && !s.passed && !this.isOffside(b.holder, c)) { s.passed = true; this.passTo(b.holder, c, { fast: true }); }
      } else if (s.step === "run") {
        if (b.mode === "held" && b.holder === c && (Math.hypot(c.x - s.cpt.x, c.y - s.cpt.y) < 2.5 || s.t > 10) && (!this.isOffside(c, sh) || s.t > 13)) {
          s.step = "fly";
          sh.ovr = { x: s.spot.x, y: s.spot.y, sp: 1, urgent: true };               // penyundul berlari ke titik di kotak penalti
          this.caption("Umpan silang " + this.nm(c), s.a, true);
          this.kick(c, s.spot.x, s.spot.y, { T: 1.35, ease: 1, hmax: 6, receiver: sh, noHome: true });
          s.t2 = 0;
        }
      } else if (s.step === "fly") {
        if (this.headChance(s)) { this.caption((s.ev.salto ? "Salto " : "Sundulan ") + this.nm(sh) + "!", s.a, true); this.fireShot(s); }
        else if (b.mode === "held" && b.holder === sh) {
          s.t2 += dt;
          if (s.t2 > 0.08) { this.caption((s.ev.salto ? "Salto " : "Sundulan ") + this.nm(sh) + "!", s.a, true); this.fireShot(s); }
        }
      }
      if (s.t > 21) { this.fireShot(s); return; }
      if (s.t > 18 && b.mode !== "flight" && !s.crossForced) { s.crossForced = true; s.step = "fly"; this.looseTo(sh, 14, true); }
    }

    /* Sundulan/salto hanya boleh mengenai bola yang masih melayang, dan hanya di dalam kotak penalti. */
    headChance(s) {
      const b = this.ball, sh = s.sh, f = b.f, gx = s.a === 0 ? L : 0;
      if (b.mode !== "flight" || !f || f.receiver !== sh) return false;
      if (f.T - f.t > 0.3 || Math.hypot(sh.x - b.x, sh.y - b.y) > 2.4) return false;
      return Math.abs(gx - sh.x) <= 16 && Math.abs(sh.y - CY) <= 20;
    }

    capShooter(s) {
      // sebelum umpan dilepas, penembak tidak boleh berdiri melewati garis offside
      const a = s.a, dir = dirOf(a), cap = toX(a, this.offsideDepth(a) - 0.012);
      const x = dir > 0 ? Math.min(s.spot.x, cap) : Math.max(s.spot.x, cap);
      s.sh.ovr = { x, y: s.spot.y, urgent: true, sp: 1 };
    }

    enterFeed(s) {
      if (s.ev.tipe === "sundul") { this.enterCross(s); return; }
      const b = this.ball, h = b.holder, a = s.a;
      s.phase = "feed"; s.t = 0; s.hold = true;
      s.spot = this.feasibleSpot(s, h === s.sh);
      const dh = depthOf(a, h.x);
      if (s.foulMode && !s.pen) {
        if (depthOf(a, s.spot.x) > 0.81) s.spot.x = toX(a, 0.77);
        s.full = { x: s.spot.x, y: s.spot.y };
      } else if (h !== s.sh && dh > depthOf(a, s.spot.x)) {
        s.spot.x = toX(a, Math.min(0.92, dh + 0.01));   // jangan umpan ke belakang di depan gawang
      }
      s.sh.ovr = { x: s.spot.x, y: s.spot.y, urgent: true, sp: 1 };
      if (s.ev.hasil === "anulir") {                       // gol yang akan dianulir: penembak sengaja berdiri melewati garis offside saat umpan dilepas
        const dir = dirOf(a), line = toX(a, this.offsideDepth(a));
        s.spot.x = clamp(dir > 0 ? Math.max(s.spot.x, line + 1.8) : Math.min(s.spot.x, line - 1.8), 2, L - 2);
        s.sh.ovr = { x: s.spot.x, y: s.spot.y, urgent: true, sp: 1 };
        if (!s.key || s.key === s.sh) s.key = this.P[a].filter((p) => p.slot !== "GK" && p !== s.sh && p !== h).sort((p, q) => d2(p, h) - d2(q, h))[0] || null;
        s.step = "queue"; s.useKey = !!s.key && h !== s.key;
        return;
      }
      const chainN = s.ev.hasil !== "anulir" && s.ev.hasil !== "direbut" ? Math.min((s.npas || 3) - 1, 5) : 0;
      const nearBox = dh >= 0.72 || (s.sh.inst && s.sh.inst.tembak_mode === "tembak_kotak");
      if (h === s.sh && chainN > 0 && !this.pending.length && !nearBox) { s.step = "queue"; s.chainSh = true; }      // hanya umpan balik jika masih jauh dari kotak
      else if (h === s.sh) { s.step = dh >= 0.80 && nearBox ? "ready" : "carry"; s.t2 = 0; s.sh.ovr = { x: s.full.x, y: s.full.y, urgent: true, sp: 0.92 }; }
      else {
        s.useKey = !!(s.key && h !== s.key && !this.pending.length && Math.hypot(h.x - s.key.x, h.y - s.key.y) < 30 && dh < 0.72 && depthOf(a, s.key.x) >= dh - 0.02);
        s.step = "queue";
      }
      // rangkaian umpan membangun serangan sebelum umpan akhir: makin dalam posisi bola, makin panjang
      if (s.ev.hasil !== "anulir" && s.step === "queue" && (h !== s.sh || s.chainSh)) {
        const lag = Math.max(0, this.pending.length - 3);
        s.chain = Math.max(0, Math.min((s.npas || 3) - 1 - lag, 6));
      }
    }

    /* Pilih rekan penghubung untuk rangkaian umpan: dekat, bebas, tidak offside, tidak kembali ke pengumpan tadi. */
    linkTarget(h, s) {
      const t = h.t, fwd = dirOf(t), opp = this.P[1 - t], dh = depthOf(t, h.x);
      let best = null, bs = -1e9;
      for (const q of this.P[t]) {
        if (q === h || q === s.sh || q.slot === "GK" || (h.lastFrom === q && this.rng() < 0.8)) continue;
        const dist = Math.hypot(q.x - h.x, q.y - h.y);
        if (dist < 6 || dist > 24) continue;
        if (this.isOffside(h, q)) continue;
        let od = 99, lane = 99;
        for (const o of opp) { od = Math.min(od, Math.hypot(o.x - q.x, o.y - q.y)); lane = Math.min(lane, distSeg(o.x, o.y, h.x, h.y, q.x, q.y)); }
        if (lane < 1.6) continue;
        const prog = ((q.x - h.x) * fwd) / 20, dq = depthOf(t, q.x);
        const cb = this.cue && !this.cue.done && !this.cue.fired && this.cue.ti === t && q.name === this.cue.name ? 1.8 : 0;     // skill menunggu: alirkan bola ke pemain itu
        const tgtB = q.isTarget ? 1.8 : 0;
        const backPen = dh > 0.72 && dq < dh - 0.02 ? -2.8 : 0;
        const sc = cb + tgtB + backPen + 0.7 * prog + 0.7 * clamp(od / 8, 0, 1) - 0.05 * Math.abs(dist - 12) + this.r(0, 0.5) - (dq > 0.82 ? 1 : 0) + (q.slot !== "CB" && dh > 0.25 ? 0.2 : 0);
        if (sc > bs) { bs = sc; best = q; }
      }
      return best;
    }

    /* Gol yang akan dianulir: bek lawan naik (jebakan offside) sampai penembak benar-benar lewat garis. */
    stepUp(s, hard) {
      const a = s.a, sh = s.sh, ds = depthOf(a, sh.x);
      for (const o of this.P[1 - a]) {
        if (o.slot === "GK" || depthOf(a, o.x) < ds - 0.012) continue;
        const x = toX(a, Math.max(0.05, ds - 0.02));
        o.ovr = { x, y: o.y, urgent: true, sp: 1 };
      }
    }

    /* Serangan balik/tusukan: bek lawan mengejar pembawa bola, rekan ikut maju sebagai pilihan umpan. */
    pressCarrier(s) {
      const a = s.a, b = this.ball, dir = dirOf(a), sh = s.sh;
      const car = b.mode === "held" ? b.holder : null;
      if (!car || car.t !== a) return;
      const gx = a === 0 ? L : 0;
      const defs = this.P[1 - a].filter((p) => p.slot !== "GK").sort((p, q) => d2(p, car) - d2(q, car));
      defs.slice(0, 2).forEach((d, i) => {
        const gs = depthOf(a, d.x) > depthOf(a, car.x) + 0.004;                     // bek sudah di sisi gawang?
        if (i === 0) {
          if (gs) d.ovr = { x: car.x + dir * 2.8, y: car.y + (CY - car.y) * 0.12, sp: 0.72, urgent: true };   // menahan: mundur teratur, jaga jarak
          else d.ovr = { x: car.x + car.vx * 0.7 + dir * 1.2, y: car.y + car.vy * 0.7, sp: 1, urgent: true };          // terlewati: kejar sekuat tenaga
        } else {
          const cx = lerp(car.x, gx, 0.22), cy = lerp(car.y, CY, 0.4);                                              // bek kedua menutup jalur ke gawang
          d.ovr = gs ? { x: cx, y: cy, sp: 0.85, urgent: true } : { x: car.x + car.vx * 0.9 + dir * 1.5, y: car.y + car.vy * 0.9, sp: 1, urgent: true };
        }
      });
      for (const d of defs.slice(2, 5)) {                                         // sisanya turun ke sisi gawang bola
        if (depthOf(a, d.x) < depthOf(a, car.x) + 0.03) d.ovr = { x: car.x + dir * 6, y: lerp(d.y, CY, 0.4), sp: 1, urgent: true };
      }
    }

    /* Bek mengejar pembawa bola di posisi sebenarnya dan menekel tanpa teleport pemain. */
    updateTackle(s, dt) {
      const sh = s.sh, a = s.a, dir = dirOf(a);
      if (!s.tk) s.tk = this.P[1 - a].find((p) => p.name === s.ev.bek) || this.P[1 - a].filter((p) => p.slot !== "GK").sort((p, q) => d2(p, sh) - d2(q, sh))[0];
      const tk = s.tk;
      if (!tk) { this.fireShot(s); return; }
      const d = Math.hypot(tk.x - sh.x, tk.y - sh.y), gs = depthOf(a, tk.x) > depthOf(a, sh.x);
      tk.ovr = gs ? { x: sh.x + dir * 0.9, y: sh.y, sp: 1.12, urgent: true } : { x: sh.x + sh.vx * 0.35, y: sh.y + sh.vy * 0.35, sp: 1.15, urgent: true };
      const boxNow = inPenBox(a, sh.x, sh.y);
      if (s.foulMode && !s.pen && depthOf(a, sh.x) > 0.825) {
        sh.ovr = { x: toX(a, 0.77), y: clamp(sh.y, 12, W - 12), sp: 0.55, urgent: true };
      } else if (s.foulMode && s.pen && !boxNow) {
        // penalti: kontak harus terjadi DI DALAM kotak, jadi pembawa bola menusuk masuk kotak dulu
        sh.ovr = { x: toX(a, 0.9), y: clamp(sh.y, CY - 12, CY + 12), sp: 0.8, urgent: true };
      } else if (s.t > 1.2 && d > 2.0) {
        // jangan mematung menunggu ditekel: terus menggiring ke depan/ruang kosong, bek mengejar
        const gx = toX(a, s.pen ? 0.93 : 0.9);
        const tx = dir > 0 ? Math.min(sh.x + dir * 4, gx) : Math.max(sh.x + dir * 4, gx);
        sh.ovr = { x: clamp(tx, 2, L - 2), y: clamp(sh.y + (CY - sh.y) * 0.12, 4, W - 4), sp: 0.55, urgent: true };
      }
      if (s.foulMode) {
        const dp = depthOf(a, sh.x);
        const okZone = s.pen ? boxNow && dp >= 0.855 && Math.abs(sh.y - CY) < PEN_HW - 1 : dp >= 0.58 && dp <= 0.83 && !boxNow;
        if ((okZone && d < 1.8 && s.t > 0.5) || (okZone && s.t > 7.5 && d < 3.4) || (okZone && s.t > 10.5) || s.t > 16) this.foulNow(s);
        return;
      }
      if ((d < 1.65 && s.t > 0.6) || s.t > 8.5) this.tackleNow(s);
    }

    tackleNow(s) {
      const b = this.ball, sh = s.sh, tk = s.tk || this.P[1 - s.a].filter((p) => p.slot !== "GK").sort((p, q) => d2(p, sh) - d2(q, sh))[0];
      s.hold = false;
      this.reveal(s.info);
      this.caption(this.nm(tk) + " menutup dan merebut bola dari " + this.nm(sh), 1 - s.a, true);
      sh.ovr = null; tk.ovr = null;
      this.setPose(tk, Math.hypot(tk.x - sh.x, tk.y - sh.y) < 3.5 ? "slide" : "tackle", 0.65);
      this.looseTo(tk, 7.5, true); b.loose.steal = true;
      s.phase = "save"; s.t = 0;
    }

    pressured(s, r) {
      const car = this.ball.holder; if (!car) return false;
      return this.P[1 - s.a].some((p) => p.slot !== "GK" && Math.hypot(p.x - car.x, p.y - car.y) < r);
    }

    supportRuns(s) {
      const a = s.a, dir = dirOf(a), sh = s.sh, car = this.ball.holder || sh;
      const line = toX(a, this.offsideDepth(a) - 0.01);
      if (!s.sup) {
        s.sup = this.P[a].filter((p) => p.slot !== "GK" && p !== car && p !== sh)
          .sort((p, q) => Math.abs(p.x - car.x - dir * 6) + Math.abs(p.y - car.y) * 0.4 - (Math.abs(q.x - car.x - dir * 6) + Math.abs(q.y - car.y) * 0.4)).slice(0, 2);
        s.supSide = car.y < CY ? 1 : -1;
      }
      s.sup.forEach((p, i) => {
        if (p === car) { p.ovr = null; return; }
        const side = i === 0 ? s.supSide : -s.supSide;
        const ahead = i === 0 ? 9 : -3;
        let x = car.x + dir * ahead; x = dir > 0 ? Math.min(x, line) : Math.max(x, line);
        p.ovr = { x: clamp(x, 3, L - 3), y: clamp(CY + side * (i === 0 ? 13 : 9), 3, W - 3), sp: 0.98, urgent: true };
      });
    }

    wallMate(s) {
      const a = s.a, dir = dirOf(a), car = this.ball.holder;
      const cands = (s.sup || []).filter((p) => p !== car && !this.isOffside(car, p) && Math.hypot(p.x - car.x, p.y - car.y) > 7 && Math.hypot(p.x - car.x, p.y - car.y) < 28 && (p.x - car.x) * dir > -4);
      if (!cands.length) return null;
      const free = (p) => Math.min(...this.P[1 - a].filter((o) => o.slot !== "GK").map((o) => Math.hypot(o.x - p.x, o.y - p.y)));
      return cands.sort((p, q) => free(q) - free(p))[0];
    }

    updateFeed(s, dt) {
      const b = this.ball, sh = s.sh;
      if (s.ev.hasil !== "anulir" && ["carry", "wallOut", "wallBack", "toShooter", "ready"].includes(s.step)) {
        this.pressCarrier(s);
        if (s.step === "carry" || s.step === "toShooter") this.supportRuns(s);
      }
      if (s.ev.hasil === "anulir" && (s.step === "queue" || s.step === "toKey")) this.stepUp(s, s.t > 7);
      // Jika bola diam di skrip, suruh pemain terdekat berlari menjemput bola (bukan membuat bola jalan sendiri)
      if (b.mode === "static" && s.step !== "ready") {
        const rec = this.P[s.a].filter((p) => p.slot !== "GK").sort((p, q) => d2(p, b) - d2(q, b))[0] || sh;
        rec.ovr = { x: b.x, y: b.y, sp: 1.15, urgent: true };
        if (Math.hypot(rec.x - b.x, rec.y - b.y) < 1.55) { rec.ovr = null; this.giveBall(rec); }
      }
      switch (s.step) {
        case "carry": {
          if (b.mode === "held" && b.holder !== sh) {
            if (b.holder.t === s.a) { s.step = "toShooter"; this.passTo(b.holder, sh, { fast: true }); }
            else if (s.t > 4) this.looseTo(sh, 12, true);
            break;
          }
          if (b.mode !== "held" || b.holder !== sh) break;
          if (s.ev.hasil === "direbut") { s.walls = 1; this.updateTackle(s, dt); break; }
          const far = Math.hypot(sh.x - s.full.x, sh.y - s.full.y);
          const inBoxNow = depthOf(s.a, sh.x) >= 0.79 && Math.abs(sh.y - CY) < 22;
          if (far < 3 || s.t > 13 || (inBoxNow && ((sh.inst && sh.inst.tembak_mode === "tembak_kotak") || sh.slot === "ST"))) { s.step = "ready"; s.t2 = 0; break; }
          if (!s.walls && !inBoxNow && far > 13 && this.pressured(s, 7.5)) {            // ditekan bek saat jauh dari kotak: oper & minta kembali
            const m = this.wallMate(s);
            if (m && depthOf(s.a, m.x) >= depthOf(s.a, sh.x) - 0.04) {
              s.walls = 1; s.mate = m; s.step = "wallOut"; s.t3 = 0;
              this.caption(this.nm(sh) + " ditekan bek, mengoper ke " + this.nm(m), s.a, true);
              this.passTo(sh, m, {});
            }
          }
          break;
        }
        case "wallOut":
          if (b.mode === "held" && b.holder === s.mate) {
            s.t3 += dt;
            const dir = dirOf(s.a), line = toX(s.a, this.offsideDepth(s.a) - 0.01);
            const tx = dir > 0 ? Math.min(s.full.x, line) : Math.max(s.full.x, line);
            sh.ovr = { x: tx, y: s.full.y, urgent: true, sp: 1 };
            if (s.t3 > 0.35 && !this.isOffside(s.mate, sh)) { s.step = "toShooter"; this.passToSpot(s.mate, sh, { x: clamp(sh.x + dir * 7, 2, L - 2), y: sh.y + (CY - sh.y) * 0.15 }); }
            else if (s.t3 > 2.8) { s.step = "toShooter"; this.passTo(s.mate, sh, {}); }
          } else if (b.mode === "held" && b.holder === sh) { s.step = "ready"; s.t2 = 0; }
          else if (b.mode === "held" && b.holder && b.holder.t === s.a) {
            s.step = "toShooter"; this.passTo(b.holder, sh, { fast: true });
          }
          break;
        case "queue": {
          if (b.mode !== "held") break;
          const h = b.holder, rcv = s.useKey ? s.key : sh;
          if (h.t !== s.a) { if (s.t > 3) this.looseTo(sh, 12, true); break; }
          if (s.ev.hasil === "anulir") {
            if (h === sh) { if (s.key) { s.useKey = true; s.step = "toKey"; this.passTo(h, s.key, { fast: true }); } else { s.step = "ready"; s.t2 = 0; } break; }
            if (!s.useKey && !this.isOffside(h, sh) && s.t < 12) break;                // tunggu penembak benar-benar offside
          } else {
            if (h === sh && !(s.chainSh && s.chain > 0 && s.t < 10)) { s.step = "ready"; s.t2 = 0; break; }
            if (h !== sh || s.chain > 0) this.capShooter(s);
            if (this.isOffside(h, rcv) && s.t < 4) break;                                // tunggu sampai posisinya sah
          }
          if (s.chain > 0 && s.t < 10 && s.ev.hasil !== "anulir") {                      // rangkaian umpan pendek dulu
            if (h.holdT < 0.3) break;
            const lk = this.linkTarget(h, s);
            s.chain--;
            if (lk) { this.passTo(h, lk, {}); break; }
          }
          if (h === sh && !s.useKey) { s.step = "ready"; s.t2 = 0; break; }
          if (s.useKey) { s.step = "toKey"; this.passTo(h, s.key, { fast: true }); }
          else { s.step = "toShooter"; this.passToSpot(h, sh, s.spot); sh.ovr = { x: s.spot.x, y: s.spot.y, urgent: true, sp: 1 }; }
          break;
        }
        case "toKey":
          if (b.mode === "held" && b.holder === s.key) {
            if (s.ev.hasil !== "anulir") this.capShooter(s);
            if (s.ev.hasil === "anulir" ? (this.isOffside(s.key, sh) || s.t > 12) : (!this.isOffside(s.key, sh) || s.t > 6)) {
              s.step = "toShooter"; this.passToSpot(s.key, sh, s.spot); sh.ovr = { x: s.spot.x, y: s.spot.y, urgent: true, sp: 1 };
            }
          } else if (b.mode === "held" && b.holder === sh) { s.step = "ready"; s.t2 = 0; }
          else if (b.mode === "held" && b.holder && b.holder.t === s.a) {
            this.passTo(b.holder, s.key || sh, { fast: true });
          }
          break;
        case "toShooter":
          if (b.mode === "held" && b.holder === sh) { s.step = "ready"; s.t2 = 0; }
          else if (b.mode === "held" && b.holder && b.holder.t === s.a) {
            if ((b.holder.holdT || 0) > 0.4) this.passTo(b.holder, sh, { fast: true });
          }
          break;
        case "ready":
          if (!s.forced && s.full && s.ev.hasil !== "anulir" && s.t < 13 && b.mode === "held" && b.holder === sh && Math.hypot(sh.x - s.full.x, sh.y - s.full.y) > 6 && depthOf(s.a, sh.x) < 0.78) {
            // menerima bola jauh dari posisi tembak: giring dulu sampai dekat gawang
            s.step = "carry"; sh.ovr = { x: s.full.x, y: s.full.y, urgent: true, sp: 0.9 }; break;
          }
          if (s.ev.hasil === "direbut") { if (s.foulMode) { s.step = "carry"; s.walls = 1; this.updateTackle(s, dt); return; } this.tackleNow(s); return; }
          s.t2 += dt;
          if (s.t2 > 0.22) this.fireShot(s);
          return;
        default: break;
      }
      if (!s.forced && s.t > 14.0) {                           // pengaman SEKALI (tidak mengulang looseTo tiap frame!)
        s.forced = true;
        if (b.mode === "held" && b.holder === sh) { s.step = "ready"; s.t2 = 0.1; }
        else { this.looseTo(sh, 14, true); s.step = "ready"; s.t2 = 0; }
      } else if (s.t > 18.0) {                                 // batas mutlak: langsung selesaikan skrip agar tidak pernah macet
        if (s.ev.hasil === "direbut" && !s.foulMode) this.tackleNow(s);
        else this.fireShot(s);
      }
    }

    fireShot(s) {
      this.fireSk(s.info, true);
      s.hold = false;
      const a = s.a, sh = s.sh, ev = s.ev, b = this.ball;
      if (b.mode === "held" && b.holder !== sh) { b.x = sh.x; b.y = sh.y; }
      if (b.mode === "static" || b.mode === "held" || b.mode === "loose") { b.holder = null; b.mode = "static"; }
      const dirA = dirOf(a), gx = a === 0 ? L : 0;
      const gk = this.P[1 - a].find((p) => p.slot === "GK");
      const side = this.rng() < 0.5 ? -1 : 1;
      let spd = { kotak: 27, jauh: 30, tbebas: 26, penalti: 24, sundul: 20 }[ev.tipe] || 26;
      const sk = ev.sk, skk = ev.skk;
      let x1 = gx + dirA * 0.9, y1, hmax = ev.tipe === "jauh" ? 1.8 : ev.tipe === "tbebas" ? 2.0 : ev.salto ? 2.6 : 0.5;
      let dive = null;
      if (ev.hasil === "gol" || ev.hasil === "anulir") {
        y1 = CY + side * this.r(2.0, 3.3);
        const wrong = ev.tipe === "penalti" && this.rng() < 0.6;
        dive = { x: gx - dirA * 0.8, y: CY + (wrong ? -side : side) * this.r(1.2, 2.4), sp: 1 };
      } else if (ev.hasil === "blok") {
        // tembakan membentur bek yang menutup jalur
        const bl = this.P[1 - a].filter((p) => p.slot !== "GK" && (a === 0 ? p.x > b.x : p.x < b.x))
          .sort((p, q) => Math.abs(p.y - (b.y + (CY - b.y) * 0.5)) - Math.abs(q.y - (b.y + (CY - b.y) * 0.5)) || d2(p, b) - d2(q, b))[0];
        s.blocker = bl || null;
        if (bl) { x1 = bl.x - dirA * 0.4; y1 = bl.y; hmax = 0.4; dive = null; }
        else { y1 = CY + side * this.r(4, 7); x1 = gx + dirA * 3; hmax = 0.4; }
      } else if (ev.hasil === "selamat" && ev.sergap && gk) {
        // Rush Out: kiper maju dari garis gawang dan menyergap bola di depan kotak
        const gp = { x: gx - dirA * this.r(9, 12.5), y: clamp(b.y, CY - 4, CY + 4) * 0.5 + CY * 0.5 };
        x1 = gp.x; y1 = gp.y; hmax = 0.3;
        dive = { x: gp.x, y: gp.y, sp: 1, urgent: true };
        s.sergap = true;
        this.caption("Kiper " + this.nm(gk) + " maju menyergap bola!", 1 - a, true);
      } else if (ev.hasil === "selamat") {
        y1 = CY + side * (skk === "far_reach" ? this.r(3.0, 3.6) : this.r(0.6, 2.8)); x1 = gx - dirA * 0.6;       // Far Reach: bola mengarah ke sudut, kiper menjangkau jauh
        dive = { x: gx - dirA * 0.8, y: y1, sp: 1, urgent: true };
      } else {
        // melenceng: bola melewati garis gawang di samping tiang atau di atas mistar, lalu keluar lapangan
        const dLine = Math.max(4, Math.abs(gx - b.x));
        if (this.rng() < 0.7) { y1 = CY + side * this.r(4.6, 9.5); x1 = gx + dirA * this.r(5, 9); hmax = 0.5; }
        else {
          y1 = CY + side * this.r(0.5, 3.0); x1 = gx + dirA * this.r(6, 10);
          const ul = dLine / (dLine + Math.abs(x1 - gx));
          hmax = Math.max(5, 3.6 / (4 * ul * (1 - ul)));                              // di garis gawang bola lebih tinggi dari mistar (2,44 m)
        }
        dive = { x: gx - dirA * 0.8, y: CY + clamp(y1 - CY, -2.5, 2.5) * 0.6, sp: 0.9 };
      }
      // gaya tembakan khas skill penembak
      let curve = 0, panenka = false;
      const cs = side * (this.rng() < 0.5 ? 1 : -1);
      if (sk === "finesse_shot") { curve = cs * 4.5; hmax = Math.max(hmax, 1.6); spd = 23; if (ev.hasil === "gol") y1 = CY + side * 3.2; }
      else if (sk === "power_shot") { spd = 38; hmax = Math.min(hmax, 0.6); }
      else if (sk === "low_driven_shot") { spd = 34; hmax = 0; }
      else if (sk === "chip_shot") { hmax = 4.4; spd = 14; }
      else if (sk === "acrobatic") { hmax = Math.max(hmax, 2.2); }
      else if (sk === "precision_header") { curve = cs * 1.5; if (ev.hasil === "gol") y1 = CY + side * 3.3; }
      else if (sk === "long_shoot") { spd = 38; curve = cs * 2.2; hmax = Math.max(hmax, 1.3); }
      else if (sk === "free_kick" || sk === "dead_ball") { curve = cs * 5.5; hmax = 3.2; spd = 22; }
      else if (sk === "penalti_taker" && ev.hasil === "gol" && this.rng() < 0.4) { panenka = true; hmax = 1.8; spd = 11; y1 = CY; dive = { x: gx - dirA * 0.8, y: CY + side * 2.2, sp: 1 }; this.caption(this.nm(sh) + " mencoba Panenka!", a, true); }
      if (sk && sk !== "penalti_taker") this.caption(this.nm(sh) + { finesse_shot: " melepas tembakan melengkung", power_shot: " menembak sekuat tenaga", low_driven_shot: " menembak mendatar menyusur tanah", chip_shot: " menyendok bola", acrobatic: " mencoba tendangan akrobatik", precision_header: " menyundul terarah", long_shoot: " menembak dari jauh", free_kick: " melengkungkan tendangan bebas", dead_ball: " melengkungkan tendangan bebas" }[sk], a, true);
      if (gk && dive) { gk.ovr = dive; gk.boost = skk === "far_reach" ? 2.3 : 1.6; }
      // pemain lain berhenti memaksakan posisi khusus
      for (const t of [0, 1]) for (const p of this.P[t]) if (p !== gk) p.ovr = null;
      const T = Math.max(s.sergap ? 1.1 : 0.25, Math.hypot(x1 - b.x, y1 - b.y) / (s.sergap ? 16 : spd));
      const pz = ev.salto || sk === "acrobatic" ? ["salto", 1.0, 0.38] : ev.tipe === "sundul" ? ["header", 0.85, 0.42] : ["shoot", 0.6, 0.3];
      if (gk && dive) {
        const ddx = dive.x - gk.x, ddy = dive.y - gk.y;
        if (Math.abs(ddy) > 0.9 && ev.hasil !== "melenceng") this.setPose(gk, "dive", 1.0, { dx: ddx, dy: ddy });
        else this.setPose(gk, "catch", 0.8);
      }
      this.kick(sh, x1, y1, { T, ease: 1, hmax, curve, receiver: null, fx: sk ? SKFX[sk] : null, pose: pz, onArrive: () => this.shotArrived(s) });
      s.phase = "flight";
    }

    shotArrived(s) {
      const a = s.a, ev = s.ev, b = this.ball;
      if (ev.hasil !== "anulir") this.reveal(s.info);                                // gol yang akan dianulir baru diumumkan setelah VAR
      const gk = this.P[1 - a].find((p) => p.slot === "GK");
      if (ev.hasil === "gol" || ev.hasil === "anulir") {
        s.phase = "celebrate"; s.t = 0;
        const ls = this.lastSnap;
        if (ev.hasil === "gol" && this.onVar && ls && ls.name === s.sh.name && this.time - ls.time < 14 && ls.snap.margin >= 0 && (ls.snap.margin < 4 || this.rng() < 0.2)) this.onVar({ kind: "goal", verdict: "onside", ...ls.snap });
        const sc = s.sh, gx = a === 0 ? L : 0, dirA = dirOf(a);
        sc.ovr = { x: gx - dirA * 6, y: sc.y < CY ? 4 : W - 4, urgent: true, sp: 1 };
        s.mates = this.P[a].filter((p) => p.slot !== "GK" && p !== sc).sort((p, q) => d2(p, sc) - d2(q, sc)).slice(0, 3);
        this.setPose(sc, "celebrate", 3.4, { loop: 9 });
        s.mates.forEach((m) => this.setPose(m, "celebrate2", 3.2, { loop: 7 }));
        for (const p of this.P[1 - a]) if (p.slot !== "GK") p.ovr = { x: p.x, y: p.y, sp: 0 };
        if (gk) { gk.boost = 1; gk.ovr = { x: gk.x, y: gk.y, sp: 0 }; }
        b.mode = "static";
      } else if (ev.hasil === "blok") {
        s.phase = "save"; s.t = 0;
        if (gk) { gk.ovr = null; gk.boost = 1; }
        const bl = s.blocker || this.P[1 - a].filter((p) => p.slot !== "GK").sort((p, q) => d2(p, b) - d2(q, b))[0];
        if (ev.sudut) {
          const gx = a === 0 ? L : 0, dirA = dirOf(a), outY = CY + (b.y < CY ? -this.r(6.0, 11.0) : this.r(6.0, 11.0));
          s.phase = "deflect_out"; s.t = 0;
          this.caption(`Tembakan diblok ${this.nm(bl)}, bola keluar garis gawang! Tendangan sudut!`, a, true);
          this.kick(bl, gx + dirA * 0.7, outY, { T: 0.48, ease: 1, hmax: 1.6, noHome: true, noOffside: true, onArrive: () => { if (this.script === s) this.startRestart("corner", a, { x: gx, y: b.y < CY ? 0 : W }, null); } });
          this.stat.umpan--; this.ps(bl).pas--;
          return;
        }
        this.looseTo(bl, 9);
      } else if (ev.hasil === "selamat") {
        s.phase = "save"; s.t = 0;
        if (gk) gk.ovr = null, gk.boost = 1;
        if (ev.sudut) {
          const gx = a === 0 ? L : 0, dirA = dirOf(a), outY = CY + (b.y < CY ? -this.r(6.0, 10.5) : this.r(6.0, 10.5));
          s.phase = "deflect_out"; s.t = 0;
          this.caption(`Kiper ${gk ? this.nm(gk) : ""} menepis bola melewati garis gawang! Tendangan sudut!`, a, true);
          this.kick(gk || this.P[1 - a][0], gx + dirA * 0.7, outY, { T: 0.45, ease: 1, hmax: 1.5, noHome: true, noOffside: true, onArrive: () => { if (this.script === s) this.startRestart("corner", a, { x: gx, y: b.y < CY ? 0 : W }, null); } });
          if (gk) { this.stat.umpan--; this.ps(gk).pas--; }
          return;
        }
        if (gk && ev.skk === "deflector") {                          // Deflector: bola ditepis jauh ke samping gawang
          const gx = a === 0 ? L : 0, dirA = dirOf(a), sx = b.y < CY ? 7 : W - 7, nb = this.P[1 - a].filter((p) => p.slot !== "GK").sort((p, q) => Math.hypot(p.x - (gx - dirA * 9), p.y - sx) - Math.hypot(q.x - (gx - dirA * 9), q.y - sx))[0];
          this.caption("Kiper " + this.nm(gk) + " menepis bola ke samping!", 1 - a, true);
          b.mode = "flight"; b.holder = null;
          b.f = { x0: b.x, y0: b.y, x1: gx - dirA * 9, y1: sx, T: 0.8, t: 0, ease: 1, hmax: 2.6, curve: 0, receiver: null, passerTeam: -1, onArrive: () => { if (nb) this.looseTo(nb, 8); }, noHome: true };
        } else if (gk) {
          if (Math.hypot(gk.x - b.x, gk.y - b.y) < 2.2) this.giveBall(gk);
          else this.looseTo(gk, 11, true);
          gk.holdNeed = this.r(0.8, 1.2);
          if (!gk.pose) this.setPose(gk, "catch", ev.skk === "cross_claimer" ? 1.0 : 0.8);
          if (ev.skk === "cross_claimer") this.caption("Kiper " + this.nm(gk) + " menangkap umpan silang!", 1 - a, true);
        }
      } else {
        s.phase = "out"; s.t = 0;
        if (gk) { gk.ovr = null; gk.boost = 1; }
        if (this.onSfx && b.f && Math.abs(b.f.y1 - CY) >= 3.6 && Math.abs(b.f.y1 - CY) <= 4.8 && this.rng() < 0.35) {
          this.onSfx("post", 1);
          this.caption("Membentur tiang gawang!", a, true);
        }
      }
    }

    startShootoutKick({ a, shooter, gk, scored, side, onDone }) {
      const teamA = this.P[a] || [], teamB = this.P[1 - a] || [];
      const sh = teamA.find((p) => p.name === shooter) || teamA.find((p) => p.slot !== "GK") || teamA[0];
      const gkp = teamB.find((p) => p.name === gk) || teamB.find((p) => p.slot === "GK") || teamB[0];
      if (!sh || !gkp) { if (onDone) onDone(!!scored); return; }
      const gx = a === 0 ? L : 0, dirA = dirOf(a), spotX = a === 0 ? L - 11 : 11;
      for (const t of [0, 1]) {
        let idx = 0;
        for (const p of this.P[t]) {
          p.pose = null; p.ovr = null; p.urgent = false; p.stun = 0; p.vx = 0; p.vy = 0; p.mv = false;
          if (p === sh) {
            p.x = p.tx = p.dtx = spotX - dirA * 3.8;
            p.y = p.ty = p.dty = CY + 0.35;
            p.hx = dirA; p.hy = 0;
          } else if (p === gkp) {
            p.x = p.tx = p.dtx = gx - dirA * 0.35;
            p.y = p.ty = p.dty = CY;
            p.hx = -dirA; p.hy = 0;
          } else {
            const row = Math.floor(idx / 5), col = idx % 5;
            const cx = L * 0.5 - dirA * (2.5 + row * 2.5 + t * 2);
            const cy = CY + (col - 2) * 3.2;
            p.x = p.tx = p.dtx = cx;
            p.y = p.ty = p.dty = cy;
            p.hx = dirA; p.hy = 0;
            idx++;
          }
        }
      }
      this.script = null; this.want = null; this.offQ = []; this.lastKick = null;
      Object.assign(this.ball, { mode: "static", holder: null, f: null, x: spotX, y: CY, h: 0, vh: 0 });
      this.poss = a;
      this.caption(`Adu Penalti: ${this.nm(sh)} bersiap menendang...`, a, true);
      this._shootout = {
        a, sh, gk: gkp, scored: !!scored, gx, dirA, spotX,
        side: side || (this.rng() < 0.5 ? -1 : 1),
        t: 0, stage: "ready", onDone: typeof onDone === "function" ? onDone : null,
      };
    }

    shootoutStep(dt) {
      const s = this._shootout;
      if (!s) return;
      s.t += dt;
      if (s.stage === "ready") {
        if (s.t >= 0.45) {
          s.stage = "run"; s.t = 0;
          const runTx = s.spotX - s.dirA * 0.55;
          s.sh.tx = runTx; s.sh.ty = CY;
          s.sh.ovr = { x: runTx, y: CY, urgent: true, sp: 0.72 };
        }
        return;
      }
      if (s.stage === "run") {
        if (Math.hypot(s.sh.x - s.spotX, s.sh.y - CY) < 0.95 || s.t >= 1.15) {
          s.sh.ovr = null; s.sh.tx = s.sh.x; s.sh.ty = s.sh.y; s.sh.vx = 0; s.sh.vy = 0;
          const offTarget = !s.scored && this.rng() < 0.35;
          const ty = CY + s.side * (s.scored ? this.r(1.8, 3.1) : (offTarget ? this.r(4.1, 5.1) : this.r(1.4, 2.6)));
          const gkSide = !s.scored && !offTarget ? s.side : (this.rng() < 0.72 ? -s.side : s.side);
          const diveY = CY + gkSide * 2.5;
          s.gk.tx = s.gx - s.dirA * 0.45; s.gk.ty = diveY;
          s.gk.ovr = { x: s.gk.tx, y: diveY, urgent: true, sp: 1.35 };
          this.setPose(s.gk, "dive", 0.9, { f0: 0.08 });
          s.stage = "flight"; s.t = 0;
          const tx = s.scored ? s.gx + s.dirA * 0.8 : (offTarget ? s.gx + s.dirA * 0.5 : s.gx - s.dirA * 0.55);
          this.kick(s.sh, tx, ty, {
            T: 0.44, ease: 0.8, hmax: s.scored ? 1.15 : 1.45, curve: 0, noHome: true,
            pose: ["shoot", 0.55, 0.25],
            onArrive: () => {
              if (this._shootout !== s) return;
              s.gk.ovr = null;
              this.ball.mode = "static";
              if (s.scored) {
                if (this.onSfx) this.onSfx("goal", 1);
                this.setPose(s.sh, "celebrate", 1.1);
                this.caption("GOL PENALTI! " + this.nm(s.sh), s.a, true);
              } else if (offTarget) {
                if (this.onSfx) this.onSfx("post", 1);
                this.caption("MELENCENG! " + this.nm(s.sh) + " gagal!", s.a, true);
              } else {
                this.ball.x = s.gx - s.dirA * 1.4; this.ball.h = 0.25; this.ball.vh = 2.2;
                if (this.onSfx) this.onSfx("save", 1);
                this.caption("DITEPIS! Kiper " + this.nm(s.gk) + " menepis penalti!", 1 - s.a, true);
              }
              s.stage = "post"; s.t = 0;
            },
          });
        }
        return;
      }
      if (s.stage === "flight") {
        if (s.t >= 2.0) { s.stage = "post"; s.t = 0; }
        return;
      }
      if (s.stage === "post" && s.t >= 1.1) {
        s.sh.ovr = null; s.gk.ovr = null;
        this._shootout = null;
        if (s.onDone) s.onDone(s.scored);
      }
    }
  }

  const api = { Choreo, L, W, CY };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ChoreoLib = api;
})(typeof window !== "undefined" ? window : globalThis);
