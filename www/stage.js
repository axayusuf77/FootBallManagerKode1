"use strict";
/* Panggung siaran: kamera miring, stadion, lapangan, gawang berjaring, pemain pixel, bola, dan replay gol.
   Semua koordinat dunia dalam meter (lapangan 105 x 68); proj() mengubahnya ke piksel layar. */
const ST = {
  cv: null, ctx: null, cw: 0, chh: 0, dpr: 1, follow: true,
  cam: { x: 52.5, y: 34, S: 6 }, PERSP: 0.006, EX: 1.6, yaw: 0, yc: 1, ys: 0,
  ph: new Map(), calls: new Map(), callAt: 0, rec: [], recT: 0, replay: null, replayQ: null, wasHeld: false,
};
const PLm = 105, PWm = 68, CYm = 34;
try { ST.follow = localStorage.getItem("fm-cam") !== "0"; } catch (e) { /* abaikan */ }

ST.resize = function (cv) {
  ST.cv = cv; ST.ctx = cv.getContext("2d");
  const r = cv.getBoundingClientRect();
  if (!r.width) return false;
  ST.dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(r.width * ST.dpr); cv.height = Math.round(r.height * ST.dpr);
  ST.ctx.setTransform(ST.dpr, 0, 0, ST.dpr, 0, 0);
  ST.cw = r.width; ST.chh = r.height;
  ST.cam.S = ST.targetS();
  return true;
};
ST.targetS = function (src) {
  const fit = (ST.cw - 24) / (PLm * (1 + ST.PERSP * 34));
  if (ST.replay) { const r = ST.replay, z = r.frames ? r.i / r.frames.length : 0; const yawK = Math.abs(ST.yaw) / (Math.PI / 2); return Math.min(18, ST.cw / (44 + 22 * yawK)) * (1 + 0.45 * Math.max(0, Math.min(1, (z - 0.5) / 0.35)) * (1 - 0.35 * yawK)); }   // mendekat menuju momen gol
  const o = src && src.offsideAt;
  if (o && src.time - o.t < 2.6) return Math.max(fit * 2.0, Math.min(22, ST.cw / 28));
  return ST.follow ? Math.max(fit * 1.35, Math.min(14, ST.cw / 56), Math.min(9, ST.chh / 76)) : fit;   // kamera sedikit lebih lebar: ruang antar pemain terlihat lega
};
const PY = () => ST.chh * 0.56;                             // baris layar tempat y = cam.y berada
ST.proj = function (x, y, h) {
  const c = ST.cam, ox = x - c.x, oy = y - c.y, dx = ox * ST.yc - oy * ST.ys, dy = ox * ST.ys + oy * ST.yc, k = ST.PERSP, sc = 1 + k * dy, S = c.S;
  return { x: ST.cw / 2 + dx * S * sc, y: PY() + (dy + 0.5 * k * dy * dy) * S * T_SIN - (h || 0) * S * sc * T_COS, s: S * sc };
};

/* ---------------------------------------------------------------- kamera */
ST.camUpdate = function (dt, ball, src) {
  const c = ST.cam, S0 = ST.targetS(src);
  c.S += (S0 - c.S) * Math.min(1, dt * 3);
  // sudut kamera replay: mulai dari samping, lalu berputar ke belakang penyerang saat mendekati gol
  let yt = 0;
  if (ST.replay) {
    const r = ST.replay, z = r.i / r.frames.length, last = r.frames[r.frames.length - 1].ball;
    r.dirX = r.dirX || (last.x > PLm / 2 ? 1 : -1);
    const e = Math.max(0, Math.min(1, (z - 0.38) / 0.22)), se = e * e * (3 - 2 * e); yt = (ST.baseYaw || 0) * (1 - se) + -r.dirX * (Math.PI / 2) * se * 0.92;
  } else yt = ST.baseYaw || 0;
  ST.yaw = yt; ST.yc = Math.cos(yt); ST.ys = Math.sin(yt);
  let tx = PLm / 2, ty = CYm;
  const o = !ST.replay && src && src.offsideAt && src.time - src.offsideAt.t < 2.6 ? src.offsideAt : null;
  if (o) {
    const halfW = ST.cw / 2 / c.S, halfH = ST.chh * 0.5 / (c.S * T_SIN);
    const mx = o.att && o.def ? (o.att.x + o.def.x) / 2 : o.x;
    const my = o.att && o.def ? (o.att.y + o.def.y) / 2 : o.y;
    tx = halfW * 2 >= PLm + 6 ? PLm / 2 : Math.max(halfW - 4, Math.min(PLm - halfW + 4, mx));
    ty = halfH * 2 >= PWm + 10 ? CYm : Math.max(CYm - 20, Math.min(CYm + 20, my));
  } else if (Math.abs(yt) > 0.02 && ball) {                                         // kamera berputar: pusatkan pada bola
    tx = Math.max(12, Math.min(PLm - 12, ball.x)); ty = Math.max(14, Math.min(PWm - 14, ball.y));
  } else if ((ST.follow || ST.replay) && ball) {
    const halfW = ST.cw / 2 / c.S, halfH = ST.chh * 0.5 / (c.S * T_SIN);
    tx = ball.x; ty = ball.y;
    tx = halfW * 2 >= PLm + 8 ? PLm / 2 : Math.max(halfW - 5, Math.min(PLm - halfW + 5, tx));
    ty = Math.max(CYm - 16 + 0, Math.min(CYm + 16, ty));
    if (halfH * 2 >= PWm + 14) ty = CYm;
  }
  let kc = Math.min(1, dt * (o ? 4.5 : (ST.follow || ST.replay ? 2.8 : 5)));
  if (!ST.replay && src && src.cutN && src.cutN !== ST._cutN) { ST._cutN = src.cutN; kc = 1; }   // potong adegan bola mati: kamera langsung pindah
  c.x += (tx - c.x) * kc; c.y += (ty - c.y) * kc;
};

/* ---------------------------------------------------------------- stadion */
let _crowd = null;
function crowdCanvas() {
  if (_crowd) return _crowd;
  const c = document.createElement("canvas"); c.width = 640; c.height = 160;
  const g = c.getContext("2d"); let s = 12345;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const grd = g.createLinearGradient(0, 0, 0, 160); grd.addColorStop(0, "#080b16"); grd.addColorStop(1, "#18203a");
  g.fillStyle = grd; g.fillRect(0, 0, 640, 160);
  const cols = ["#d94a3d", "#e8e8ee", "#3b6fd8", "#f0b429", "#2a2f46", "#cfd3e0", "#1d2238", "#e07a1f", "#4a4f6a"];
  for (let y = 4; y < 160; y += 3) for (let x = (y % 6 ? 0 : 2); x < 640; x += 4) {
    if (rnd() < 0.7) { g.fillStyle = cols[Math.floor(rnd() * cols.length)]; g.globalAlpha = 0.3 + rnd() * 0.3; g.fillRect(x, y, 2, 2); }
  }
  g.globalAlpha = 1;
  for (let y = 0; y < 160; y += 20) { g.fillStyle = "rgba(0,0,0,.28)"; g.fillRect(0, y + 17, 640, 3); }
  _crowd = c; return c;
}
const BM = 6;                                                    // jarak papan iklan dari garis lapangan (m): bola bisa keluar jauh
const ADS = ["LIGA 1", "PERSIS SOLO", "MANAJER FC", "INDONESIA", "SURAKARTA", "PIXEL CUP", "SIARAN LANGSUNG", "BRI LIGA"];
const ADC = ["#c8102e", "#1a4fb4", "#0f7a3a", "#d99a00", "#6a2bb0", "#0e7e8c"];

/* ---------------------------------------------------------------- penonton bergerak */
ST.crowdE = 0;                                                    // semangat penonton 0..1 (naik saat peluang/gol, turun perlahan)
ST.crowdCheer = function (e) { ST.crowdE = Math.min(1, Math.max(ST.crowdE, e)); ST.crowdGoal = e >= 0.9 ? performance.now() : ST.crowdGoal; };
function drawCrowdMotion(g, cc, off, far, hh) {
  const now = performance.now(), t = now / 1000, E = ST.crowdE = Math.max(0, ST.crowdE - 0.0022 * (ST.lastCrowdDt || 1));
  const rows = 8, rh = 160 / rows, dh = hh / rows, cols = 4, cwid = 640 / cols;
  const amp = (0.5 + 5.5 * E) * (hh / 160) + 0.2;                 // tinggi lompatan dalam piksel layar
  g.imageSmoothingEnabled = false;
  for (let x0 = off - 640; x0 < ST.cw + 640; x0 += 640) {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const ph = r * 0.9 + c * 1.7 + Math.sin(r * 12.3 + c * 4.1) * 2;
      const sp = 1.6 + 5.5 * E + (c % 2) * 0.7;
      const bob = Math.max(0, Math.sin(t * sp + ph)) * amp;          // lompat-lompat kecil, makin tinggi saat semangat naik
      const sway = Math.sin(t * (0.9 + 2 * E) + ph) * (0.6 + 3 * E);
      const dx = x0 + c * cwid + sway, dy = far - hh + r * dh - bob;
      g.drawImage(cc, c * cwid, r * rh, cwid, rh, dx, dy, cwid, dh + 1);
    }
  }
  if (E > 0.15) {                                                  // kilatan kamera & kibaran syal saat ramai
    g.save(); g.globalCompositeOperation = "lighter";
    const n = Math.floor(E * 14);
    for (let i = 0; i < n; i++) {
      const seed = Math.floor(t * 9) * 31 + i * 17, rx = ((Math.sin(seed * 12.9898) * 43758.5453) % 1 + 1) % 1, ry = ((Math.sin(seed * 78.233) * 12345.678) % 1 + 1) % 1;
      g.fillStyle = `rgba(255,255,230,${0.55 * E})`; const px = rx * ST.cw, py = far - hh + ry * hh * 0.85;
      g.beginPath(); g.arc(px, py, 1.5 + E * 2.2, 0, 7); g.fill();
    }
    g.restore();
  }
  g.imageSmoothingEnabled = true;
}
function horizonY() {                                              // bagian layar terjauh dari area lapangan (termasuk lahan luar garis)
  let m = 1e9;
  for (const [x, y] of [[-BM, -BM], [PLm + BM, -BM], [-BM, PWm + BM], [PLm + BM, PWm + BM]]) m = Math.min(m, ST.proj(x, y, 0).y);
  return m;
}
/* Posisi lampu atap di layar. Kamera normal: menempel di tribun (bergeser wajar saat kamera menyamping).
   Kamera berputar (replay): lampu tetap di tempat, tidak ikut berputar/berpindah. */
ST.roofXs = function () {
  const cw = ST.cw, out = [];
  if (Math.abs(ST.yaw - (ST.baseYaw || 0)) > 0.02) { for (let i = 0; i < 4; i++) out.push(cw * (0.125 + i * 0.25)); return out; }
  for (let m = Math.floor((ST.cam.x - cw / 2 / ST.cam.S) / 30) * 30; m < ST.cam.x + cw / 2 / ST.cam.S + 30; m += 30) out.push(ST.proj(m, -BM, 0).x);
  return out;
};
function drawStadium(g) {
  const { cw, chh } = ST;
  const far = horizonY();                                       // garis papan iklan sisi jauh
  g.fillStyle = "#06080f"; g.fillRect(0, 0, cw, chh);
  const top = Math.max(0, far - 150), cc = crowdCanvas();
  g.imageSmoothingEnabled = false;
  const off = -((ST.cam.x * ST.cam.S * 0.25) % 640);
  const hh = Math.max(20, far - 4);
  for (let x = off - 640; x < cw + 640; x += 640) g.drawImage(cc, 0, 0, 640, 160, x, far - hh, 640, hh);
  drawCrowdMotion(g, cc, off, far, hh);
  g.imageSmoothingEnabled = true;
  const gl = g.createLinearGradient(0, 0, 0, far); gl.addColorStop(0, "rgba(6,8,15,.85)"); gl.addColorStop(1, "rgba(6,8,15,0)");
  g.fillStyle = gl; g.fillRect(0, 0, cw, far);
  // atap tribun + lampu sorot, dan pagar pembatas di bawah penonton
  const roof = Math.max(0, far - hh) + 2;
  g.fillStyle = "#0b0e18"; g.fillRect(0, 0, cw, roof);
  g.fillStyle = "#1a2030"; g.fillRect(0, roof - 3, cw, 3);
  for (const lx of ST.roofXs()) {
    const rg = g.createRadialGradient(lx, roof, 0, lx, roof, Math.max(30, ST.cam.S * 7));
    rg.addColorStop(0, "rgba(255,246,210,.55)"); rg.addColorStop(1, "rgba(255,246,210,0)");
    g.fillStyle = rg; g.fillRect(lx - ST.cam.S * 8, roof, ST.cam.S * 16, ST.cam.S * 8);
    g.fillStyle = "#fff6d2"; g.fillRect(lx - 3, roof - 6, 6, 3);
  }
  g.fillStyle = "#2a3142"; g.fillRect(0, far - 5, cw, 5);                               // pagar
  if (Math.abs(ST.yaw) > 0.02) return;                                       // saat kamera berputar, papan iklan digambar di drawEndBoards
  // papan iklan sisi jauh
  const x0 = Math.floor((ST.cam.x - cw / 2 / ST.cam.S / 1.0 - 10) / 16) * 16, x1 = ST.cam.x + cw / 2 / ST.cam.S + 12;
  for (let x = x0; x < x1; x += 16) {
    const i = Math.abs(Math.round(x / 16)) % ADS.length, a = ST.proj(x, -BM, 0), b = ST.proj(x + 16, -BM, 0), a2 = ST.proj(x, -BM, 1.1), b2 = ST.proj(x + 16, -BM, 1.1);
    g.fillStyle = ADC[i % ADC.length];
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(b2.x, b2.y); g.lineTo(a2.x, a2.y); g.closePath(); g.fill();
    bannerText(g, a, b, a2, b2, ADS[i]);
  }
}

/* ---------------------------------------------------------------- lapangan */
function poly(g, pts, close) { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); if (close) g.closePath(); }
function drawPitch(g) {
  const P = (x, y) => ST.proj(x, y, 0);
  g.fillStyle = "#1c5a2c"; g.fillRect(0, Math.max(0, horizonY()), ST.cw, ST.chh);                              // area rumput di luar garis
  const n = 14;
  for (let i = 0; i < n; i++) {
    const x0 = (PLm / n) * i, x1 = (PLm / n) * (i + 1);
    g.fillStyle = i % 2 ? "#2d7a3a" : "#287234";
    poly(g, [P(x0, 0), P(x1, 0), P(x1, PWm), P(x0, PWm)], true); g.fill();
  }
  g.strokeStyle = "rgba(255,255,255,.88)"; g.lineWidth = Math.max(1.2, ST.cam.S * 0.12); g.lineJoin = "round";
  const line = (pts) => { poly(g, pts.map((p) => P(p[0], p[1]))); g.stroke(); };
  line([[0, 0], [PLm, 0], [PLm, PWm], [0, PWm], [0, 0]]);
  line([[PLm / 2, 0], [PLm / 2, PWm]]);
  const arc = (cx, cy, r, a0, a1) => { const pts = []; for (let i = 0; i <= 28; i++) { const a = a0 + ((a1 - a0) * i) / 28; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } line(pts); };
  arc(PLm / 2, CYm, 9.15, 0, Math.PI * 2);
  for (const s of [0, 1]) {
    const gx = s ? PLm : 0, d = s ? -1 : 1;
    line([[gx, CYm - 20.16], [gx + d * 16.5, CYm - 20.16], [gx + d * 16.5, CYm + 20.16], [gx, CYm + 20.16]]);
    line([[gx, CYm - 9.16], [gx + d * 5.5, CYm - 9.16], [gx + d * 5.5, CYm + 9.16], [gx, CYm + 9.16]]);
    const ang = Math.acos(5.5 / 9.15);
    arc(gx + d * 11, CYm, 9.15, s ? Math.PI - ang : -ang + Math.PI * 0 - 0, s ? Math.PI + ang : ang);
    const sp = P(gx + d * 11, CYm); g.fillStyle = "rgba(255,255,255,.9)"; g.beginPath(); g.arc(sp.x, sp.y, Math.max(1.2, ST.cam.S * 0.12), 0, 7); g.fill();
  }
  for (const [cx, cy, a0] of [[0, 0, 0], [PLm, 0, Math.PI / 2], [PLm, PWm, Math.PI], [0, PWm, -Math.PI / 2]]) arc(cx, cy, 1, a0, a0 + Math.PI / 2);
  const cp = P(PLm / 2, CYm); g.fillStyle = "rgba(255,255,255,.9)"; g.beginPath(); g.arc(cp.x, cp.y, Math.max(1.2, ST.cam.S * 0.14), 0, 7); g.fill();
}

/* gawang berjaring: bagian belakang digambar sebelum pemain, bagian depan (tiang dekat & mistar) sesudahnya */
function goalGeom(s) {
  const gx = s ? PLm : 0, d = s ? 1 : -1;            // d = arah ke belakang gawang
  return { gx, d, y1: CYm - 3.66, y2: CYm + 3.66, hh: 2.44, dep: 2.2, hb: 2.0 };
}
function drawGoal(g, s, front) {
  const { gx, d, y1, y2, hh, dep, hb } = goalGeom(s), xb = gx + d * dep;
  const Pj = (x, y, h) => ST.proj(x, y, h);
  const S = ST.cam.S;
  g.lineWidth = Math.max(1, S * 0.07);
  const mesh = (A, B, C, D, nu, nv, alpha) => {                // jaring antara sudut A-B (sisi u) dan D-C
    g.strokeStyle = `rgba(255,255,255,${alpha})`; g.lineWidth = Math.max(0.6, S * 0.035);
    for (let i = 0; i <= nu; i++) { const t = i / nu, p = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t], q = [D[0] + (C[0] - D[0]) * t, D[1] + (C[1] - D[1]) * t, D[2] + (C[2] - D[2]) * t]; const a = Pj(...p), b = Pj(...q); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
    for (let j = 0; j <= nv; j++) { const t = j / nv, p = [A[0] + (D[0] - A[0]) * t, A[1] + (D[1] - A[1]) * t, A[2] + (D[2] - A[2]) * t], q = [B[0] + (C[0] - B[0]) * t, B[1] + (C[1] - B[1]) * t, B[2] + (C[2] - B[2]) * t]; const a = Pj(...p), b = Pj(...q); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
  };
  const fill = (pts, a) => { poly(g, pts.map((p) => Pj(...p)), true); g.fillStyle = `rgba(255,255,255,${a})`; g.fill(); };
  if (!front) {
    fill([[xb, y1, 0], [xb, y2, 0], [xb, y2, hb], [xb, y1, hb]], 0.1);
    mesh([xb, y1, 0], [xb, y2, 0], [xb, y2, hb], [xb, y1, hb], 18, 8, 0.4);                         // jaring belakang
    fill([[gx, y1, hh], [gx, y2, hh], [xb, y2, hb], [xb, y1, hb]], 0.07);
    mesh([gx, y1, hh], [gx, y2, hh], [xb, y2, hb], [xb, y1, hb], 18, 5, 0.34);                      // atap jaring
    fill([[gx, y1, 0], [xb, y1, 0], [xb, y1, hb], [gx, y1, hh]], 0.08);
    mesh([gx, y1, 0], [xb, y1, 0], [xb, y1, hb], [gx, y1, hh], 5, 8, 0.34);                         // sisi jauh
    g.strokeStyle = "#f2f4f8"; g.lineWidth = Math.max(1.4, S * 0.16);
    const a = Pj(gx, y1, 0), b = Pj(gx, y1, hh); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();               // tiang jauh
    g.strokeStyle = "rgba(240,244,250,.75)"; g.lineWidth = Math.max(1, S * 0.1);
    for (const [p, q] of [[[xb, y1, hb], [xb, y2, hb]], [[xb, y1, 0], [xb, y1, hb]], [[xb, y2, 0], [xb, y2, hb]], [[gx, y1, hh], [xb, y1, hb]], [[gx, y2, hh], [xb, y2, hb]]]) { const u = Pj(...p), v = Pj(...q); g.beginPath(); g.moveTo(u.x, u.y); g.lineTo(v.x, v.y); g.stroke(); }
  } else {
    fill([[gx, y2, 0], [xb, y2, 0], [xb, y2, hb], [gx, y2, hh]], 0.1);
    mesh([gx, y2, 0], [xb, y2, 0], [xb, y2, hb], [gx, y2, hh], 5, 8, 0.38);                         // sisi dekat
    g.strokeStyle = "#f6f8fb"; g.lineWidth = Math.max(1.6, S * 0.18);
    const a = Pj(gx, y2, 0), b = Pj(gx, y2, hh), c = Pj(gx, y1, hh);
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.stroke();             // tiang dekat + mistar
  }
}

/* ---------------------------------------------------------------- pemain */
const _sprC = new Map();
const U_CLASS = [1.25, 1.5, 1.75, 2.0, 2.4];
const CYC = { idle: 1, walk: 1, run: 1, sprint: 1, call: 1, callstand: 1 };
function spriteFor(ap, pose, f, psiIdx, uT) {
  const k = uT >= 1.5 ? 2 : 1, ur = U_CLASS.reduce((b, c) => (Math.abs(c - uT / k) < Math.abs(b - uT / k) ? c : b), U_CLASS[0]);
  const isCyc = CYC[pose.n] || pose.loop;
  const q = isCyc ? Math.round((((f % TAU2) + TAU2) % TAU2) / TAU2 * 8) % 8 : Math.round(_cl(f, 0, 1) * 12);
  const key = `${ap.key}|${pose.n}|${pose.side || 0}|${q}|${psiIdx}|${ur}`;
  let c = _sprC.get(key);
  if (!c) {
    const ff = isCyc ? (q / 8) * TAU2 : q / 12;
    c = renderRig(ap, poseOf(pose.n, ff, pose), psiIdx * Math.PI / 4, ur);
    _sprC.set(key, c);
    if (_sprC.size > 6000) _sprC.clear();
  }
  return { c, sf: uT / ur };
}
const ST_APS = new Map();
function appFor(p, ti) {
  const key = p.name + "|" + ti + "|" + (p.slot === "GK" ? 1 : 0);
  let ap = ST_APS.get(key);
  if (!ap) {
    const tm = typeof S !== "undefined" && S ? S.tim[ti] : null;
    const rec = tm && [...tm.main, ...tm.bangku, ...(tm.diganti || []), ...(tm.keluar || [])].find((q) => q.nama === p.name);
    ap = makeAppearance(p.name, (rec && rec.negara) || "ID", (rec && rec.umur) || 25, p.slot, ti);
    if (tm && rec && p.slot !== "GK") {                                  // kapten = pemain luar tertua di susunan awal
      const cands = tm.main.filter((q) => q.slot !== "GK").sort((a, b) => (b.umur || 0) - (a.umur || 0) || (a.nama < b.nama ? -1 : 1));
      ap.capt = !!cands.length && cands[0].nama === p.name;
    }
    ST_APS.set(key, ap);
  }
  return ap;
}

/* pose yang dipakai sekarang: pose khusus dari mesin gerak > menunggu bola (kiper) > minta bola > lari/jalan/diam */
function choosePose(p, ti, src, dt, now) {
  const v = Math.hypot(p.vx || 0, p.vy || 0);
  const ph = (ST.ph.get(p.name + ti) || Math.random() * 6.28);
  const np = ph + dt * (v < 0.4 ? 1.2 : Math.min(15, 4.5 + v * 1.45));
  ST.ph.set(p.name + ti, np);
  const phase = p._ph != null ? p._ph : np;
  const ps = p.pose;
  if (ps) {
    if (ps.loop) return { n: ps.n, f: ps.t * ps.loop + phase * 0.0, loop: true };
    return { n: ps.n, f: (ps.t + ps.f0 * ps.dur) / ps.dur, dx: ps.dx, dy: ps.dy };
  }
  const b = src.ball, holder = b.mode === "held" ? b.holder : null;
  if (p.slot === "GK") {
    if (holder === p) return { n: "hold", f: 0 };
    const gxm = ti === 0 ? 0 : PLm, near = Math.abs(b.x - gxm) < 32;
    if (v < 1.2) return { n: near ? "gkready" : "idle", f: phase };
  }
  if (p._call) return v > 1.5 ? { n: "call", f: phase } : { n: "callstand", f: phase };
  if (v < 0.45) return { n: "idle", f: phase * 0.25 };
  return { n: v < 2.3 ? "walk" : v < 5.6 ? "run" : "sprint", f: phase };
}
/* siapa yang meminta bola (maks. satu per tim, bertahan ~1.4 dtk supaya tidak berkedip) */
function updateCalls(src, now) {
  if (now - ST.callAt < 350) return; ST.callAt = now;
  const b = src.ball, h = b.mode === "held" ? b.holder : null;
  for (const [k, u] of ST.calls) if (u < now) ST.calls.delete(k);
  if (!h || h.slot === "GK") return;
  const ti = h.t, opp = src.P[1 - ti];
  let best = null, bs = 0;
  for (const p of src.P[ti]) {
    if (p === h || p.slot === "GK") continue;
    const v = Math.hypot(p.vx || 0, p.vy || 0), d = Math.hypot(p.x - h.x, p.y - h.y);
    if (v < 2.2 || d < 8 || d > 38) continue;
    let od = 99; for (const o of opp) od = Math.min(od, Math.hypot(o.x - p.x, o.y - p.y));
    if (od < 4.5) continue;
    const fwd = ((p.x - h.x) * (ti === 0 ? 1 : -1)) / 25;
    const sc = od / 10 + fwd * 0.6 + ((p.name.length * 7) % 5) * 0.05;
    if (sc > bs) { bs = sc; best = p; }
  }
  if (best && !ST.calls.has(best.name) && ![...ST.calls.keys()].some((k) => src.P[ti].find((q) => q.name === k))) ST.calls.set(best.name, now + 1500);
}

/* ---------------------------------------------------------------- sumber gambar: mesin langsung atau rekaman replay */
function liveSrc() { return CH; }
function snapPlayer(p) { return { name: p.name, slot: p.slot, t: p.t, x: p.x, y: p.y, vx: p.vx, vy: p.vy, hx: p.hx, hy: p.hy, aura: p.aura || null, isTarget: !!p.isTarget, pose: p.pose ? { ...p.pose } : null, _ph: ST.ph.get(p.name + p.t) || 0, _call: ST.calls.has(p.name) }; }
ST.record = function (dt, src) {
  ST.recT += dt; if (ST.recT < 0.05) return; ST.recT = 0;
  const b = src.ball;
  ST.rec.push({ P: [src.P[0].map(snapPlayer), src.P[1].map(snapPlayer)], ball: { x: b.x, y: b.y, h: b.h, vx: b.vx || 0, vy: b.vy || 0, spin: b.spin || 0, mode: b.mode, holder: b.holder ? b.holder.name : null, holderT: b.holder ? b.holder.t : null, fx: b.mode === "flight" && b.f ? b.f.fx || null : null } });
  if (ST.rec.length > 160) ST.rec.shift();
};
ST.queueReplay = function (delayMs) {
  if (!ST.replayOn) return;
  ST.replayQ = { at: performance.now() + delayMs, frames: ST.rec.slice(-130) };
};
ST.replayOn = true;
function replaySrc() {
  const r = ST.replay, f = r.i, i0 = Math.floor(f), i1 = Math.min(r.frames.length - 1, i0 + 1), k = f - i0;
  const A = r.frames[i0], B = r.frames[i1], L = (a, b) => a + (b - a) * k;
  const P = [0, 1].map((t) => A.P[t].map((p, j) => { const q = B.P[t][j] || p; return { ...p, x: L(p.x, q.x), y: L(p.y, q.y), vx: p.vx, vy: p.vy }; }));
  const ba = A.ball, bb = B.ball;
  const hold = ba.holder ? P[ba.holderT].find((p) => p.name === ba.holder) : null;
  return { P, ball: { x: L(ba.x, bb.x), y: L(ba.y, bb.y), h: L(ba.h || 0, bb.h || 0), vx: ba.vx || 0, vy: ba.vy || 0, spin: L(ba.spin || 0, bb.spin || 0), mode: ba.mode, fx: ba.fx || null, holder: hold }, offsideAt: null, time: 0 };
}

/* ---------------------------------------------------------------- gambar satu bingkai */
ST.hitList = [];
ST.draw = function (now, dt, src) {
  ST.lastCrowdDt = Math.min(3, (dt || 0.016) * 60);
  const g = ST.ctx, b = src.ball;
  if (!ST.cw) return;
  updateCalls(src, now);
  for (const t of [0, 1]) for (const p of src.P[t]) if (p._call === undefined || !ST.replay) p._call = ST.calls.has(p.name);
  ST.camUpdate(dt, b, src);
  drawStadium(g); drawPitch(g); drawEndBoards(g);
  if ($("#show-lines") && $("#show-lines").checked) drawTeamLines(g, src);
  drawGoal(g, 0, false); drawGoal(g, 1, false);
  // pemain & bola diurutkan menurut kedalaman (y), gawang depan sesudahnya
  const items = [];
  const dpt = (x, y) => (x - ST.cam.x) * ST.ys + (y - ST.cam.y) * ST.yc;
  for (let ti = 0; ti < 2; ti++) for (const p of src.P[ti]) items.push({ y: dpt(p.x, p.y), p, ti });
  items.push({ y: dpt(b.x, b.y) + 0.25, ball: true });
  items.sort((a, c) => a.y - c.y);
  const holder = b.mode === "held" ? b.holder : null;
  let tag = null, press = null, handBall = null;
  ST.hitList.length = 0;
  const info = new Map();
  for (const it of items) if (!it.ball) {                                   // tahap 1: pose, sprite, dan posisi bola di tangan
    const { p, ti } = it, pr = ST.proj(p.x, p.y, 0);
    const pz = choosePose(p, ti, src, dt, now);
    if (pz.n === "dive") {
      const psiR = Math.atan2(p.hx * ST.yc - p.hy * ST.ys, p.hx * ST.ys + p.hy * ST.yc), bx = Math.cos(psiR), bz = -Math.sin(psiR);
      const ddx = (pz.dx || 0) * ST.yc - (pz.dy || 0) * ST.ys, ddy = (pz.dx || 0) * ST.ys + (pz.dy || 0) * ST.yc;
      pz.side = Math.sign(ddx * bx + ddy * bz) || 1;
    }
    let hx = p.hx, hy = p.hy;
    if (Math.hypot(hx, hy) < 0.01) { hx = 0; hy = 1; }
    const psi = Math.atan2(hx * ST.yc - hy * ST.ys, hx * ST.ys + hy * ST.yc), idx = ((Math.round(psi / (Math.PI / 4)) % 8) + 8) % 8;
    const uT = (ST.EX * (ST.follow || ST.replay ? 1 : 1.38) * 1.88 * pr.s * T_COS) / 25;   // proporsi ramping 1:3.5 heroik terbaca tajam di atas rumput
    const { c, sf } = spriteFor(appFor(p, ti), pz, pz.f, idx, uT);
    const m = c._meta;
    info.set(p, { c, sf, m, pr, uT });
    if (m.ball && b.mode !== "flight" && Math.hypot(b.x - p.x, b.y - p.y) < 2.6) handBall = { x: pr.x - m.ox * sf + m.hx * sf, y: pr.y - m.oy * sf + m.hy * sf };
  }
  for (const it of items) {                                                  // tahap 2: gambar dari belakang ke depan
    if (it.ball) { drawBall(g, src, handBall); continue; }
    const { p, ti } = it, { c, sf, m, pr, uT } = info.get(p);
    const borderOn = (() => { try { return localStorage.getItem("fm-border") !== "0"; } catch (e) { return true; } })();
    g.beginPath(); g.ellipse(pr.x, pr.y, 6.2 * uT, 2.8 * uT, 0, 0, Math.PI * 2); g.fillStyle = "rgba(0,0,0,.34)"; g.fill();
    // Border lingkaran taktik di bawah pemain (biru tim sendiri, oranye lawan, emas jika pegang bola / target)
    if (borderOn) {
      const rx = 7.1 * uT, ry = 3.2 * uT;
      const isHold = p === holder;
      const isYel = p.aura === "yellow" || p.aura === "yellow_soft";
      const ringCol = isYel ? "#facc15" : isHold ? "#fde047" : p.isTarget ? "#fbbf24" : ti === 0 ? "#38bdf8" : "#fb923c";
      g.save();
      g.beginPath(); g.ellipse(pr.x, pr.y, rx, ry, 0, 0, Math.PI * 2);
      g.strokeStyle = "rgba(8,11,18,.88)"; g.lineWidth = Math.max(2.6, 2.0 * uT); g.stroke();
      g.strokeStyle = ringCol; g.lineWidth = Math.max(1.3, 1.15 * uT); g.stroke();
      if (p.isTarget && !isHold) {
        g.fillStyle = "#fde047";
        g.beginPath(); g.arc(pr.x, pr.y + ry + 1.5, Math.max(1.6, 1.2 * uT), 0, Math.PI * 2); g.fill();
      }
      g.restore();
    }
    // Efek Pasif Kondisi Stamina Super: aura kuning emas menyala di tubuh pemain + percikan energi!
    if (p.aura === "yellow" || p.aura === "yellow_soft" || p.aura === "gold") {
      const pulse = 0.65 + 0.35 * Math.sin(now / 110 + (p.x || 0));
      const bodyY = pr.y - 11 * uT;
      g.save();
      g.globalCompositeOperation = "lighter";
      const ag = g.createRadialGradient(pr.x, bodyY, 1.5 * uT, pr.x, bodyY, 14 * uT);
      const a0 = (p.aura === "yellow_soft" ? 0.38 : 0.62) * pulse;
      ag.addColorStop(0, `rgba(255, 226, 60, ${a0})`);
      ag.addColorStop(0.55, `rgba(250, 204, 21, ${a0 * 0.45})`);
      ag.addColorStop(1, "rgba(250, 204, 21, 0)");
      g.fillStyle = ag;
      g.beginPath(); g.ellipse(pr.x, bodyY, 12.5 * uT, 16 * uT, 0, 0, Math.PI * 2); g.fill();
      for (let k = 0; k < (p.aura === "yellow" ? 4 : 2); k++) {
        const phase = ((now / 700 + k * 0.25 + (p.i || 0) * 0.13) % 1);
        const sx = pr.x + Math.sin(now / 160 + k * 2.1) * 5.5 * uT;
        const sy = pr.y - phase * 22 * uT;
        g.fillStyle = `rgba(255, 240, 110, ${(1 - phase) * 0.9})`;
        g.fillRect(sx - 1.2 * uT, sy - 1.2 * uT, 2.4 * uT, 2.4 * uT);
      }
      g.restore();
    }
    if (typeof glow !== "undefined" && glow.name === p.name && now < glow.until) {
      g.beginPath(); g.ellipse(pr.x, pr.y, 9 * uT + Math.sin(now / 90) * 2, 4 * uT, 0, 0, Math.PI * 2); g.fillStyle = "rgba(255,240,150,.4)"; g.fill();
    }
    g.imageSmoothingEnabled = false;
    g.drawImage(c, pr.x - m.ox * sf, pr.y - m.oy * sf, c.width * sf, c.height * sf);
    g.imageSmoothingEnabled = true;
    ST.hitList.push({ p, x: pr.x, y: pr.y - 10 * uT, r: Math.max(14, 12 * uT) });                 // area sentuh tetap nyaman di HP
    const headY = pr.y - m.oy * sf + 12 * sf;
    if (p === holder) tag = { x: pr.x, y: headY, name: p.name };
    if (holder && p.t !== holder.t && p.slot !== "GK" && Math.hypot(p.x - holder.x, p.y - holder.y) < 6 && (!press || Math.hypot(p.x - holder.x, p.y - holder.y) < press.d)) press = { x: pr.x, y: headY, name: p.name, d: Math.hypot(p.x - holder.x, p.y - holder.y) };
  }
  drawGoal(g, 0, true); drawGoal(g, 1, true);
  if (ST.drawAtmos) ST.drawAtmos(g, now, dt);
  drawSkillFx(g, src, performance.now());
  for (const tg of [tag, press]) {
    if (!tg) continue;
    g.font = "700 11px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "alphabetic";
    const label = tg.name.split(" ").pop(), w = g.measureText(label).width + 12, ty = tg.y - 18;
    g.fillStyle = "rgba(12,17,29,.92)"; g.fillRect(tg.x - w / 2, ty, w, 15);
    g.strokeStyle = tg === press ? "#fb923c" : "#facc15"; g.lineWidth = 1.2; g.strokeRect(tg.x - w / 2, ty, w, 15);
    g.fillStyle = tg === press ? "#fed7aa" : "#fef08a"; g.fillText(label, tg.x, ty + 11);
  }
  const o = src.offsideAt;
  if (o && src.time - o.t < 3) {                      // offside langsung di lapangan: sorot kedua pemain asli tanpa lingkaran, garis bek vs penyerang + bendera hakim garis
    const age = src.time - o.t, fade = Math.min(1, (3 - age) * 1.4, 0.25 + age * 4);
    const sweep = Math.min(1, age / 0.45);
    const defX = o.def ? o.def.x : o.x, defY = o.def ? o.def.y : o.y;
    const attX = o.att ? o.att.x : o.x, attY = o.att ? o.att.y : o.y;
    g.save(); g.globalAlpha = fade;
    // Zona offside transparan di antara garis bek dan penyerang (tanpa lingkaran)
    const zPts = [ST.proj(defX, 0, 0), ST.proj(attX, 0, 0), ST.proj(attX, PWm, 0), ST.proj(defX, PWm, 0)];
    g.fillStyle = "rgba(239, 68, 68, 0.16)";
    poly(g, zPts, true); g.fill();
    // Garis bek terakhir (biru-putih solid) & garis penyerang offside (merah menyapu dari kaki pemain)
    const d0 = ST.proj(defX, defY * (1 - sweep), 0), d1 = ST.proj(defX, defY + (PWm - defY) * sweep, 0);
    g.strokeStyle = "rgba(56, 189, 248, 0.95)"; g.lineWidth = 3.2; g.beginPath(); g.moveTo(d0.x, d0.y); g.lineTo(d1.x, d1.y); g.stroke();
    g.strokeStyle = "#ffffff"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(d0.x, d0.y); g.lineTo(d1.x, d1.y); g.stroke();
    const a0 = ST.proj(attX, attY * (1 - sweep), 0), a1 = ST.proj(attX, attY + (PWm - attY) * sweep, 0);
    g.setLineDash([7, 4]); g.lineWidth = 2.6; g.strokeStyle = "rgba(255, 77, 77, 0.98)"; g.beginPath(); g.moveTo(a0.x, a0.y); g.lineTo(a1.x, a1.y); g.stroke(); g.setLineDash([]);
    // Garis vertikal proyeksi bahu/kaki ke rumput + penanda silang kecil pada kedua pemain asli
    const drawPlumb = (px, py, col) => {
      const b0 = ST.proj(px, py, 0), t0 = ST.proj(px, py, 1.55 * sweep);
      g.strokeStyle = col; g.lineWidth = 1.6; g.setLineDash([3, 3]);
      g.beginPath(); g.moveTo(t0.x, t0.y); g.lineTo(b0.x, b0.y); g.stroke(); g.setLineDash([]);
      g.beginPath(); g.moveTo(b0.x - 5, b0.y); g.lineTo(b0.x + 5, b0.y); g.moveTo(b0.x, b0.y - 3); g.lineTo(b0.x, b0.y + 3); g.stroke();
    };
    if (o.def) drawPlumb(defX, defY, "#38bdf8");
    drawPlumb(attX, attY, "#ff4d4d");
    // Bendera hakim garis di pinggir lapangan
    const ye = attY < CYm ? -0.9 : PWm + 0.9, up = Math.min(1, age / 0.35), hp = 1.2 + 1.3 * up;
    const pb = ST.proj(attX, ye, 0), pt = ST.proj(attX, ye, hp), wv = Math.sin(age * 14) * ST.cam.S * 0.12, fl = ST.cam.S * 1.1;
    g.strokeStyle = "#e8e8e8"; g.lineWidth = Math.max(2, ST.cam.S * 0.12); g.beginPath(); g.moveTo(pb.x, pb.y); g.lineTo(pt.x, pt.y); g.stroke();
    g.fillStyle = "#ffd23f"; g.beginPath(); g.moveTo(pt.x, pt.y); g.lineTo(pt.x + fl, pt.y + fl * 0.18 + wv); g.lineTo(pt.x + fl * 0.95, pt.y + fl * 0.62 + wv); g.lineTo(pt.x, pt.y + fl * 0.5); g.closePath(); g.fill();
    g.strokeStyle = "#c79a00"; g.lineWidth = 1; g.stroke();
    const pp = ST.proj(attX, attY, 2.75);
    const gapTxt = Math.abs(attX - defX) > 0.04 ? `OFFSIDE ${Math.abs(attX - defX).toFixed(2)}m` : "OFFSIDE";
    g.font = "800 13px system-ui,sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    const tw = g.measureText(gapTxt).width + 18;
    g.fillStyle = "rgba(185, 28, 28, 0.94)"; g.beginPath(); g.roundRect ? g.roundRect(pp.x - tw / 2, pp.y - 11, tw, 22, 6) : g.rect(pp.x - tw / 2, pp.y - 11, tw, 22); g.fill();
    g.strokeStyle = "#fca5a5"; g.lineWidth = 1; g.stroke();
    g.fillStyle = "#fff"; g.fillText(gapTxt, pp.x, pp.y + 0.5);
    g.restore();
  }
  if (ST.replay) drawReplayHud(g, now);
};
/* Teks sponsor menempel di papan: digambar dengan transformasi mengikuti sisi papan yang diproyeksikan, jadi ikut miring/menyempit saat kamera berputar. */
function bannerText(g, a, b, a2, b2, txt) {
  const w = Math.hypot(b.x - a.x, b.y - a.y), hgt = Math.hypot(a2.x - a.x, a2.y - a.y);
  if (w < 14 || hgt < 3 || Math.abs(b.x - a.x) < Math.abs(b.y - a.y) * 0.5) return;                                                   // terlalu sempit/tipis (terlihat dari samping)
  const flip = (b.x - a.x) < 0;                                                    // papan terlihat dari belakang: balik agar teks tetap terbaca
  g.save();
  const o = flip ? b2 : a2, ex = flip ? a2 : b2, ey = flip ? b : a;
  g.transform((ex.x - o.x) , (ex.y - o.y), (ey.x - o.x), (ey.y - o.y), o.x, o.y);   // ruang lokal 0..1 (x sepanjang papan, y ke bawah)
  g.beginPath(); g.rect(0, 0, 1, 1); g.clip();
  const px = 100;
  g.font = `700 ${px}px system-ui,sans-serif`;
  const tw = g.measureText(txt).width, k = Math.min(0.9 / tw, 0.58 / px);
  g.scale(k, k);
  g.fillStyle = "rgba(255,255,255,.92)"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(txt, 0.5 / k, 0.5 / k);
  g.restore();
}
function drawEndBoards(g) {                       // papan iklan di belakang gawang (jauh dari garis gawang)
  if (Math.abs(ST.yaw) > 0.02) {                    // kamera berputar: papan di keempat sisi, digambar dari proyeksi
    for (const side of [-BM, PWm + BM]) for (let x = -BM, i = 0; x < PLm + BM; x += 16, i++) {
      const x2 = Math.min(x + 16, PLm + BM), a = ST.proj(x, side, 0), b = ST.proj(x2, side, 0), a2 = ST.proj(x, side, 1.1), b2 = ST.proj(x2, side, 1.1);
      g.fillStyle = ADC[(i + (side > 0 ? 2 : 0)) % ADC.length]; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(b2.x, b2.y); g.lineTo(a2.x, a2.y); g.closePath(); g.fill();
      bannerText(g, a, b, a2, b2, ADS[(i + (side > 0 ? 2 : 0)) % ADS.length]);
    }
  }
  for (const xe of [-BM, PLm + BM]) {
    for (let y = -BM, i = 0; y < PWm + BM; y += 12, i++) {
      const y2 = Math.min(y + 12, PWm + BM), a = ST.proj(xe, y, 0), b = ST.proj(xe, y2, 0), a2 = ST.proj(xe, y, 1.1), b2 = ST.proj(xe, y2, 1.1);
      if (Math.max(a.x, b.x) < 0 || Math.min(a.x, b.x) > ST.cw) continue;
      g.fillStyle = ADC[(i + (xe > 0 ? 3 : 0)) % ADC.length];
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(b2.x, b2.y); g.lineTo(a2.x, a2.y); g.closePath(); g.fill();
      bannerText(g, a, b, a2, b2, ADS[(i + (xe > 0 ? 3 : 0)) % ADS.length]);
    }
  }
}
function drawTeamLines(g, src) {
  // garis offside tiap tim: sejajar pemain bertahan terdepan kedua dari gawang sendiri (kiper dihitung), mengikuti posisi pemain itu setiap frame
  g.save(); g.setLineDash([6, 5]); g.lineWidth = 1.5;
  [0, 1].forEach((t) => {
    const o = src.P[t].filter((p) => !p.gone && p.x > -10); if (o.length < 2) return;
    const srt = o.slice().sort((p, q) => (t === 0 ? p.x - q.x : q.x - p.x)), p2 = srt[1];
    g.strokeStyle = t === 0 ? "rgba(88,166,255,.95)" : "rgba(255,159,67,.95)";
    const a = ST.proj(p2.x, 0, 0), c = ST.proj(p2.x, PWm, 0); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(c.x, c.y); g.stroke();
    const m = ST.proj(p2.x, p2.y, 0), dm = Math.max(4, ST.cam.S * 0.45);
    g.setLineDash([]); g.beginPath(); g.moveTo(m.x, m.y - dm * 0.5); g.lineTo(m.x + dm, m.y); g.lineTo(m.x, m.y + dm * 0.5); g.lineTo(m.x - dm, m.y); g.closePath(); g.stroke(); g.setLineDash([6, 5]);
  });
  g.restore();
}
function drawBall(g, src, handBall) {
  const b = src.ball, pr = ST.proj(b.x, b.y, 0), S = ST.cam.S;
  const h = Math.max(0, b.h || 0);
  const rBase = Math.max(1.9, S * 0.2);                                   // bola proporsional (≈0,4 m dibesarkan sedikit agar tetap terbaca di HP)
  // Perspektif ringan: bola tampak sedikit membesar saat melambung mendekati kamera
  const r3d = rBase * (1 + Math.min(0.3, h * 0.05));
  if (!handBall) {
    const bp = ST.proj(b.x, b.y, h);
    // Bayangan di rumput tepat di bawah bola: makin tinggi bola → bayangan makin kecil & pudar (tanpa garis bantu)
    const lift = Math.min(1, h / 6);
    const shK = 1 - 0.45 * lift;
    const shAlpha = 0.38 - 0.24 * lift;
    g.beginPath();
    g.ellipse(pr.x + 0.5, pr.y + 0.5, rBase * 1.05 * shK, rBase * 0.5 * shK, 0, 0, Math.PI * 2);
    g.fillStyle = `rgba(0,0,0,${shAlpha.toFixed(2)})`;
    g.fill();
    ST.ballDot(g, bp.x, bp.y - r3d * 0.55, r3d, b);
  } else ST.ballDot(g, handBall.x, handBall.y, rBase, b);
}
ST.trail = [];
/* efek bola saat skill aktif: api, kilat, pusaran, kilau emas, komet. Memakai jejak posisi layar bola beberapa bingkai terakhir. */
ST.ballFx = function (g, x, y, r, type, now) {
  r = Math.max(r * 1.8, 7);                                           // efek dibuat lebih besar dari bolanya supaya terlihat jelas
  const T = ST.trail, n = T.length;
  g.save(); g.globalCompositeOperation = "lighter"; g.lineCap = "round"; g.lineJoin = "round";
  const rnd = (i, k) => { const v = Math.sin((Math.floor(now / 45) + i * 7.3 + k * 3.1) * 12.9898) * 43758.5453; return v - Math.floor(v); };
  const glow = { fire: "255,150,30", lightning: "140,220,255", swirl: "190,140,255", gold: "255,215,90", comet: "170,210,255", sparkle: "255,170,230", star: "255,240,150" }[type] || "255,255,255";
  const hg = g.createRadialGradient(x, y, 0, x, y, r * 3.6); hg.addColorStop(0, `rgba(${glow},.75)`); hg.addColorStop(1, `rgba(${glow},0)`);
  g.fillStyle = hg; g.beginPath(); g.arc(x, y, r * 3.6, 0, 7); g.fill();
  for (let i = 0; i < n - 1; i++) {
    const u = i / Math.max(1, n - 1), p = T[i], q = T[i + 1];
    if (type === "fire") {
      const rr = r * (0.5 + u * 1.3), py = p.y - rnd(i, 1) * r * 1.4 * (1 - u * 0.3), px = p.x + (rnd(i, 2) - 0.5) * r * 1.2;
      g.fillStyle = `rgba(255,${Math.round(70 + 150 * u)},20,${0.15 + 0.45 * u})`; g.beginPath(); g.arc(px, py, rr, 0, 7); g.fill();
      g.fillStyle = `rgba(255,235,140,${0.1 + 0.35 * u})`; g.beginPath(); g.arc(p.x, p.y, rr * 0.5, 0, 7); g.fill();
    } else if (type === "lightning") {
      g.strokeStyle = `rgba(210,240,255,${0.25 + 0.7 * u})`; g.lineWidth = Math.max(1.2, r * 0.45 * u + 0.8);
      g.beginPath(); g.moveTo(p.x + (rnd(i, 3) - 0.5) * r * 1.8, p.y + (rnd(i, 4) - 0.5) * r * 1.8); g.lineTo(q.x + (rnd(i + 1, 3) - 0.5) * r * 1.8, q.y + (rnd(i + 1, 4) - 0.5) * r * 1.8); g.stroke();
    } else if (type === "swirl") {
      const ph = i * 0.9 + now / 90, ox = Math.cos(ph) * r * 1.3 * u, oy = Math.sin(ph) * r * 1.3 * u;
      g.fillStyle = `rgba(180,130,255,${0.2 + 0.5 * u})`; g.beginPath(); g.arc(p.x + ox, p.y + oy, r * (0.3 + 0.5 * u), 0, 7); g.fill();
      g.fillStyle = `rgba(90,220,235,${0.2 + 0.5 * u})`; g.beginPath(); g.arc(p.x - ox, p.y - oy, r * (0.3 + 0.5 * u), 0, 7); g.fill();
    } else if (type === "comet") {
      g.strokeStyle = `rgba(170,215,255,${0.1 + 0.6 * u})`; g.lineWidth = Math.max(1, r * 1.5 * u);
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke();
    } else {                                                              // gold / sparkle / star: jejak lembut + kilau bintang
      const col = type === "gold" ? "255,210,80" : type === "sparkle" ? "255,160,225" : "255,240,150";
      g.strokeStyle = `rgba(${col},${0.1 + 0.5 * u})`; g.lineWidth = Math.max(1, r * 1.1 * u); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke();
      if (rnd(i, 5) > 0.55) {
        const sx = p.x + (rnd(i, 6) - 0.5) * r * 3, sy = p.y + (rnd(i, 7) - 0.5) * r * 3, sr = r * (0.3 + rnd(i, 8) * 0.5);
        g.strokeStyle = `rgba(255,255,255,${0.35 + 0.5 * u})`; g.lineWidth = 1;
        g.beginPath(); g.moveTo(sx - sr, sy); g.lineTo(sx + sr, sy); g.moveTo(sx, sy - sr); g.lineTo(sx, sy + sr); g.stroke();
      }
    }
  }
  g.restore();
};
ST.ballDot = function (g, x, y, r, b) {
  const fx = b.mode === "flight" ? b.fx || (b.f && b.f.fx) || null : null;
  // jejak posisi hanya dipakai efek skill; bola biasa yang melambung tidak meninggalkan garis/jejak
  if (fx) {
    ST.trail.push({ x, y, r });
    if (ST.trail.length > 22) ST.trail.shift();
  } else if (ST.trail.length) ST.trail.length = 0;
  if (fx) ST.ballFx(g, x, y, r, fx, performance.now());

  // Bola 3D dengan pencahayaan radial & panel berputar sesuai putaran/kecepatan
  g.save();
  const gr = g.createRadialGradient(x - r * 0.34, y - r * 0.36, r * 0.08, x, y, r);
  gr.addColorStop(0, "#ffffff");
  gr.addColorStop(0.55, "#edf0f5");
  gr.addColorStop(0.85, "#b8c1cf");
  gr.addColorStop(1, "#6b7485");
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = gr; g.fill();
  g.clip();

  const spin = b.spin || 0;
  const dirA = Math.atan2(b.vy || 0.2, b.vx || 1);
  const dirs = [[0, 0, 1], [0.88, 0.3, 0.36], [-0.85, -0.35, 0.38], [0.25, -0.88, 0.4], [-0.3, 0.85, 0.42]];
  const cs = Math.cos(spin), sn = Math.sin(spin), ca = Math.cos(dirA), sa = Math.sin(dirA);
  g.fillStyle = "#181d27";
  for (const [ox, oy, oz] of dirs) {
    // Rotasi bola 3D di sumbu pergerakan
    const rx = ox * cs + oz * sn;
    const rz = -ox * sn + oz * cs;
    const fx2 = rx * ca - oy * sa;
    const fy2 = rx * sa + oy * ca;
    if (rz > 0.05) {
      const px = x + fx2 * r * 0.72, py = y + fy2 * r * 0.72;
      const pr = Math.max(0.7, r * 0.32 * (0.45 + 0.55 * rz));
      g.beginPath(); g.arc(px, py, pr, 0, Math.PI * 2); g.fill();
    }
  }
  g.restore();

  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
  g.lineWidth = Math.max(1, r * 0.16); g.strokeStyle = "#0e131d"; g.stroke();
};
function drawReplayHud(g, now) {
  const { cw, chh } = ST;
  g.fillStyle = "rgba(0,0,0,.55)"; g.fillRect(0, 0, cw, 22); g.fillRect(0, chh - 22, cw, 22);
  g.fillStyle = Math.floor(now / 500) % 2 ? "#ff3b3b" : "#a01818"; g.beginPath(); g.arc(14, 11, 5, 0, 7); g.fill();
  g.fillStyle = "#fff"; g.font = "700 12px system-ui,sans-serif"; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText("ULANGAN GOL", 26, 12);
  g.textAlign = "right"; g.fillStyle = "rgba(255,255,255,.8)"; g.font = "600 11px system-ui,sans-serif"; g.fillText("ketuk untuk lewati", cw - 10, chh - 10);
}


/* ---------------------------------------------------------------- efek skill aktif */
ST.fx = [];
const FXIMG = {};
function fxIcon(sid) {                                              // ikon skill (SVG dari skillicons.js) sebagai gambar yang di-cache
  if (FXIMG[sid]) return FXIMG[sid];
  const im = new Image();
  try { im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(window.skillIcon(sid, 44)); } catch (e) { /* abaikan */ }
  return (FXIMG[sid] = im);
}
function fxWarna(sid) { return (typeof SKILL_WARNA !== "undefined" && SKILL_WARNA[sid]) || (typeof KEL_WARNA !== "undefined" && KEL_WARNA[SKILL_KEL[sid]]) || "#facc15"; }
ST.fxSkill = function (name, sid, ti, label) {
  if (!name || !sid) return;
  ST.fx.push({ name, sid, ti, label: label || sid, t0: performance.now(), kel: (typeof SKILL_KEL !== "undefined" && SKILL_KEL[sid]) || "Umpan", c: fxWarna(sid) });
  if (ST.fx.length > 6) ST.fx.shift();
};
function drawSkillFx(g, src, now) {
  if (ST.replay) return;
  const LIFE = 2400;
  ST.fx = ST.fx.filter((f) => now - f.t0 < LIFE);
  for (const f of ST.fx) {
    const p = src.P[f.ti].find((q) => q.name === f.name) || src.P[1 - f.ti].find((q) => q.name === f.name);
    if (!p) continue;
    const k = (now - f.t0) / LIFE, pr = ST.proj(p.x, p.y, 0), top = ST.proj(p.x, p.y, 2.6), s = ST.cam.S, fade = k < 0.12 ? k / 0.12 : Math.max(0, 1 - (k - 0.55) / 0.45);
    g.save(); g.lineCap = "round";
    // gelombang di kaki
    for (let w = 0; w < 2; w++) {
      const kk = Math.min(1, Math.max(0, k * 2.2 - w * 0.35)); if (kk <= 0 || kk >= 1) continue;
      g.globalAlpha = (1 - kk) * 0.9; g.strokeStyle = f.c; g.lineWidth = 2.4 - w;
      g.beginPath(); g.ellipse(pr.x, pr.y, s * (0.8 + kk * 3.4), s * (0.8 + kk * 3.4) * 0.42, 0, 0, 7); g.stroke();
    }
    // cahaya (aura) di sekeliling pemain
    g.globalAlpha = fade * 0.55; g.globalCompositeOperation = "lighter";
    const ag = g.createRadialGradient(pr.x, top.y + s * 0.8, 0, pr.x, top.y + s * 0.8, s * 3.2); ag.addColorStop(0, f.c); ag.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = ag; g.fillRect(pr.x - s * 3.4, top.y - s * 2.6, s * 6.8, s * 7);
    g.globalCompositeOperation = "source-over";
    // ciri khas tiap kelompok skill
    g.globalAlpha = fade; g.strokeStyle = f.c; g.fillStyle = f.c; g.lineWidth = 2;
    const cx = pr.x, cy = (pr.y + top.y) / 2;
    if (f.kel === "Tembakan" || f.kel === "Bola Mati") {                      // percikan memancar
      for (let a = 0; a < 10; a++) { const ang = a * 0.628 + k, r0 = s * (1.1 + k * 2.2), r1 = r0 + s * (0.9 + 0.8 * (a % 2)); g.beginPath(); g.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0 * 0.7); g.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1 * 0.7); g.stroke(); }
    } else if (f.kel === "Umpan") {                                          // dua titik mengorbit + garis umpan
      for (let a = 0; a < 3; a++) { const ang = k * 9 + a * 2.09; g.beginPath(); g.arc(cx + Math.cos(ang) * s * 2.1, cy + Math.sin(ang) * s * 1.4, Math.max(2, s * 0.22), 0, 7); g.fill(); }
    } else if (f.kel === "Dribel") {                                         // garis kecepatan
      g.globalAlpha = fade * 0.8; for (let a = 0; a < 5; a++) { const dy = (a - 2) * s * 0.55, ln = s * (2.2 + (a % 2)); g.beginPath(); g.moveTo(cx - s * 1.2, cy + dy); g.lineTo(cx - s * 1.2 - ln * (0.4 + k), cy + dy); g.stroke(); }
    } else if (f.kel === "Bertahan") {                                       // perisai
      g.globalAlpha = fade * 0.9; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, s * 2.1, -2.4, -0.74); g.stroke(); g.beginPath(); g.arc(cx, cy, s * 2.1, 0.74, 2.4); g.stroke();
    } else if (f.kel === "Kiper") {                                          // sarung tangan: tiang cahaya
      g.globalAlpha = fade * 0.5; const cg = g.createLinearGradient(0, top.y - s * 3, 0, pr.y); cg.addColorStop(0, "rgba(255,255,255,0)"); cg.addColorStop(1, f.c); g.fillStyle = cg; g.fillRect(cx - s * 0.9, top.y - s * 3, s * 1.8, pr.y - top.y + s * 3);
    } else {                                                                 // Fisik: denyut ganda
      g.lineWidth = 3; for (let w = 0; w < 2; w++) { const kk = (k * 1.6 + w * 0.4) % 1; g.globalAlpha = fade * (1 - kk); g.beginPath(); g.arc(cx, cy, s * (1 + kk * 2.6), 0, 7); g.stroke(); }
    }
    // lencana nama skill melayang di atas kepala
    const rise = Math.min(1, k * 4) * s * 1.2, bx = pr.x, by = top.y - s * 1.1 - rise;
    g.globalAlpha = fade; g.font = "700 12px system-ui, sans-serif"; g.textAlign = "left"; g.textBaseline = "middle";
    const tw = g.measureText(f.label).width, bw = tw + 38, bh = 24;
    g.fillStyle = "rgba(10,18,36,.88)"; g.beginPath(); g.roundRect ? g.roundRect(bx - bw / 2, by - bh / 2, bw, bh, 12) : g.rect(bx - bw / 2, by - bh / 2, bw, bh); g.fill();
    g.strokeStyle = f.c; g.lineWidth = 1.5; g.stroke();
    const im = fxIcon(f.sid); if (im.complete && im.naturalWidth) g.drawImage(im, bx - bw / 2 + 3, by - 11, 22, 22);
    g.fillStyle = "#fff"; g.fillText(f.label, bx - bw / 2 + 28, by + 1);
    g.restore();
  }
}

/* ---------------------------------------------------------------- loop utama & replay */
ST.frame = function (now, dt, live) {
  if (ST.replayQ && !ST.replay && performance.now() >= ST.replayQ.at && !(typeof varActive !== "undefined" && varActive)) {
    ST.replay = { frames: ST.replayQ.frames, i: 0 }; ST.replayQ = null; ST.capShow(false);
    ST.camBackup = { x: ST.cam.x, y: ST.cam.y }; ST.calls.clear();
  }
  if (ST.replay) {
    const r = ST.replay; r.i += dt * 20 * 0.65;
    if (r.i >= r.frames.length - 1.01) { ST.replay = null; ST.capShow(true); ST.draw(now, dt, live); return; }
    ST.draw(now, dt, replaySrc());
    return;
  }
  ST.draw(now, dt, live);
  ST.record(dt, live);
};
ST.capShow = function (on) { const c = document.getElementById("cap"); if (c) c.style.visibility = on ? "" : "hidden"; };
ST.skipReplay = function () { if (ST.replay) { ST.replay = null; ST.replayQ = null; ST.capShow(true); return true; } return false; };
ST.pick = function (px, py) {
  let best = null, bd = 1e9;
  for (const h of ST.hitList) { const d = Math.hypot(h.x - px, h.y - py); if (d < h.r && d < bd) { bd = d; best = h.p; } }
  return best;
};

/* ---------------------------------------------------------------- VAR Siaran TV: zoom ke pemain asli (kamera samping <-> sorot atas + garis kalibrasi) */
ST.drawVarScene = function (c, g, v, el, camMode) {
  const Wd = 960, Ht = 540;
  if (c.width !== Wd || c.height !== Ht) { c.width = Wd; c.height = Ht; }
  const mode = camMode || "auto";
  const dir = v.team === 0 ? 1 : -1;
  const cl = (val, lo, hi) => Math.max(lo, Math.min(hi, val));
  const ease = (x) => 1 - Math.pow(1 - cl(x, 0, 1), 3);
  const smooth = (x) => { const t = cl(x, 0, 1); return t * t * (3 - 2 * t); };

  const def = {
    name: (v.def && v.def.name) || "Bek",
    slot: (v.def && v.def.slot) || "CB",
    t: v.def && v.def.t != null ? v.def.t : (1 - v.team),
    x: v.def ? v.def.x : 75,
    y: v.def ? v.def.y : CYm,
    hx: v.def && v.def.hx != null ? v.def.hx : dir,
    hy: v.def && v.def.hy != null ? v.def.hy : 0,
    vx: (v.def && v.def.vx) || 0,
    vy: (v.def && v.def.vy) || 0,
    pose: v.def && v.def.pose ? v.def.pose : null,
  };
  const att = {
    name: (v.att && v.att.name) || "Penyerang",
    slot: (v.att && v.att.slot) || "ST",
    t: v.att && v.att.t != null ? v.att.t : v.team,
    x: v.att ? v.att.x : 76,
    y: v.att ? v.att.y : CYm + 3,
    hx: v.att && v.att.hx != null ? v.att.hx : dir,
    hy: v.att && v.att.hy != null ? v.att.hy : 0,
    vx: (v.att && v.att.vx) || 0,
    vy: (v.att && v.att.vy) || 0,
    pose: v.att && v.att.pose ? v.att.pose : null,
  };
  const passer = v.passer ? {
    name: v.passer.name,
    slot: v.passer.slot || "CM",
    t: v.passer.t != null ? v.passer.t : v.team,
    x: v.passer.x,
    y: v.passer.y,
    hx: v.passer.hx != null ? v.passer.hx : dir,
    hy: v.passer.hy != null ? v.passer.hy : 0,
    vx: v.passer.vx || 0,
    vy: v.passer.vy || 0,
    pose: v.passer.pose || { n: "kick", f: 0.45 },
  } : null;

  const tZoom = ease(el / 1550);
  const tElev = mode === "side" ? 0 : mode === "top" ? 1 : smooth((el - 1500) / 1350);
  const sinT = T_SIN + (0.86 - T_SIN) * tElev;
  const cosT = Math.sqrt(Math.max(0.16, 1 - sinT * sinT));
  const pPersp = 0.0042 - 0.0024 * tElev;

  const midX = (def.x + att.x) / 2, midY = (def.y + att.y) / 2;
  const hasWidePasser = passer && Math.hypot(passer.x - midX, passer.y - midY) < 38;
  const wideX = hasWidePasser ? midX + (passer.x - midX) * 0.25 : midX;
  const wideY = hasWidePasser ? midY + (passer.y - midY) * 0.22 : midY;
  const camX = wideX + (midX - wideX) * tZoom;
  const camY = wideY + (midY - wideY) * tZoom;

  const dxGap = Math.abs(att.x - def.x), dyGap = Math.abs(att.y - def.y);
  const S_wide = Wd / (hasWidePasser ? Math.max(22, Math.min(42, Math.abs(passer.x - midX) + 18)) : 28);
  const S_close = cl(Math.min((Wd * 0.62) / Math.max(4.5, dxGap + 4.2), (Ht * 0.56) / Math.max(3.6, (dyGap + 3.4) * sinT)), 26, 48);
  const S = S_wide + (S_close - S_wide) * tZoom;

  const yaw = ST.baseYaw || 0, yc = Math.cos(yaw), ys = Math.sin(yaw);
  const vp = (wx, wy, wh = 0) => {
    const ox = wx - camX, oy = wy - camY;
    const dx = ox * yc - oy * ys, dy = ox * ys + oy * yc;
    const sc = 1 + pPersp * dy;
    return {
      x: Wd / 2 + dx * S * sc,
      y: Ht * 0.55 + (dy + 0.5 * pPersp * dy * dy) * S * sinT - wh * S * sc * cosT,
      s: S * sc,
      dy,
    };
  };

  // 1. Latar rumput stadion & garis lapangan asli dalam proyeksi perspektif
  g.fillStyle = "#164823";
  g.fillRect(0, 0, Wd, Ht);
  const nStripe = 14;
  for (let i = 0; i < nStripe; i++) {
    const x0 = (PLm / nStripe) * i, x1 = (PLm / nStripe) * (i + 1);
    g.fillStyle = i % 2 ? "#2d7a3a" : "#276e33";
    poly(g, [vp(x0, 0), vp(x1, 0), vp(x1, PWm), vp(x0, PWm)], true);
    g.fill();
  }
  g.strokeStyle = "rgba(255,255,255,0.85)";
  g.lineWidth = Math.max(1.5, S * 0.08);
  const drawPitchSeg = (pts) => { poly(g, pts.map((pt) => vp(pt[0], pt[1])), false); g.stroke(); };
  drawPitchSeg([[0, 0], [PLm, 0], [PLm, PWm], [0, PWm], [0, 0]]);
  drawPitchSeg([[PLm / 2, 0], [PLm / 2, PWm]]);
  for (const s of [0, 1]) {
    const gx = s ? PLm : 0, d = s ? -1 : 1;
    drawPitchSeg([[gx, CYm - 20.16], [gx + d * 16.5, CYm - 20.16], [gx + d * 16.5, CYm + 20.16], [gx, CYm + 20.16]]);
    drawPitchSeg([[gx, CYm - 9.16], [gx + d * 5.5, CYm - 9.16], [gx + d * 5.5, CYm + 9.16], [gx, CYm + 9.16]]);
  }

  // 2. Zona & Garis Kalibrasi VAR di permukaan rumput (tanpa lingkaran)
  const off = v.verdict === "offside";
  const tSweep = smooth((el - 1250) / 850);
  if (tSweep > 0) {
    g.save();
    // Zona offside antara garis bek dan penyerang (atau area terlarang tipis)
    const zx1 = off ? att.x : att.x;
    const zPts = [vp(def.x, 0), vp(zx1, 0), vp(zx1, PWm), vp(def.x, PWm)];
    g.fillStyle = off ? `rgba(239, 68, 68, ${(0.18 * tSweep).toFixed(3)})` : `rgba(34, 197, 94, ${(0.14 * tSweep).toFixed(3)})`;
    poly(g, zPts, true);
    g.fill();

    // Garis Bek (Biru/Putih siaran TV) menyapu keluar dari kaki bek
    const d0 = vp(def.x, def.y * (1 - tSweep)), d1 = vp(def.x, def.y + (PWm - def.y) * tSweep);
    g.strokeStyle = "rgba(56, 189, 248, 0.95)";
    g.lineWidth = 4.2;
    g.beginPath(); g.moveTo(d0.x, d0.y); g.lineTo(d1.x, d1.y); g.stroke();
    g.strokeStyle = "#ffffff";
    g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(d0.x, d0.y); g.lineTo(d1.x, d1.y); g.stroke();

    // Garis Penyerang (Merah jika offside, Hijau/Emas jika onside) menyapu keluar dari penyerang
    const a0 = vp(att.x, att.y * (1 - tSweep)), a1 = vp(att.x, att.y + (PWm - att.y) * tSweep);
    g.strokeStyle = off ? "rgba(255, 77, 77, 0.96)" : "rgba(74, 222, 128, 0.96)";
    g.lineWidth = 3.6;
    g.setLineDash([10, 5]);
    g.beginPath(); g.moveTo(a0.x, a0.y); g.lineTo(a1.x, a1.y); g.stroke();
    g.setLineDash([]);
    g.restore();
  }

  // 3. Render pemain pixel-art asli (renderRig) sesuai urutan kedalaman
  const renderList = [];
  if (Array.isArray(v.extras)) {
    for (const ex of v.extras) renderList.push({ p: ex, kind: "extra" });
  }
  if (passer && (Math.hypot(passer.x - camX, passer.y - camY) < 42)) renderList.push({ p: passer, kind: "passer" });
  renderList.push({ p: def, kind: "def" });
  renderList.push({ p: att, kind: "att" });

  const sorted = renderList.map((it) => {
    const pr = vp(it.p.x, it.p.y, 0);
    return { ...it, pr };
  }).sort((a, b) => a.pr.dy - b.pr.dy);

  const heightCompress = 0.56 + 0.44 * (cosT / T_COS);
  const drawPlayerSprite = (item) => {
    const { p, kind, pr } = item;
    if (pr.x < -120 || pr.x > Wd + 120 || pr.y < -120 || pr.y > Ht + 160) return;
    const isKey = kind === "att" || kind === "def";
    const alpha = isKey ? 1 : (kind === "passer" ? Math.max(0.45, 1 - 0.35 * tZoom) : Math.max(0.28, 0.85 - 0.5 * tZoom));
    const speedV = Math.hypot(p.vx || 0, p.vy || 0);
    let pz;
    if (p.pose && p.pose.n) {
      pz = { n: p.pose.n, f: p.pose.f != null ? p.pose.f : ((p.pose.t || 0) + (p.pose.f0 || 0) * (p.pose.dur || 1)) / (p.pose.dur || 1), dx: p.pose.dx, dy: p.pose.dy, side: p.pose.side };
    } else if (isKey) {
      pz = { n: speedV > 5 ? "sprint" : "run", f: ((p.x * 0.7 + p.y * 0.3) % TAU2 + TAU2) % TAU2 };
    } else {
      pz = { n: speedV < 0.45 ? "idle" : speedV < 2.3 ? "walk" : "run", f: ((p.x * 0.5 + p.y * 0.4) % TAU2 + TAU2) % TAU2 };
    }
    let hx = p.hx, hy = p.hy;
    if (!hx && !hy) { hx = p.t === 0 ? 1 : -1; hy = 0; }
    const psi = Math.atan2(hx * yc - hy * ys, hx * ys + hy * yc);
    const psiIdx = ((Math.round(psi / (Math.PI / 4)) % 8) + 8) % 8;
    const uT = cl((2.3 * 1.18 * 1.88 * pr.s * T_COS) / 25, 1.4, 7.2);
    const { c: spr, sf } = spriteFor(appFor({ name: p.name, slot: p.slot || "CM" }, p.t != null ? p.t : 0), pz, pz.f, psiIdx, uT);
    const m = spr._meta;

    g.save();
    g.globalAlpha = alpha;
    // Bayangan kaki realistis di rumput
    g.beginPath();
    g.ellipse(pr.x, pr.y, 6.4 * uT, 2.7 * uT * (sinT / T_SIN), 0, 0, Math.PI * 2);
    g.fillStyle = "rgba(0,0,0,0.36)";
    g.fill();

    // Sprite pemain pixel-art asli (tajam tanpa blur)
    const dw = spr.width * sf;
    const dh = spr.height * sf * heightCompress;
    const dx = pr.x - m.ox * sf;
    const dy = pr.y - m.oy * sf * heightCompress;
    g.imageSmoothingEnabled = false;
    g.drawImage(spr, dx, dy, dw, dh);
    g.imageSmoothingEnabled = true;

    // Penanda kaki silang + garis vertikal proyeksi (plumb line) hanya untuk Bek & Penyerang kunci (tanpa lingkaran)
    if (isKey && tSweep > 0) {
      const col = kind === "def" ? "#38bdf8" : (off ? "#ff4d4d" : "#4ade80");
      const topHead = vp(p.x, p.y, 1.75 * tSweep);
      g.strokeStyle = col;
      g.lineWidth = 2.2;
      g.setLineDash([4, 4]);
      g.beginPath(); g.moveTo(topHead.x, topHead.y); g.lineTo(pr.x, pr.y); g.stroke();
      g.setLineDash([]);
      // Tanda silang kalibrasi VAR di rumput (bukan bulet)
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(pr.x - 8, pr.y); g.lineTo(pr.x + 8, pr.y);
      g.moveTo(pr.x, pr.y - 5); g.lineTo(pr.x, pr.y + 5);
      g.stroke();
    }
    g.restore();
    return { pr, headY: pr.y - m.oy * sf * heightCompress + 10 * sf * heightCompress };
  };

  const renderedPos = {};
  for (const item of sorted) {
    const res = drawPlayerSprite(item);
    if (res && (item.kind === "att" || item.kind === "def")) renderedPos[item.kind] = res;
  }

  // Bola di kaki pengumpan saat awal freeze-frame (bila terlihat di kamera awal)
  if (passer && tZoom < 0.7) {
    const bp = vp(passer.x + (passer.hx || dir) * 0.55, passer.y + (passer.hy || 0) * 0.55, 0);
    if (bp.x > 0 && bp.x < Wd && bp.y > 0 && bp.y < Ht) {
      g.save();
      g.globalAlpha = 1 - tZoom * 0.6;
      ST.ballDot(g, bp.x, bp.y - Math.max(3, bp.s * 0.16), Math.max(3.5, bp.s * 0.28), { h: 0, mode: "static", vx: 0, vy: 0, spin: 0 });
      g.restore();
    }
  }

  // 4. Label Pemain Asli + Pengukur Jarak Antar Garis
  if (el > 1800) {
    const lAlpha = smooth((el - 1800) / 450);
    g.save();
    g.globalAlpha = lAlpha;
    const drawTag = (kind, prefix, col) => {
      const rp = renderedPos[kind];
      const p = kind === "def" ? def : att;
      if (!rp) return;
      const nm = p.name.split(" ").pop().toUpperCase();
      const txt = `${prefix}: ${nm}`;
      g.font = "800 12px system-ui, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      const tw = g.measureText(txt).width + 18, by = Math.max(54, rp.headY - 18);
      g.fillStyle = "rgba(8, 12, 22, 0.92)";
      g.beginPath(); g.roundRect ? g.roundRect(rp.pr.x - tw / 2, by - 11, tw, 22, 5) : g.rect(rp.pr.x - tw / 2, by - 11, tw, 22); g.fill();
      g.strokeStyle = col; g.lineWidth = 1.8; g.stroke();
      g.fillStyle = "#ffffff"; g.fillText(txt, rp.pr.x, by + 0.5);
    };
    drawTag("def", "BEK", "#38bdf8");
    drawTag("att", "PENYERANG", off ? "#ff4d4d" : "#4ade80");
    g.restore();
  }

  if (el > 2250) {
    const rAlpha = smooth((el - 2250) / 350);
    const ryWorld = cl(Math.max(att.y, def.y) + 2.8, 4, PWm - 4);
    const pD = vp(def.x, ryWorld, 0), pA = vp(att.x, ryWorld, 0);
    const x0 = Math.min(pD.x, pA.x), x1 = Math.max(pD.x, pA.x), yy = Math.min(Ht - 34, Math.max(80, (pD.y + pA.y) / 2));
    const meterDist = Math.abs(att.x - def.x);
    const distLabel = meterDist < 0.05 ? "0.02 m (TIPIS)" : `${meterDist.toFixed(2)} m`;
    g.save();
    g.globalAlpha = rAlpha;
    g.strokeStyle = "#ffffff"; g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x0, yy); g.lineTo(x1, yy);
    g.moveTo(x0, yy - 7); g.lineTo(x0, yy + 7);
    g.moveTo(x1, yy - 7); g.lineTo(x1, yy + 7);
    g.stroke();
    g.font = "800 13px system-ui, sans-serif";
    const lw = g.measureText(distLabel).width + 18, lx = (x0 + x1) / 2, ly = yy - 18;
    g.fillStyle = off ? "rgba(185, 28, 28, 0.94)" : "rgba(16, 185, 129, 0.94)";
    g.beginPath(); g.roundRect ? g.roundRect(lx - lw / 2, ly - 11, lw, 22, 5) : g.rect(lx - lw / 2, ly - 11, lw, 22); g.fill();
    g.strokeStyle = "#ffffff"; g.lineWidth = 1.2; g.stroke();
    g.fillStyle = "#ffffff"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(distLabel, lx, ly + 0.5);
    g.restore();
  }

  // 5. Telemetri siaran di pojok bawah
  const camTxt = mode === "side" ? "KAMERA SAMPING" : mode === "top" ? "ZOOM SOROT ATAS" : (tElev < 0.45 ? "KAMERA SAMPING SIARAN" : "ZOOM SOROT ATAS");
  const zTxt = `${camTxt} · ZOOM ${(1 + 1.8 * tZoom).toFixed(1)}x`;
  g.save();
  g.font = "700 11px ui-monospace, monospace";
  const zW = g.measureText(zTxt).width + 16;
  g.fillStyle = "rgba(8, 12, 22, 0.82)";
  g.fillRect(12, Ht - 32, zW, 22);
  g.fillStyle = "#cbd5e1";
  g.textAlign = "left"; g.textBaseline = "middle";
  g.fillText(zTxt, 20, Ht - 21);
  g.textAlign = "right";
  g.fillStyle = "rgba(255,255,255,0.65)";
  g.fillText(dir > 0 ? "Arah serang ▶" : "◀ Arah serang", Wd - 14, Ht - 21);
  g.restore();
};
