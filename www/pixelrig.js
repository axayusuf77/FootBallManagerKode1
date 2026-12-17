"use strict";
/* Pemain pixel-art gaya Heroic Tactical RPG (proporsi ramping ~1:3.5, bukan chibi gendut):
   wajah tirus bersudut tegas, bahu bidang V-taper ke pinggang ramping, kaki jenjang atletis,
   cel-shading 3 tingkat & kontur tinta ganda antar lapisan agar keren dan tajam di lapangan. */
const RG = {
  Hh: 10.6, thigh: 5.2, shin: 5.4, torso: 7.0, neck: 1.0,
  headR: 3.25, headRx: 3.05, headRy: 3.65, headRz: 3.25,
  shW: 3.05, hipW: 1.55, upper: 3.25, fore: 3.1,
};
const TILT = 35 * Math.PI / 180, T_SIN = Math.sin(TILT), T_COS = Math.cos(TILT);
const RIG_W = 48, RIG_H = 54, RIG_OX = 24, RIG_OY = 45;

const _sm = (t) => t * t * (3 - 2 * t);
const _cl = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------------------------------------------------------------- pose */
function basePose() {
  return {
    lift: 0, pitch: 0, roll: 0, trunk: 0, nod: 0,
    l: { a: 0, k: 0.05, ab: 0.09 }, r: { a: 0, k: 0.05, ab: 0.09 },
    la: { a: 0.06, k: 0.32, ab: 0.14 }, ra: { a: 0.06, k: 0.32, ab: 0.14 },
    ball: false,
  };
}
const TAU2 = Math.PI * 2;
function cyc(P, ph, A, K, armA, armK, lean, bob) {
  const sl = Math.sin(ph), sr = Math.sin(ph + Math.PI);
  P.l.a = A * sl; P.l.k = K * Math.max(0, Math.cos(ph)) + 0.08;
  P.r.a = A * sr; P.r.k = K * Math.max(0, Math.cos(ph + Math.PI)) + 0.08;
  P.ra.a = armA * sl; P.ra.k = armK; P.la.a = armA * sr; P.la.k = armK;
  P.ra.ab = 0.14; P.la.ab = 0.14;
  P.trunk = lean; P.lift = bob * Math.abs(Math.sin(ph));
}

function poseOf(n, f, o) {
  const P = basePose();
  switch (n) {
    case "idle": P.trunk = 0.04 + 0.015 * Math.sin(f); P.ra.a = 0.05; P.la.a = 0.05; P.l.ab = 0.1; P.r.ab = 0.1; break;
    case "walk": cyc(P, f, 0.52, 0.72, 0.48, 0.38, 0.06, 0.24); break;
    case "run": cyc(P, f, 0.86, 1.5, 0.96, 1.25, 0.2, 0.58); break;
    case "sprint": cyc(P, f, 1.02, 1.75, 1.12, 1.35, 0.35, 0.75); break;
    case "call":
      cyc(P, f, 0.85, 1.5, 0.96, 1.25, 0.15, 0.55);
      P.ra.a = 2.85 + 0.22 * Math.sin(f * 2); P.ra.k = 0.15; P.ra.ab = 0.24;
      break;
    case "callstand": P.ra.a = 2.8 + 0.25 * Math.sin(f * 2); P.ra.k = 0.1; P.ra.ab = 0.25; P.trunk = 0.04; break;
    case "kick": case "shoot": {
      const s = n === "shoot" ? 1 : 0.72;
      const back = -0.9 * s, hit = 1.55 * s + 0.1, end = 0.95 * s;
      const a = f < 0.4 ? back + (hit - back) * _sm(f / 0.4) : hit + (end - hit) * _sm((f - 0.4) / 0.6);
      P.r.a = a; P.r.k = f < 0.4 ? 1.7 - 1.5 * _sm(f / 0.4) : 0.25 + 0.5 * _sm((f - 0.4) / 0.6);
      P.l.a = -0.12; P.l.k = 0.55; P.trunk = n === "shoot" ? -0.18 : -0.05;
      P.la.a = 0.7; P.la.ab = 0.95; P.la.k = 0.5; P.ra.a = -0.7; P.ra.ab = 0.6; P.ra.k = 0.4;
      P.lift = f > 0.3 && f < 0.7 ? 0.75 * (n === "shoot" ? 1 : 0.8) : 0;
      break;
    }
    case "header": {
      const e = Math.sin(Math.PI * _cl(f, 0, 1));
      P.lift = 8.5 * e; P.l.a = 0.35; P.l.k = 1.1; P.r.a = 0.05; P.r.k = 1.3;
      P.trunk = f < 0.5 ? -0.48 * _sm(f / 0.5) : -0.48 + 1.05 * _sm(Math.min(1, (f - 0.5) / 0.3));
      P.nod = f > 0.5 ? 0.42 : -0.28; P.la.a = 0.5; P.la.ab = 1.2; P.ra.a = 0.5; P.ra.ab = 1.2; P.la.k = 0.4; P.ra.k = 0.4;
      break;
    }
    case "jump": {
      const e = Math.sin(Math.PI * _cl(f, 0, 1));
      P.lift = 7.5 * e; P.l.k = 0.9; P.r.k = 1.0; P.l.a = 0.3; P.r.a = 0.1;
      P.la.a = 2.9; P.ra.a = 2.9; P.la.ab = 0.3; P.ra.ab = 0.3; P.la.k = 0.1; P.ra.k = 0.1;
      break;
    }
    case "salto": {
      const e = Math.sin(Math.PI * _cl(f, 0, 1)), r = _sm(_cl(f / 0.55, 0, 1));
      P.lift = 9.5 * e + 2.6; P.pitch = -(2.1 * r) + (f > 0.8 ? 0.2 * (f - 0.8) / 0.2 : 0);
      P.r.a = f < 0.55 ? 0.4 + 2.2 * r : 2.6 - 1.0 * _sm((f - 0.55) / 0.45); P.r.k = 0.15;
      P.l.a = 0.2 + 0.7 * r; P.l.k = 1.2; P.trunk = -0.2; P.la.a = 0.2; P.la.ab = 1.4; P.ra.a = 0.2; P.ra.ab = 1.2;
      break;
    }
    case "slide": {
      const r = _sm(_cl(f / 0.22, 0, 1)) * (1 - _sm(_cl((f - 0.7) / 0.3, 0, 1)));
      P.pitch = -1.4 * r; P.lift = -0.55 * r;
      P.r.a = 1.35 * r + 0.1; P.r.k = 0.05; P.l.a = 0.35 * r; P.l.k = 1.5 * r + 0.1; P.trunk = -0.05 * r;
      P.la.a = -0.7 * r; P.la.ab = 0.9; P.ra.a = 0.5 * r; P.ra.ab = 1.0;
      break;
    }
    case "tackle": {
      const e = Math.sin(Math.PI * _cl(f, 0, 1));
      P.r.a = 1.3 * e; P.r.k = 0.3; P.l.a = -0.3 * e; P.l.k = 0.7 * e; P.trunk = 0.3 * e;
      P.la.a = 0.6; P.la.ab = 0.7; P.ra.a = -0.5; P.ra.ab = 0.7;
      break;
    }
    case "fall": {
      const d = _sm(_cl(f / 0.25, 0, 1)) * (1 - _sm(_cl((f - 0.8) / 0.2, 0, 1)));
      P.pitch = 1.45 * d; P.lift = 0; P.la.a = 2.4 * d; P.ra.a = 2.2 * d; P.l.a = -0.2 * d; P.r.a = -0.3 * d;
      break;
    }
    case "celebrate":
      cyc(P, f, 0.8, 1.4, 0.2, 0.2, 0.1, 0.95);
      P.la.a = 2.9; P.ra.a = 2.9; P.la.ab = 0.7; P.ra.ab = 0.7; P.la.k = 0.1; P.ra.k = 0.1;
      break;
    case "celebrate2":
      P.lift = 3 + 3 * Math.abs(Math.sin(f * 1.3)); P.l.k = 0.7; P.r.k = 0.8;
      P.la.a = 2.7 + 0.3 * Math.sin(f * 2); P.ra.a = 2.5 - 0.3 * Math.sin(f * 2); P.la.ab = 0.8; P.ra.ab = 0.8;
      break;
    case "kneeslide":
      P.pitch = -0.45; P.l.a = 0.5; P.l.k = 2.2; P.r.a = 0.2; P.r.k = 2.5; P.trunk = -0.35;
      P.la.a = 2.8; P.ra.a = 2.8; P.la.ab = 0.7; P.ra.ab = 0.7; P.lift = -1.4;
      break;
    case "gkready":
      P.l.ab = 0.3; P.r.ab = 0.3; P.l.k = 0.52; P.r.k = 0.52; P.l.a = 0.24; P.r.a = 0.24; P.trunk = 0.28; P.lift = -0.45;
      P.la.a = 0.82; P.ra.a = 0.82; P.la.ab = 0.75; P.ra.ab = 0.75; P.la.k = 0.7; P.ra.k = 0.7;
      break;
    case "dive": {
      const s = (o && o.side) || 1, r = _sm(_cl(f / 0.35, 0, 1)) * (1 - 0.7 * _sm(_cl((f - 0.75) / 0.25, 0, 1)));
      P.roll = -s * 1.35 * r; P.lift = 5 * Math.sin(Math.PI * _cl(f * 1.1, 0, 1)) + 1; P.pitch = 0.1;
      P.la.a = 3.0; P.ra.a = 3.0; P.la.ab = 0.08; P.ra.ab = 0.08; P.la.k = 0.05; P.ra.k = 0.05;
      P.l.a = 0.3; P.l.k = 0.7; P.r.a = -0.2; P.r.k = 0.3; P.l.ab = 0.32; P.r.ab = 0.28;
      break;
    }
    case "catch": {
      const e = Math.sin(Math.PI * _cl(f, 0, 1));
      P.lift = 3.2 * e; P.la.a = 2.4 - 1.4 * _sm(_cl((f - 0.4) / 0.6, 0, 1)); P.ra.a = P.la.a;
      P.la.ab = 0.25; P.ra.ab = 0.25; P.la.k = 0.2 + 1.4 * _sm(_cl((f - 0.5) / 0.5, 0, 1)); P.ra.k = P.la.k;
      P.l.k = 0.6; P.r.k = 0.8; P.trunk = 0.1; P.ball = f > 0.45;
      break;
    }
    case "hold": P.la.a = 0.95; P.ra.a = 0.95; P.la.k = 1.65; P.ra.k = 1.65; P.la.ab = 0.35; P.ra.ab = 0.35; P.trunk = 0.05; P.ball = true; break;
    case "throw": {
      const a = f < 0.3 ? 2.2 * _sm(f / 0.3) : 2.2 - 3.2 * _sm(Math.min(1, (f - 0.3) / 0.35));
      P.ra.a = a; P.ra.k = 0.5; P.ra.ab = 0.2; P.la.a = 0.9; P.la.ab = 0.6;
      P.l.a = 0.35; P.r.a = -0.3; P.l.k = 0.4; P.trunk = f < 0.35 ? -0.1 : 0.25; P.ball = f < 0.4;
      break;
    }
    case "throwin": {
      const e = f < 0.4 ? _sm(f / 0.4) : 1 - _sm(_cl((f - 0.4) / 0.4, 0, 1));
      P.la.a = 2.6 + 0.4 * e; P.ra.a = P.la.a; P.la.ab = 0.2; P.ra.ab = 0.2; P.la.k = 0.2; P.ra.k = 0.2;
      P.trunk = -0.35 * e + 0.2 * (1 - e) * (f > 0.4 ? 1 : 0);
      P.l.a = 0.3; P.r.a = -0.4; P.l.k = 0.5; P.ball = f < 0.45;
      break;
    }
    case "wall": P.la.a = 0.6; P.ra.a = 0.6; P.la.k = 1.5; P.ra.k = 1.5; P.la.ab = 0.1; P.ra.ab = 0.1; P.trunk = 0.12; break;
    default: break;
  }
  return P;
}

/* ---------------------------------------------------------------- kinematika 3D */
function rigJoints(P, psi) {
  const J = {}, R = RG;
  const leg = (s, L) => {
    const hip = [s * R.hipW, 0, 0];
    const d1 = [s * Math.sin(L.ab), -Math.cos(L.a) * Math.cos(L.ab), Math.sin(L.a) * Math.cos(L.ab)];
    const knee = [hip[0] + d1[0] * R.thigh, hip[1] + d1[1] * R.thigh, hip[2] + d1[2] * R.thigh];
    const a2 = L.a - L.k;
    const d2 = [s * Math.sin(L.ab) * 0.45, -Math.cos(a2), Math.sin(a2)];
    const ankle = [knee[0] + d2[0] * R.shin, knee[1] + d2[1] * R.shin, knee[2] + d2[2] * R.shin];
    const fa = a2 * 0.5 + 1.15;
    const toe = [ankle[0], ankle[1] - 0.45, ankle[2] + Math.sin(Math.min(fa, 1.5)) * 2.25];
    return { hip, knee, ankle, toe };
  };
  J.l = leg(-1, P.l); J.r = leg(1, P.r);
  const tr = P.trunk, ch = R.torso;
  const neck = [0, Math.cos(tr) * ch, Math.sin(tr) * ch];
  J.pelvis = [0, 0, 0]; J.neck = neck;
  const sh = [neck[0], neck[1] - 0.85 * Math.cos(tr), neck[2] - 0.85 * Math.sin(tr)];
  const hn = tr * 0.55 + P.nod;
  J.head = [0, neck[1] + Math.cos(hn) * (R.neck + R.headRy * 0.92), neck[2] + Math.sin(hn) * (R.neck + R.headRy * 0.92)];
  J.headTilt = hn;
  const arm = (s, A) => {
    const so = [s * R.shW, sh[1], sh[2]];
    const d1 = [s * Math.sin(A.ab), -Math.cos(A.a) * Math.cos(A.ab), Math.sin(A.a) * Math.cos(A.ab)];
    const el = [so[0] + d1[0] * R.upper, so[1] + d1[1] * R.upper, so[2] + d1[2] * R.upper];
    const a2 = A.a + A.k;
    const d2 = [s * Math.sin(A.ab) * 0.65, -Math.cos(a2), Math.sin(a2)];
    const wr = [el[0] + d2[0] * R.fore, el[1] + d2[1] * R.fore, el[2] + d2[2] * R.fore];
    return { so, el, wr };
  };
  J.la = arm(-1, P.la); J.ra = arm(1, P.ra);
  const cp = Math.cos(P.pitch), sp = Math.sin(P.pitch), cr = Math.cos(P.roll), sr = Math.sin(P.roll), cy = Math.cos(psi), sy = Math.sin(psi);
  const tf = (p) => {
    let x = p[0], y = p[1], z = p[2];
    const y1 = y * cp - z * sp, z1 = y * sp + z * cp; y = y1; z = z1;
    const x2 = x * cr - y * sr, y2 = x * sr + y * cr; x = x2; y = y2;
    y += RG.Hh + P.lift;
    const X = x * cy + z * sy, Z = -x * sy + z * cy;
    return [X, y * T_COS - Z * T_SIN, Z * T_COS + y * T_SIN];
  };
  const out = {};
  for (const k of ["l", "r", "la", "ra"]) for (const q in J[k]) out[k + "." + q] = tf(J[k][q]);
  out.pelvis = tf(J.pelvis); out.neck = tf(J.neck); out.head = tf(J.head); out.sh = tf([0, sh[1], sh[2]]);
  out.hl = tf([-R.hipW, 0, 0]); out.hr = tf([R.hipW, 0, 0]);
  out.hairDirs = { tilt: J.headTilt, cp, sp, cr, sr, cy, sy };
  return out;
}

/* ---------------------------------------------------------------- cache warna & rasterisasi cel-pixel cepat */
const _RGB_CACHE = new Map();
function _rgbArr(hex) {
  if (!hex || hex[0] !== "#") return [140, 140, 150];
  let a = _RGB_CACHE.get(hex);
  if (!a) {
    const n = parseInt(hex.slice(1), 16);
    a = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    _RGB_CACHE.set(hex, a);
  }
  return a;
}
function _mixRGB(a, b, t) {
  return [
    Math.max(0, Math.min(255, Math.round(a[0] + (b[0] - a[0]) * t))),
    Math.max(0, Math.min(255, Math.round(a[1] + (b[1] - a[1]) * t))),
    Math.max(0, Math.min(255, Math.round(a[2] + (b[2] - a[2]) * t))),
  ];
}
function _shadeRGB(a, k) {
  return [
    Math.max(0, Math.min(255, Math.round(a[0] * k))),
    Math.max(0, Math.min(255, Math.round(a[1] * k))),
    Math.max(0, Math.min(255, Math.round(a[2] * k))),
  ];
}

const PID_TORSO = 1, PID_TRIM = 2, PID_SHORTS = 3, PID_LEGL = 4, PID_LEGR = 5;
const PID_BOOTL = 6, PID_BOOTR = 7, PID_ARML = 8, PID_ARMR = 9, PID_HANDL = 10, PID_HANDR = 11;
const PID_HEAD = 12, PID_HAIRF = 13, PID_HAIRB = 14, PID_BAND = 15, PID_CAPT = 16;

function renderRig(ap, P, psi, u) {
  const W = Math.ceil(RIG_W * u), H = Math.ceil(RIG_H * u), ox = RIG_OX * u, oy = RIG_OY * u;
  const N = W * H;
  const rBuf = new Uint8Array(N), gBuf = new Uint8Array(N), bBuf = new Uint8Array(N), pid = new Uint8Array(N);
  const dp = new Float32Array(N).fill(-1e9);

  const cSkin = _rgbArr(ap.skin), cHair = _rgbArr(ap.hair), cEye = _rgbArr(ap.eye || "#2a1a10");
  const cShirt = _rgbArr(ap.shirt), cShirt2 = _rgbArr(ap.shirt2 || ap.shirt), cTrim = _rgbArr(ap.trim || "#facc15");
  const cCollar = _rgbArr(ap.collar || "#f8fafc"), cShorts = _rgbArr(ap.shorts), cSocks = _rgbArr(ap.socks);
  const cBoots = _rgbArr(ap.boots), cGlove = _rgbArr(ap.glove || ap.skin), cBand = _rgbArr(ap.band || "#facc15");
  const cGold = [250, 204, 21], cWhite = [248, 250, 252], cInk = [16, 14, 20], cSole = [22, 19, 26];

  const J = rigJoints(P, psi);
  const hd = J.hairDirs;
  const rotHead = (lx, ly, lz) => {
    const hn = hd.tilt;
    let y = ly * Math.cos(hn) - lz * Math.sin(hn), z = ly * Math.sin(hn) + lz * Math.cos(hn), x = lx;
    const y1 = y * hd.cp - z * hd.sp, z1 = y * hd.sp + z * hd.cp; y = y1; z = z1;
    const x2 = x * hd.cr - y * hd.sr, y2 = x * hd.sr + y * hd.cr; x = x2; y = y2;
    const X = x * hd.cy + z * hd.sy, Z = -x * hd.sy + z * hd.cy;
    return [X, y * T_COS - Z * T_SIN, Z * T_COS + y * T_SIN];
  };
  const toLocalHead = (X, Yup, Zd) => {
    const y = Yup * T_COS + Zd * T_SIN, Z = Zd * T_COS - Yup * T_SIN;
    const x = X * hd.cy - Z * hd.sy, z0 = X * hd.sy + Z * hd.cy;
    const x1 = x * hd.cr + y * hd.sr, y1 = -x * hd.sr + y * hd.cr;
    const y2 = y1 * hd.cp + z0 * hd.sp, z2 = -y1 * hd.sp + z0 * hd.cp;
    const hn = hd.tilt;
    return [x1, y2 * Math.cos(hn) + z2 * Math.sin(hn), -y2 * Math.sin(hn) + z2 * Math.cos(hn)];
  };

  const parts = [];
  const cap = (a, b, ra, rb, col, pId, bias, pat) => parts.push({ a, b, ra, rb, col, pId, bias: bias || 0, pat: pat || null });
  const mid = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  // Kaki jenjang atletis, celana pendek pas badan & sepatu runcing keren
  for (const s of ["l", "r"]) {
    const isL = s === "l", lp = isL ? PID_LEGL : PID_LEGR, bp = isL ? PID_BOOTL : PID_BOOTR;
    const hip = J[s + ".hip"], kn = J[s + ".knee"], an = J[s + ".ankle"], to = J[s + ".toe"];
    const sh = mid(hip, kn, 0.56);
    cap(hip, sh, 1.65, 1.42, cShorts, PID_SHORTS, 0.02, "shorts");
    cap(sh, kn, 1.24, 1.05, cSkin, lp, 0);
    cap(kn, an, 1.18, 0.94, cSocks, lp, 0.01, "sock");
    cap(an, to, 1.15, 0.88, cBoots, bp, 0.04, "boot");
  }
  cap(J.hl, J.hr, 1.72, 1.72, cShorts, PID_SHORTS, 0.03, "shorts");

  // Batang tubuh atletis V-taper: bahu bidang (shW 3.05) menyempit ke pinggang ramping (rb 1.58)!
  const lsh = J["la.so"], rsh = J["ra.so"];
  cap(J.pelvis, J.neck, 1.58, 2.35, cShirt, PID_TORSO, 0.04, "shirt");
  cap(lsh, J.hl, 1.42, 1.32, cShirt, PID_TORSO, 0.01, "shirt");
  cap(rsh, J.hr, 1.42, 1.32, cShirt, PID_TORSO, 0.01, "shirt");
  cap(lsh, rsh, 1.38, 1.38, cShirt, PID_TORSO, 0.03, "shoulder");
  cap(mid(J.neck, J.pelvis, 0.14), J.neck, 1.45, 1.15, cCollar, PID_TRIM, 0.14, "collar");
  cap(J.neck, J.head, 0.92, 0.92, cSkin, PID_HEAD, -0.02);

  // Lengan ramping atletis + manset jersey + tangan / sarung tangan kiper
  for (const s of ["la", "ra"]) {
    const isL = s === "la", apId = isL ? PID_ARML : PID_ARMR, hpId = isL ? PID_HANDL : PID_HANDR;
    const so = J[s + ".so"], el = J[s + ".el"], wr = J[s + ".wr"];
    cap(so, el, 1.18, 0.98, cShirt2, apId, 0.02, "sleeve");
    cap(el, wr, 0.88, 0.78, ap.gk ? cShirt2 : cSkin, apId, 0.02);
    if (ap.capt && isL) cap(mid(so, el, 0.45), mid(so, el, 0.76), 1.24, 1.18, cGold, PID_CAPT, 0.06);
    cap(wr, wr, ap.gk ? 1.28 : 0.96, ap.gk ? 1.28 : 0.96, cGlove, hpId, 0.08, ap.gk ? "glove" : null);
  }

  // Siluet rambut 3D keren (ekor/kuncir berkibar ala jenderal RPG, jambul runcing, mohawk, atau pita ikat kepala)
  const heads = J.head, afroB = ap.style === 4 ? 0.58 : 0;
  const HRx = RG.headRx + afroB, HRy = RG.headRy + afroB, HRz = RG.headRz + afroB;
  const hPt = (lx, ly, lz) => {
    const r = rotHead(lx * HRx, ly * HRy, lz * HRz);
    return [heads[0] + r[0], heads[1] + r[1], heads[2] + r[2]];
  };
  if (ap.style === 1) {
    cap(hPt(0, 0.82, -0.05), hPt(0, 1.36, -0.52), 1.45, 0.35, cHair, PID_HAIRF, 0.12);
    cap(hPt(-0.34, 0.78, -0.05), hPt(-0.62, 1.24, -0.4), 1.15, 0.3, cHair, PID_HAIRF, 0.12);
    cap(hPt(0.34, 0.78, -0.05), hPt(0.62, 1.24, -0.4), 1.15, 0.3, cHair, PID_HAIRF, 0.12);
  } else if (ap.style === 2) {
    // Ekor kuncir dinamis menyapu ke belakang seperti jenderal di referensi
    cap(hPt(0, 0.52, -0.78), hPt(0.22, 0.05, -1.78), 1.75, 1.15, cHair, PID_HAIRB, -0.08);
    cap(hPt(0.22, 0.05, -1.78), hPt(0.55, -0.35, -2.55), 1.15, 0.35, _mixRGB(cHair, [235, 240, 255], 0.2), PID_HAIRB, -0.08);
  } else if (ap.style === 5) {
    cap(hPt(0, 0.84, 0.42), hPt(0, 1.30, -0.05), 0.95, 0.72, cHair, PID_HAIRF, 0.14);
    cap(hPt(0, 1.22, -0.05), hPt(0, 1.16, -0.68), 0.88, 0.42, cHair, PID_HAIRF, 0.12);
  } else if (ap.style === 6) {
    cap(hPt(0, 0.36, -0.84), hPt(-0.42, 0.08, -1.75), 0.62, 0.28, cBand, PID_BAND, -0.06);
    cap(hPt(0, 0.36, -0.84), hPt(0.32, -0.15, -1.62), 0.58, 0.25, cBand, PID_BAND, -0.06);
  }

  const put = (i, j, d, rgb, pId) => {
    const k = j * W + i;
    if (d > dp[k]) {
      dp[k] = d; rBuf[k] = rgb[0]; gBuf[k] = rgb[1]; bBuf[k] = rgb[2]; pid[k] = pId;
    }
  };
  const celK = (dx, dy, r) => {
    const l = (-dx * 0.45 + dy * 0.78) / Math.max(0.5, r);
    return l > 0.46 ? 1.18 : l < -0.30 ? 0.72 : 1.0;
  };

  for (const pt of parts) {
    const ax = pt.a[0], ay = pt.a[1], az = pt.a[2], bx = pt.b[0], by = pt.b[1], bz = pt.b[2];
    const rmax = Math.max(pt.ra, pt.rb);
    const i0 = Math.max(0, Math.floor(ox + (Math.min(ax, bx) - rmax) * u));
    const i1 = Math.min(W - 1, Math.ceil(ox + (Math.max(ax, bx) + rmax) * u));
    const j0 = Math.max(0, Math.floor(oy - (Math.max(ay, by) + rmax) * u));
    const j1 = Math.min(H - 1, Math.ceil(oy - (Math.min(ay, by) - rmax) * u));
    const vx = bx - ax, vy = by - ay, vv = vx * vx + vy * vy;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const X = (i + 0.5 - ox) / u, Y = (oy - (j + 0.5)) / u;
      let t = vv > 1e-6 ? ((X - ax) * vx + (Y - ay) * vy) / vv : 0;
      t = _cl(t, 0, 1);
      const cx = ax + vx * t, cy2 = ay + vy * t, dx = X - cx, dy = Y - cy2;
      const r = pt.ra + (pt.rb - pt.ra) * t, dd = Math.hypot(dx, dy);
      if (dd > r) continue;
      const depth = az + (bz - az) * t + Math.sqrt(Math.max(0, r * r - dd * dd)) * 0.5 + pt.bias;
      let col = pt.col;
      if (pt.pat === "shirt") {
        if (ap.pat === "stripes" && Math.floor((X + 20) / 1.15) % 3 === 0) col = cTrim;
        else if (ap.pat === "hoops" && Math.floor((Y + 20) / 1.5) % 3 === 0) col = cTrim;
        else if (ap.pat === "gk_pad" && Math.abs(dx) > r * 0.65) col = cTrim;
        if (t < 0.16 && pt.a === J.pelvis) col = _shadeRGB(cShirt, 0.74);
      } else if (pt.pat === "shoulder") {
        if (Math.abs(t - 0.1) < 0.12 || Math.abs(t - 0.9) < 0.12) col = cTrim;
      } else if (pt.pat === "collar") {
        if (t > 0.7) col = cCollar;
      } else if (pt.pat === "shorts") {
        if (t < 0.28) col = _shadeRGB(cShorts, 0.72);
        else if (Math.abs(dx) > r * 0.68 && t > 0.3) col = cTrim;
      } else if (pt.pat === "sock") {
        if (t < 0.24) col = cTrim;
      } else if (pt.pat === "sleeve") {
        if (t > 0.78) col = cTrim;
      } else if (pt.pat === "boot") {
        if (dy < -r * 0.35) col = cSole;
      } else if (pt.pat === "glove") {
        if (dy < -r * 0.45) col = cInk;
      }
      put(i, j, depth, _shadeRGB(col, celK(dx, dy, r)), pt.pId);
    }
  }

  // Kepala tirus bersudut tegas (rahang tajam heroik, bukan bulat gemuk)
  {
    const hx = heads[0], hy = heads[1], hz = heads[2];
    const i0 = Math.max(0, Math.floor(ox + (hx - HRx) * u)), i1 = Math.min(W - 1, Math.ceil(ox + (hx + HRx) * u));
    const j0 = Math.max(0, Math.floor(oy - (hy + HRy) * u)), j1 = Math.min(H - 1, Math.ceil(oy - (hy - HRy) * u));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const X = (i + 0.5 - ox) / u - hx, Y = (oy - (j + 0.5)) / u - hy;
      const nx = X / HRx, ny = Y / HRy;
      // rahang meruncing tajam di dagu bawah untuk siluet tampan/tegas
      const jawTaper = ny < -0.15 ? 1 + (-ny - 0.15) * 0.42 : 1;
      const e2 = nx * nx * jawTaper + ny * ny;
      if (e2 > 1) continue;
      const Zs = Math.sqrt(Math.max(0, 1 - e2)) * HRz;
      const loc = toLocalHead(X, Y, Zs);
      const lx = loc[0] / HRx, ly = loc[1] / HRy, lz = loc[2] / HRz;

      let col = cSkin, pId = PID_HEAD, shade = true;
      const alx = Math.abs(lx);
      const top = ap.style === 3 ? 0.52 : ap.style === 4 ? 0.08 : 0.33;
      const bangs = (ap.style !== 3 && ap.style !== 4 && lz > 0.18 && ly > 0.14 && ly < top + 0.12)
        ? ly > (top - 0.16 * Math.pow(Math.max(0, Math.cos(lx * 7.5)), 1.4)) : false;
      const isBand = ap.style === 6 && ly > 0.20 && ly < 0.39 && lz > -0.85;
      const isHair = (ly > top || bangs || (lz < -0.06 && ly > -0.58) || (ap.style !== 3 && alx > 0.78 && ly > -0.15 && lz < 0.55)) && !(ap.style === 5 && alx > 0.34 && ly < 0.65);

      if (isBand) {
        col = cBand; pId = PID_BAND;
      } else if (isHair) {
        col = cHair; pId = PID_HAIRF;
        if (ly > 0.50 && ly < 0.72 && lz > 0.04) { col = _mixRGB(cHair, [235, 240, 255], 0.28); shade = false; }
      } else if (lz > 0.18) {
        // Wajah heroik tegas: alis tajam menyudut, mata tajam ramping (tidak bulat melotot), hidung tegas & dagu tajam
        const browY = 0.16 + Math.max(0, alx - 0.14) * 0.22;
        if (alx >= 0.15 && alx <= 0.58 && Math.abs(ly - browY) < 0.062) {
          col = _mixRGB(cHair, cInk, 0.45); shade = false;
        } else if (alx >= 0.17 && alx <= 0.54 && ly >= -0.085 && ly <= 0.095) {
          if (ly > 0.055) { col = cInk; shade = false; }
          else if (alx > 0.40) { col = cWhite; shade = false; }
          else if (alx >= 0.19 && alx <= 0.26 && ly >= 0.01 && ly <= 0.055) { col = cWhite; shade = false; }
          else if (alx >= 0.24 && alx <= 0.35 && ly >= -0.04 && ly <= 0.03) { col = cInk; shade = false; }
          else { col = cEye; shade = false; }
        } else if (alx < 0.08 && ly < -0.05 && ly > -0.25) {
          col = _shadeRGB(cSkin, 0.76); shade = false;
        } else if (alx < 0.20 && ly < -0.35 && ly > -0.45) {
          col = ap.beard ? _shadeRGB(cSkin, 0.42) : _shadeRGB(cSkin, 0.54); shade = false;
        } else if (ap.beard && ly < -0.24 && ly > -0.84 && lz < 0.94) {
          col = _mixRGB(cHair, cInk, 0.2);
        }
      } else if (alx > 0.84 && ly > -0.18 && ly < 0.20) {
        col = _shadeRGB(cSkin, 0.84);
      }

      if (shade) col = _shadeRGB(col, celK(X, Y, HRx));
      put(i, j, hz + Zs * 0.5 + 0.12, col, pId);
    }
  }

  // Nomor punggung saat menghadap menjauh
  if (u >= 0.9 && ap.num != null && Math.cos(psi) < -0.5) {
    const nx = J.pelvis, nk = J.neck;
    const cxp = ox + ((nx[0] + nk[0]) / 2) * u, cyp = oy - ((nx[1] + nk[1] * 1.1) / 2) * u;
    const s = String(ap.num);
    for (let q = 0; q < s.length; q++) {
      const ci = Math.round(cxp + (q - (s.length - 1) / 2) * 2.4 * u), cj = Math.round(cyp);
      for (let a = -1; a <= 1; a++) {
        const kk = (cj + a) * W + ci;
        if (ci >= 0 && ci < W && cj + a >= 0 && cj + a < H && pid[kk] === PID_TORSO) {
          rBuf[kk] = 248; gBuf[kk] = 250; bBuf[kk] = 252;
        }
      }
    }
  }

  // Kontur tinta ganda: siluet luar hitam tajam + garis pemisah internal antar-bagian tubuh
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  const img = g.createImageData(W, H);
  const out = img.data;

  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const k = j * W + i, off = k * 4, myId = pid[k];
      if (myId === 0) {
        let ortho = false, diag = false;
        if (i + 1 < W && pid[k + 1]) ortho = true;
        else if (i > 0 && pid[k - 1]) ortho = true;
        else if (j + 1 < H && pid[k + W]) ortho = true;
        else if (j > 0 && pid[k - W]) ortho = true;
        if (!ortho) {
          if (i + 1 < W && j + 1 < H && pid[k + W + 1]) diag = true;
          else if (i > 0 && j + 1 < H && pid[k + W - 1]) diag = true;
          else if (i + 1 < W && j > 0 && pid[k - W + 1]) diag = true;
          else if (i > 0 && j > 0 && pid[k - W - 1]) diag = true;
        }
        if (ortho) { out[off] = 16; out[off + 1] = 14; out[off + 2] = 20; out[off + 3] = 255; }
        else if (diag) { out[off] = 16; out[off + 1] = 14; out[off + 2] = 20; out[off + 3] = 215; }
        continue;
      }

      let seam = false;
      const myD = dp[k];
      const checkSeam = (nk) => {
        const nId = pid[nk];
        if (!nId || nId === myId) return false;
        if (dp[nk] > myD + 0.14) return true;
        if ((myId === PID_HEAD && nId === PID_HAIRF) || (myId === PID_SHORTS && nId === PID_TORSO)) return true;
        return false;
      };
      if ((i > 0 && checkSeam(k - 1)) || (j > 0 && checkSeam(k - W)) || (i + 1 < W && checkSeam(k + 1)) || (j + 1 < H && checkSeam(k + W))) {
        seam = true;
      }

      if (seam) {
        out[off] = Math.round(rBuf[k] * 0.24 + 4);
        out[off + 1] = Math.round(gBuf[k] * 0.22 + 4);
        out[off + 2] = Math.round(bBuf[k] * 0.26 + 6);
        out[off + 3] = 255;
      } else {
        out[off] = rBuf[k];
        out[off + 1] = gBuf[k];
        out[off + 2] = bBuf[k];
        out[off + 3] = 255;
      }
    }
  }
  g.putImageData(img, 0, 0);

  const hand = [(J["la.wr"][0] + J["ra.wr"][0]) / 2, (J["la.wr"][1] + J["ra.wr"][1]) / 2];
  cv._meta = { ox, oy, hx: ox + hand[0] * u, hy: oy - hand[1] * u - 0.5 * u, w: W, h: H, u, ball: !!P.ball };
  return cv;
}
