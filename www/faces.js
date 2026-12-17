"use strict";
/* Potret pemain = sprite pixel yang sama dengan pemain di lapangan (sprites.js + pixelrig.js), dipotong dari kepala sampai dada.
   Lapisan: rambut belakang → kepala (diwarnai kulit) → jenggot → hidung → mulut → kumis → mata → alis → rambut depan → aksesoris → kerah jersey.
   Semua pilihan ditentukan dari nama + negara, jadi pemain yang sama selalu berwajah sama. */

const NEG = {
  ID: { n: "Indonesia", skin: ["#c68e5b", "#b97d4b", "#d09a68", "#a96f40", "#be8450"], hair: ["#17110d", "#1c140f", "#241912"], eye: ["#3a2314", "#2a1a10"], asia: 0.4, tipe: "asia" },
  MY: { n: "Malaysia", skin: ["#cf9a66", "#c28e5a", "#d6a373", "#b8834f"], hair: ["#17110d", "#1c140f"], eye: ["#3a2314", "#2a1a10"], asia: 0.4, tipe: "asia" },
  JP: { n: "Jepang", skin: ["#f1d3b0", "#e8c49b", "#f4dcc0", "#eac8a4"], hair: ["#14100c", "#1d1611", "#2b2018"], eye: ["#3a2a1c", "#2a1a10"], asia: 1, tipe: "asia" },
  KR: { n: "Korea Selatan", skin: ["#f2d6b6", "#ebc9a2", "#f5dfc6"], hair: ["#14100c", "#1d1611"], eye: ["#3a2a1c", "#2a1a10"], asia: 1, tipe: "asia" },
  AU: { n: "Australia", skin: ["#f0cfb4", "#e3b896", "#ebc6a6", "#d9a982"], hair: ["#3b2a1c", "#7a5232", "#c9a25b", "#1c140f"], eye: ["#4a7fb5", "#5a8a55", "#6b4a2a"], asia: 0, tipe: "eropa" },
  NL: { n: "Belanda", skin: ["#f6dcc6", "#f0cfb4", "#fae3d0"], hair: ["#c9a25b", "#7a5232", "#3b2a1c", "#a8532b"], eye: ["#4a7fb5", "#6a9a9a", "#5a8a55"], asia: 0, tipe: "eropa" },
  ES: { n: "Spanyol", skin: ["#ecc7a3", "#e4b98f", "#f0d0b0"], hair: ["#1c140f", "#3b2a1c", "#241912"], eye: ["#4a2f1a", "#5a4326"], asia: 0, tipe: "eropa" },
  FR: { n: "Prancis", skin: ["#f3d5bd", "#ebc5a6", "#f8e0cc"], hair: ["#3b2a1c", "#1c140f", "#7a5232", "#c9a25b"], eye: ["#4a7fb5", "#5a4326", "#5a8a55"], asia: 0, tipe: "eropa" },
  EN: { n: "Inggris", skin: ["#f6dcc6", "#f0cfb4", "#eec3a3"], hair: ["#7a5232", "#3b2a1c", "#c9a25b", "#a8532b", "#1c140f"], eye: ["#4a7fb5", "#6a9a9a", "#5a4326"], asia: 0, tipe: "eropa" },
  BR: { n: "Brasil", skin: ["#e3b58d", "#b9824f", "#7c4b2b", "#f0cfb0", "#9a6339"], hair: ["#17110d", "#241912", "#3b2a1c"], eye: ["#3a2314", "#4a2f1a"], asia: 0, tipe: "campur" },
  AR: { n: "Argentina", skin: ["#efcfae", "#e0b891", "#e8c4a0"], hair: ["#1c140f", "#3b2a1c", "#241912", "#7a5232"], eye: ["#4a2f1a", "#5a4326", "#5a8a55"], asia: 0, tipe: "eropa" },
  NG: { n: "Nigeria", skin: ["#5b3a29", "#4a2f20", "#6b4430", "#3e2619"], hair: ["#0d0907", "#120c09"], eye: ["#2a1a10"], asia: 0, tipe: "afrika" },
  GH: { n: "Ghana", skin: ["#5e3b2a", "#4d3222", "#704a33", "#412819"], hair: ["#0d0907", "#120c09"], eye: ["#2a1a10"], asia: 0, tipe: "afrika" },
  SN: { n: "Senegal", skin: ["#4a2e20", "#3b2417", "#573726", "#33200f"], hair: ["#0d0907", "#120c09"], eye: ["#2a1a10"], asia: 0, tipe: "afrika" },
};
NEG.IT = Object.assign({}, NEG.ES, { n: "Italia" }); NEG.DE = Object.assign({}, NEG.NL, { n: "Jerman" });

/* ---------------------------------------------------------------- utilitas */
function _h(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function _rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function _rgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function _hex(c) { return "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join(""); }
function _shade(hex, k) { return _hex(_rgb(hex).map((v) => v * k)); }
function _mix(a, b, t) { const A = _rgb(a), B = _rgb(b); return _hex(A.map((v, i) => v + (B[i] - v) * t)); }
const _f = (n) => Math.round(n * 10) / 10;
const INK = "#1a1210";

/* ---------------------------------------------------------------- potret pixel pemain */
const _portC = new Map();
function portraitURL(nama, kode, umur, tim, slot) {
  const key = `${nama}|${kode}|${tim}|${slot === "GK" ? 1 : 0}`;
  if (_portC.has(key)) return _portC.get(key);
  let url = "";
  try {
    const ap = makeAppearance(nama, kode || "ID", umur || 25, slot || "CM", tim || 0);
    // Sudut heroik 3/4 (+0.25 rad) & piksel SD tajam menonjolkan wajah tirus + bahu bidang
    const src = renderRig(ap, poseOf("idle", 0, {}), 0.25, 2.6);
    const sg = src.getContext("2d"), W = src.width, H = src.height, d = sg.getImageData(0, 0, W, H).data;
    let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (d[(y * W + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    const bh = Math.max(12, y1 - y0 + 1), ch = Math.round(bh * 0.46), cw = Math.max(ch, x1 - x0 + 1), pad = Math.round(ch * 0.1);
    const S = Math.max(cw, ch) + pad * 2, out = document.createElement("canvas");
    out.width = out.height = S;
    const g = out.getContext("2d");
    g.imageSmoothingEnabled = false;
    const bg = g.createLinearGradient(0, 0, 0, S);
    bg.addColorStop(0, tim === 1 ? "#2b1b12" : "#152238");
    bg.addColorStop(1, "#0b0f19");
    g.fillStyle = bg; g.fillRect(0, 0, S, S);
    g.fillStyle = "rgba(250,204,21,0.10)";
    g.fillRect(2, 2, S - 4, 3);
    g.drawImage(src, x0, y0, x1 - x0 + 1, ch, Math.round((S - (x1 - x0 + 1)) / 2), pad, x1 - x0 + 1, ch);
    url = out.toDataURL();
  } catch (e) { url = ""; }
  _portC.set(key, url);
  return url;
}
function faceSVG(nama, kode, umur, opts) {
  opts = opts || {};
  const sz = opts.size || 48, tim = opts.kit === "#ea580c" ? 1 : 0;
  const r = opts.round === false ? "0" : Math.round(sz * 0.16) + "px";
  return `<img src="${portraitURL(nama, kode, umur, tim, opts.slot)}" alt="${String(nama).replace(/"/g, "")}" width="${sz}" height="${sz}" style="width:${sz}px;height:${sz}px;image-rendering:pixelated;border-radius:${r};border:1.5px solid rgba(250,204,21,0.35);display:block;flex-shrink:0;background:#111827">`;
}
window.faceSVG = faceSVG; window.NEG = NEG;
