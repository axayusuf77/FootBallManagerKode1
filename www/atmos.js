"use strict";
/* Suasana lapangan: waktu (siang/sore/malam) + hujan. Digambar sebagai lapisan di atas adegan oleh ST.draw. */
ST.wx = { tod: "siang", rain: false };
const AT = { off: null, drops: [], splash: [], t: 0 };

function atOff(w, h) {
  if (!AT.off) AT.off = document.createElement("canvas");
  if (AT.off.width !== w || AT.off.height !== h) { AT.off.width = w; AT.off.height = h; }
  return AT.off;
}
function vignette(g, a) {
  const { cw, chh } = ST, r = Math.hypot(cw, chh) / 2;
  const v = g.createRadialGradient(cw / 2, chh * 0.55, r * 0.45, cw / 2, chh * 0.55, r);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, `rgba(10,8,20,${a})`);
  g.fillStyle = v; g.fillRect(0, 0, cw, chh);
}
function roofLights() {                                   // posisi lampu atap di layar (mengikuti kamera)
  const far = horizonY(), hh = Math.max(20, far - 4), roof = Math.max(0, far - hh) + 2, out = [];
  for (const x of ST.roofXs()) out.push({ x, y: roof + 6 });
  return out;
}

function drawSiang(g) {
  g.save(); g.globalCompositeOperation = "soft-light"; g.fillStyle = "rgba(255,244,214,.28)"; g.fillRect(0, 0, ST.cw, ST.chh); g.restore();
  vignette(g, 0.22);
}
function drawSore(g) {
  const { cw, chh } = ST;
  g.save();
  g.globalCompositeOperation = "overlay";
  const gr = g.createLinearGradient(0, 0, cw, chh);
  gr.addColorStop(0, "rgba(255,170,70,.62)"); gr.addColorStop(1, "rgba(255,105,60,.42)");
  g.fillStyle = gr; g.fillRect(0, 0, cw, chh);
  g.globalCompositeOperation = "soft-light"; g.fillStyle = "rgba(255,200,120,.35)"; g.fillRect(0, 0, cw, chh);
  g.globalCompositeOperation = "lighter";
  const sun = g.createRadialGradient(cw * 0.1, -chh * 0.05, 0, cw * 0.1, -chh * 0.05, Math.max(cw, chh) * 0.85);
  sun.addColorStop(0, "rgba(255,190,100,.42)"); sun.addColorStop(0.35, "rgba(255,140,60,.14)"); sun.addColorStop(1, "rgba(255,120,50,0)");
  g.fillStyle = sun; g.fillRect(0, 0, cw, chh);
  g.restore();
  vignette(g, 0.34);
}
function drawMalam(g) {
  const { cw, chh, dpr } = ST;
  const off = atOff(Math.round(cw * dpr), Math.round(chh * dpr)), o = off.getContext("2d");
  o.setTransform(dpr, 0, 0, dpr, 0, 0);
  o.globalCompositeOperation = "source-over"; o.clearRect(0, 0, cw, chh);
  o.fillStyle = "rgba(3,8,26,.72)"; o.fillRect(0, 0, cw, chh);
  o.globalCompositeOperation = "destination-out";
  const lights = roofLights();
  const pool = (x, y, rx, ry, a) => {                    // kolam cahaya elips
    o.save(); o.translate(x, y); o.scale(1, ry / rx);
    const k = o.createRadialGradient(0, 0, 0, 0, 0, rx); k.addColorStop(0, `rgba(0,0,0,${a})`); k.addColorStop(0.6, `rgba(0,0,0,${a * 0.65})`); k.addColorStop(1, "rgba(0,0,0,0)");
    o.fillStyle = k; o.beginPath(); o.arc(0, 0, rx, 0, 7); o.fill(); o.restore();
  };
  const c = ST.proj(PLm / 2, CYm, 0), s = ST.cam.S;
  pool(c.x, c.y, Math.max(cw * 0.7, s * 48), Math.max(cw * 0.7, s * 48) * 0.5, 0.78);
  // sorotan menerangi LAPANGAN di koordinat dunia (ikut berputar bersama lapangan), jadi area gawang tidak pernah gelap
  const q = [[-6, -4], [PLm + 6, -4], [PLm + 6, PWm + 4], [-6, PWm + 4]].map(([x, y]) => ST.proj(x, y, 0));
  o.fillStyle = "rgba(0,0,0,.5)"; o.beginPath(); q.forEach((p, i) => (i ? o.lineTo(p.x, p.y) : o.moveTo(p.x, p.y))); o.closePath(); o.fill();
  const pr = Math.max(90, s * 20);
  for (const wx of [8, 30, 52.5, 75, 97]) for (const wy of [14, 54]) { const p = ST.proj(wx, wy, 0); pool(p.x, p.y, pr, pr * 0.6, 0.35); }
  g.drawImage(off, 0, 0, cw, chh);
  // kilau lampu sorot + sorotan ke lapangan
  g.save(); g.globalCompositeOperation = "lighter";
  for (const l of lights) {
    const R = Math.max(46, s * 5.2);
    const beam = g.createLinearGradient(l.x, l.y, l.x, l.y + chh * 0.8);
    beam.addColorStop(0, "rgba(255,244,200,.20)"); beam.addColorStop(1, "rgba(255,244,200,0)");
    g.fillStyle = beam; g.beginPath(); g.moveTo(l.x - 10, l.y); g.lineTo(l.x + 10, l.y); g.lineTo(l.x + R * 2.4, l.y + chh * 0.8); g.lineTo(l.x - R * 2.4, l.y + chh * 0.8); g.closePath(); g.fill();
    const f = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, R);
    f.addColorStop(0, "rgba(255,255,235,.95)"); f.addColorStop(0.18, "rgba(255,240,190,.55)"); f.addColorStop(1, "rgba(255,230,160,0)");
    g.fillStyle = f; g.fillRect(l.x - R, l.y - R, R * 2, R * 2);
    g.fillStyle = "rgba(255,255,245,.95)";
    for (let i = -2; i <= 2; i++) for (let j = 0; j < 2; j++) g.fillRect(l.x + i * 7 - 2, l.y - 6 + j * 7, 4, 4);   // panel lampu
  }
  g.restore();
  g.save(); g.globalCompositeOperation = "soft-light"; g.fillStyle = "rgba(90,130,255,.28)"; g.fillRect(0, 0, cw, chh); g.restore();   // nuansa biru malam
  vignette(g, 0.3);
}
function drawHujan(g, dt) {
  const { cw, chh } = ST;
  g.save(); g.globalCompositeOperation = "source-over"; g.fillStyle = ST.wx.tod === "malam" ? "rgba(30,45,75,.18)" : "rgba(70,92,118,.30)"; g.fillRect(0, 0, cw, chh);
  g.globalCompositeOperation = "soft-light"; g.fillStyle = "rgba(190,215,240,.18)"; g.fillRect(0, 0, cw, chh); g.restore();
  const n = Math.min(520, Math.floor((cw * chh) / 2600));
  while (AT.drops.length < n) AT.drops.push({ x: Math.random() * (cw + 120), y: Math.random() * chh, v: 520 + Math.random() * 380, l: 10 + Math.random() * 14, a: 0.18 + Math.random() * 0.3 });
  AT.drops.length = Math.min(AT.drops.length, n);
  g.save(); g.lineWidth = 1.1; g.lineCap = "round";
  for (const d of AT.drops) {
    d.y += d.v * dt; d.x -= d.v * dt * 0.22;
    if (d.y > chh + 20 || d.x < -30) { d.y = -20 - Math.random() * 60; d.x = Math.random() * (cw + 120); }
    g.strokeStyle = `rgba(205,225,245,${d.a})`; g.beginPath(); g.moveTo(d.x, d.y); g.lineTo(d.x + d.l * 0.22, d.y - d.l); g.stroke();
  }
  // percikan di rumput
  if (Math.random() < Math.min(1, dt * 40)) { const y = chh * (0.5 + Math.random() * 0.45); AT.splash.push({ x: Math.random() * cw, y, t: 0 }); }
  for (let i = AT.splash.length - 1; i >= 0; i--) {
    const sp = AT.splash[i]; sp.t += dt * 3; if (sp.t > 1) { AT.splash.splice(i, 1); continue; }
    g.strokeStyle = `rgba(220,235,250,${0.5 * (1 - sp.t)})`; g.beginPath(); g.ellipse(sp.x, sp.y, 2 + sp.t * 7, 1 + sp.t * 2.4, 0, 0, 7); g.stroke();
  }
  g.restore();
}
ST.drawAtmos = function (g, now, dt) {
  const w = ST.wx; if (!w) return;
  dt = Math.min(dt || 0.016, 0.05);
  if (w.tod === "sore") drawSore(g); else if (w.tod === "malam") drawMalam(g); else drawSiang(g);
  if (w.rain) drawHujan(g, dt);
};
