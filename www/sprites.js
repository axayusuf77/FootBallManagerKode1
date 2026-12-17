"use strict";
/* Pemain pixel-art Chibi/SD ber-outline tegas (terinspirasi gaya tactical RPG klasik):
   warna kulit, mata, gaya rambut, pola seragam, ban kapten, & sepatu unik per pemain. */
const SPR_W = 14, SPR_H = 20;

function faceTone(nama, kode, umur) {
  const N = NEG[kode] || NEG.ID, r = _rng(_h(nama + "|" + kode)), pick = (a) => a[Math.floor(r() * a.length)];
  const skin = pick(N.skin);
  const eye = N.eye ? pick(N.eye) : "#2a1a10";
  let hair = pick(N.hair);
  const tua = (umur || 25) >= 34;
  if (tua && r() < 0.35 && N.tipe !== "afrika") hair = _mix(hair, "#b9bcc4", 0.55);
  else if (tua && r() < 0.25) hair = _mix(hair, "#8a8d96", 0.4);
  return { skin, hair, eye, tipe: N.tipe };
}

/* ap: penampilan satu pemain, dibuat sekali per nama + warna seragam. */
function makeAppearance(nama, kode, umur, slot, tim) {
  const t = faceTone(nama, kode, umur), h = _h(nama);
  const KIT = [
    { shirt: "#2563eb", trim: "#facc15", pat: "trim", collar: "#f8fafc", shorts: "#f8fafc", socks: "#1d4ed8", gk: "#eab308" },
    { shirt: "#ea580c", trim: "#f8fafc", pat: "stripes", collar: "#1e293b", shorts: "#1e293b", socks: "#ea580c", gk: "#9333ea" },
  ][tim];
  const gk = slot === "GK";
  const style = t.tipe === "afrika"
    ? [4, 3, 4, 5, 6, 0][h % 6]
    : [0, 1, 2, 6, 0, 1, 3, 5][h % 8];
  const shirt = gk ? KIT.gk : KIT.shirt;
  const BOOTS = ["#141418", "#f8fafc", "#eab308", "#ef4444", "#38bdf8", "#ec4899"];
  const GLOVES = ["#f8fafc", "#22c55e", "#facc15", "#38bdf8"];
  const BANDS = [KIT.trim, "#ef4444", "#facc15", "#38bdf8"];
  return {
    key: `${nama}|${tim}|${gk ? 1 : 0}`,
    num: gk ? 1 : (h % 26) + 2,
    skin: t.skin,
    hair: t.hair,
    eye: t.eye,
    style,
    band: BANDS[(h >>> 7) % BANDS.length],
    shirt,
    shirt2: gk ? _shade(shirt, 0.88) : (h % 5 === 0 ? _shade(shirt, 1.18) : null),
    pat: gk ? "gk_pad" : KIT.pat,
    trim: gk ? "#1e293b" : KIT.trim,
    collar: gk ? "#0f172a" : KIT.collar,
    beard: (h >>> 3) % 6 === 0 && (umur || 25) >= 22,
    capt: false,
    gk,
    glove: gk ? GLOVES[(h >>> 4) % GLOVES.length] : null,
    shorts: gk ? "#141824" : KIT.shorts,
    socks: gk ? "#141824" : KIT.socks,
    boots: BOOTS[(h >>> 5) % BOOTS.length],
  };
}
